// Tests the Vercel production path against a running API in blob mode (e.g. the serverless
// harness + blob emulator): HR-only upload tokens, direct uploads, registration, generation,
// publishing, authorized file delivery with Range, department isolation, acknowledgements.
//   node server/scripts/dev/blob-flow-test.js http://localhost:5050 [blobApiUrl]
const fs = require("fs");
const path = require("path");

const BASE = (process.argv[2] || "http://localhost:5050") + "/api";
if (process.argv[3]) process.env.VERCEL_BLOB_API_URL = process.argv[3];
const { put, head } = require("@vercel/blob");
const DEMO = path.join(__dirname, "..", "..", "..", "demo");
const PDF = fs.readFileSync(path.join(DEMO, "engineering-quarterly-goals.pdf"));
const PPTX = fs.readFileSync(path.join(DEMO, "engineering-quarterly-goals.pptx"));
const TYPES = { pdf: "application/pdf", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation" };
let failures = 0;
const check = (name, pass, info = "") => {
  if (!pass) failures++;
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${info ? "  (" + info + ")" : ""}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function login(email) {
  const r = await fetch(BASE + "/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: process.env.DEMO_PASSWORD || "Demo@1234" }) });
  return { status: r.status, cookie: (r.headers.get("set-cookie") || "").split(";")[0], setCookie: r.headers.get("set-cookie") || "" };
}
async function call(cookie, method, url, body, headers = {}) {
  const opts = { method, headers: { cookie, ...headers } };
  if (body) {
    opts.headers["Content-Type"] = "application/json";
    opts.body = JSON.stringify(body);
  }
  const r = await fetch(BASE + url, opts);
  const type = r.headers.get("content-type") || "";
  return { status: r.status, headers: r.headers, body: type.includes("json") ? await r.json() : Buffer.from(await r.arrayBuffer()) };
}
const tokenRequest = (cookie, pathname) => call(cookie, "POST", "/uploads/blob", { type: "blob.generate-client-token", payload: { pathname, clientPayload: null, multipart: false } });

async function directUpload(cookie, name, buffer, ext) {
  const t = await tokenRequest(cookie, `presentations/${name}`);
  if (t.status !== 200) throw new Error(`token ${t.status} ${JSON.stringify(t.body)}`);
  return put(`presentations/${name}`, buffer, { access: "private", token: t.body.clientToken, contentType: TYPES[ext] });
}
const meetingBody = (extra) => ({ title: "Engineering Quarterly Goals (Blob)", meetingDate: "2026-12-15", description: "", meetingNotes: "", acknowledgeBy: "", departments: ["Engineering"], companyWide: false, ...extra });

(async () => {
  const health = await fetch(BASE + "/health").then(async (r) => ({ status: r.status, body: await r.json() }));
  const otherProblems = (health.body.problems || []).filter((x) => !/AI_PROVIDER=mock/.test(x)); // tests use the mock provider
  check("health endpoint: database ok, blob storage configured", health.body.database === "ok" && health.body.storage === "blob" && otherProblems.length === 0, JSON.stringify(health.body));

  const hr = await login("hr@peoplesync.demo");
  const aarav = await login("aarav@peoplesync.demo");
  const simran = await login("simran@peoplesync.demo");
  check("HR login works (seeded explicitly)", hr.status === 200);
  check("session cookie is HttpOnly, Secure, SameSite=Lax", /HttpOnly/i.test(hr.setCookie) && /Secure/i.test(hr.setCookie) && /SameSite=Lax/i.test(hr.setCookie), hr.setCookie.replace(/ps_token=[^;]+/, "ps_token=…"));

  const cfg = await call(hr.cookie, "GET", "/config");
  check("config tells the browser to upload directly to Blob", cfg.body.uploadMode === "blob" && cfg.body.uploadReady === true);

  // token endpoint authorization
  check("upload token: anonymous request rejected (401)", (await tokenRequest("", "presentations/a.pdf")).status === 401);
  check("upload token: employee rejected (403)", (await tokenRequest(aarav.cookie, "presentations/a.pdf")).status === 403);
  check("upload token: path traversal rejected (400)", (await tokenRequest(hr.cookie, "presentations/../a.pdf")).status === 400);
  check("upload token: other file types rejected (400)", (await tokenRequest(hr.cookie, "presentations/a.exe")).status === 400);
  check("upload token: other folders rejected (400)", (await tokenRequest(hr.cookie, "public/a.pdf")).status === 400);

  // the token's constraints are enforced by the Blob API
  const t = await tokenRequest(hr.cookie, "presentations/deck.pdf");
  let blocked = false;
  try {
    await put("presentations/deck.pdf", Buffer.from("<html>"), { access: "private", token: t.body.clientToken, contentType: "text/html" });
  } catch {
    blocked = true;
  }
  check("token cannot upload a different content type", blocked);
  blocked = false;
  try {
    await put("presentations/other.pdf", PDF, { access: "private", token: t.body.clientToken, contentType: "application/pdf" });
  } catch {
    blocked = true;
  }
  check("token cannot upload to a different pathname", blocked);

  // direct upload + registration
  const pdfBlob = await directUpload(hr.cookie, "engineering-quarterly-goals.pdf", PDF, "pdf");
  check("browser-style direct upload stores a private blob", pdfBlob.url.includes("/blob/presentations/engineering-quarterly-goals-"), pdfBlob.pathname);
  const created = await call(hr.cookie, "POST", "/meetings", meetingBody({ blobPathname: pdfBlob.pathname, originalFileName: "engineering-quarterly-goals.pdf" }));
  const m = created.body.meeting || {};
  check("meeting registered from Blob upload (text extracted)", created.status === 201 && m.pageCount === 5 && m.fileSize === PDF.length, `status ${created.status} pages ${m.pageCount}`);
  check("blob URL/pathname never sent to the client", !/blobUrl|blobPathname|storedFileName|\/blob\/presentations/.test(JSON.stringify(created.body)));
  check("same upload cannot be attached twice (409)", (await call(hr.cookie, "POST", "/meetings", meetingBody({ blobPathname: pdfBlob.pathname }))).status === 409);
  check("employee cannot register uploads (403)", (await call(aarav.cookie, "POST", "/meetings", meetingBody({ blobPathname: pdfBlob.pathname }))).status === 403);

  const pptxBlob = await directUpload(hr.cookie, "engineering-quarterly-goals.pptx", PPTX, "pptx");
  const createdPptx = await call(hr.cookie, "POST", "/meetings", meetingBody({ title: "PPTX via Blob", blobPathname: pptxBlob.pathname, originalFileName: "engineering-quarterly-goals.pptx" }));
  check("PPTX direct upload registered (5 slides)", createdPptx.status === 201 && createdPptx.body.meeting.pageCount === 5 && createdPptx.body.meeting.fileType === "pptx");

  const fake = await directUpload(hr.cookie, "not-really.pdf", Buffer.from("this is plain text, not a PDF document at all"), "pdf");
  const fakeReg = await call(hr.cookie, "POST", "/meetings", meetingBody({ blobPathname: fake.pathname, originalFileName: "not-really.pdf" }));
  let fakeGone = false;
  try {
    await head(fake.pathname, { token: process.env.BLOB_READ_WRITE_TOKEN });
  } catch {
    fakeGone = true;
  }
  check("fake PDF rejected by magic-byte check and its blob deleted", fakeReg.status === 400 && fakeGone, fakeReg.body.error && fakeReg.body.error.message);
  check("unknown pathname rejected", (await call(hr.cookie, "POST", "/meetings", meetingBody({ blobPathname: "presentations/missing.pdf" }))).status === 400);

  // generation (provider as configured), editing, publishing
  const gen = await call(hr.cookie, "POST", `/meetings/${m.id}/generate`);
  check("generation started (202)", gen.status === 202);
  let meeting;
  for (let i = 0; i < 120; i++) {
    meeting = (await call(hr.cookie, "GET", `/meetings/${m.id}`)).body.meeting;
    if (["completed", "failed"].includes(meeting.processingStatus)) break;
    await sleep(1000);
  }
  check("generation completed with schema v2 content", meeting.processingStatus === "completed" && meeting.approvedContent && meeting.approvedContent.schemaVersion === 2, `${meeting.processingStatus} ${meeting.processingError || ""} provider=${meeting.aiProvider}`);
  const edited = { ...meeting.approvedContent, overview: "HR-edited overview for the Blob deployment test. " + meeting.approvedContent.overview };
  check("HR edit saved", (await call(hr.cookie, "PATCH", `/meetings/${m.id}/content`, { approvedContent: edited })).status === 200);
  const pub = await call(hr.cookie, "POST", `/meetings/${m.id}/publish`);
  check("published to Engineering", pub.status === 200 && pub.body.meeting.status === "published");

  // file delivery
  const full = await call(aarav.cookie, "GET", `/meetings/${m.id}/file`);
  check("Engineering employee streams the original PDF (200, identical bytes)", full.status === 200 && Buffer.compare(full.body, PDF) === 0 && full.headers.get("content-type") === "application/pdf", `${full.status} ${full.body.length} bytes`);
  check("file response is private and not sniffable", full.headers.get("cache-control") === "private, no-store" && full.headers.get("x-content-type-options") === "nosniff");
  const part = await call(aarav.cookie, "GET", `/meetings/${m.id}/file`, null, { range: "bytes=0-99" });
  check("Range request returns 206 with 100 bytes", part.status === 206 && part.body.length === 100 && part.headers.get("content-range") === `bytes 0-99/${PDF.length}` && Buffer.compare(part.body, PDF.subarray(0, 100)) === 0, `${part.status} ${part.headers.get("content-range")}`);
  const tail = await call(aarav.cookie, "GET", `/meetings/${m.id}/file`, null, { range: "bytes=-50" });
  check("suffix Range returns the last 50 bytes", tail.status === 206 && Buffer.compare(tail.body, PDF.subarray(PDF.length - 50)) === 0);
  const bad = await call(aarav.cookie, "GET", `/meetings/${m.id}/file`, null, { range: `bytes=${PDF.length + 10}-` });
  check("unsatisfiable Range returns 416", bad.status === 416, String(bad.status));
  const dl = await call(hr.cookie, "GET", `/meetings/${m.id}/file?download=1`);
  check("HR download is an attachment with the original name", dl.status === 200 && /^attachment; filename="engineering-quarterly-goals.pdf"/.test(dl.headers.get("content-disposition") || ""));
  check("Marketing employee gets 404 for the Engineering file", (await call(simran.cookie, "GET", `/meetings/${m.id}/file`)).status === 404);
  check("Marketing employee gets 404 for the meeting", (await call(simran.cookie, "GET", `/meetings/${m.id}`)).status === 404);
  check("anonymous file request rejected (401)", (await call("", "GET", `/meetings/${m.id}/file`)).status === 401);
  check("unpublished PPTX meeting hidden from employees (404)", (await call(aarav.cookie, "GET", `/meetings/${createdPptx.body.meeting.id}/file`)).status === 404);
  const pptxFile = await call(hr.cookie, "GET", `/meetings/${createdPptx.body.meeting.id}/file`);
  check("HR can stream the PPTX original", pptxFile.status === 200 && Buffer.compare(pptxFile.body, PPTX) === 0);

  // employee view + acknowledgement
  const view = await call(aarav.cookie, "GET", `/meetings/${m.id}`);
  check("employee sees the HR-approved (edited) content", view.status === 200 && view.body.meeting.approvedContent.overview.startsWith("HR-edited overview"));
  const ack = await call(aarav.cookie, "POST", `/meetings/${m.id}/acknowledge`);
  check("employee acknowledgement recorded", ack.status === 201);
  const report = await call(hr.cookie, "GET", `/meetings/${m.id}/acknowledgements`);
  check("HR acknowledgement report shows 1 of 2", report.status === 200 && report.body.acknowledged.length === 1 && report.body.pending.length === 1);

  fs.mkdirSync(path.join(__dirname, "..", "..", "data"), { recursive: true });
  fs.writeFileSync(path.join(__dirname, "..", "..", "data", "blob-test-meeting.txt"), m.id);
  console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll blob-flow checks passed");
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error("blob-flow test crashed:", e);
  process.exit(1);
});
