// API acceptance tests (spec section 24). Run against a running server:
//   node scripts/acceptance-test.js [baseUrl]
// Test 4 (real AI output) and 16 (AI failure) depend on the configured provider; see README.
const fs = require("fs");
const path = require("path");

const BASE = (process.argv[2] || "http://localhost:5000") + "/api";
const DEMO = path.join(__dirname, "..", "..", "demo");
const results = [];
const record = (n, name, pass, info = "") => {
  results.push({ n, name, pass, info });
  console.log(`${pass ? "PASS" : "FAIL"}  Test ${n}: ${name}${info ? "  (" + info + ")" : ""}`);
};

async function login(email) {
  const r = await fetch(BASE + "/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: "Demo@1234" }) });
  const cookie = (r.headers.get("set-cookie") || "").split(";")[0];
  return { status: r.status, cookie, body: await r.json() };
}
const call = async (cookie, method, url, body) => {
  const opts = { method, headers: { cookie } };
  if (body instanceof FormData) opts.body = body;
  else if (body) {
    opts.headers["Content-Type"] = "application/json";
    opts.body = JSON.stringify(body);
  }
  const r = await fetch(BASE + url, opts);
  const type = r.headers.get("content-type") || "";
  return { status: r.status, type, body: type.includes("json") ? await r.json() : Buffer.from(await r.arrayBuffer()) };
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitForGeneration(cookie, id) {
  for (let i = 0; i < 120; i++) {
    const r = await call(cookie, "GET", `/meetings/${id}`);
    if (["completed", "failed"].includes(r.body.meeting.processingStatus)) return r.body.meeting;
    await sleep(1000);
  }
  throw new Error("generation timed out");
}

(async () => {
  const hr = await login("hr@peoplesync.demo");
  record(1, "HR can log in", hr.status === 200 && hr.body.user.role === "hr");
  const eng = await login("aarav@peoplesync.demo");
  const eng2 = await login("neha@peoplesync.demo");
  const mkt = await login("simran@peoplesync.demo");

  const fd = new FormData();
  fd.append("title", "Engineering Quarterly Goals and Learning Roadmap");
  fd.append("meetingDate", "2026-12-15");
  fd.append("departments", JSON.stringify(["Engineering"]));
  fd.append("description", "Quarterly goals and learning plan");
  fd.append("presentation", new Blob([fs.readFileSync(path.join(DEMO, "engineering-quarterly-goals.pdf"))]), "engineering-quarterly-goals.pdf");
  const up = await call(hr.cookie, "POST", "/meetings", fd);
  const id = up.body.meeting && up.body.meeting.id;
  record(2, "HR uploads a valid PDF", up.status === 201 && !!id && up.body.meeting.status === "draft" && !("storedFileName" in up.body.meeting));
  const ex = up.body.meeting.extractedContent || [];
  record(3, "Actual text extracted page by page", ex.length === 5 && ex[1].sourceType === "page" && ex[1].text.includes("API response time by 20%"), `${ex.length} pages`);

  const gen = await call(hr.cookie, "POST", `/meetings/${id}/generate`, {});
  const done = gen.status === 202 ? await waitForGeneration(hr.cookie, id) : null;
  const ok4 = done && done.processingStatus === "completed" && done.aiGeneratedContent.overview && done.aiGeneratedContent.schemaVersion === 2 && Array.isArray(done.aiGeneratedContent.metrics);
  record(4, "Configured AI generates structured insights", !!ok4, done ? `${done.aiProvider}/${done.aiModel}, ${done.aiDurationMs} ms${done.processingError ? ", error: " + done.processingError : ""}` : `status ${gen.status}`);
  if (!ok4) return finish();
  const all = Object.values(done.aiGeneratedContent).filter(Array.isArray).flat().flatMap((x) => (x && x.sources) || []);
  record(5, "Source references are valid page numbers", all.length > 0 && all.every((s) => s.type === "notes" || (s.number >= 1 && s.number <= 5)), `${all.length} refs`);

  const edited = JSON.parse(JSON.stringify(done.approvedContent));
  edited.keyInsights.unshift({ title: "HR-edited insight", description: "Edited during review", sources: [{ type: "page", number: 2 }] });
  const save = await call(hr.cookie, "PATCH", `/meetings/${id}/content`, { approvedContent: edited });
  const reread = await call(hr.cookie, "GET", `/meetings/${id}`);
  record(6, "HR edits and saves content", save.status === 200 && reread.body.meeting.approvedContent.keyInsights[0].title === "HR-edited insight" && reread.body.meeting.aiGeneratedContent.keyInsights[0].title !== "HR-edited insight");

  const regenNoConfirm = await call(hr.cookie, "POST", `/meetings/${id}/generate`, {});
  console.log(`      (regenerate without confirmation after edits -> ${regenNoConfirm.status}, expected 409)`);

  const d1 = await call(eng.cookie, "GET", `/meetings/${id}`);
  const d2 = await call(eng.cookie, "GET", `/meetings/${id}/file`);
  const d3 = await call(eng.cookie, "GET", `/meetings`);
  record(7, "Employee cannot access a draft", d1.status === 404 && d2.status === 404 && !d3.body.meetings.some((m) => m.id === id));

  const pub = await call(hr.cookie, "POST", `/meetings/${id}/publish`, {});
  record(8, "HR publishes to Engineering", pub.status === 200 && pub.body.meeting.status === "published" && pub.body.stats.total === 2, `audience ${pub.body.stats && pub.body.stats.total}`);

  const v = await call(eng.cookie, "GET", `/meetings/${id}`);
  const vl = await call(eng.cookie, "GET", `/meetings`);
  record(9, "Engineering employee views published meeting", v.status === 200 && v.body.meeting.approvedContent.keyInsights[0].title === "HR-edited insight" && vl.body.meetings.some((m) => m.id === id) && !("aiGeneratedContent" in v.body.meeting));

  const m1 = await call(mkt.cookie, "GET", `/meetings/${id}`);
  const m2 = await call(mkt.cookie, "GET", `/meetings/${id}/file`);
  const m3 = await call(mkt.cookie, "GET", `/meetings/${id}/file?download=1`);
  const m4 = await call(mkt.cookie, "POST", `/meetings/${id}/acknowledge`);
  const m5 = await call(mkt.cookie, "GET", `/meetings`);
  record(10, "Marketing employee blocked (API, file URL, download, ack, list)", [m1, m2, m3, m4].every((r) => r.status === 404) && !m5.body.meetings.some((m) => m.id === id));

  const f = await call(eng.cookie, "GET", `/meetings/${id}/file`);
  const fdl = await call(eng.cookie, "GET", `/meetings/${id}/file?download=1`);
  const anon = await fetch(`${BASE}/meetings/${id}/file`);
  record(11, "Authorized employee views/downloads original PDF", f.status === 200 && f.type === "application/pdf" && f.body.slice(0, 4).toString() === "%PDF" && fdl.status === 200 && anon.status === 401, `${f.body.length} bytes; anonymous -> ${anon.status}`);

  const a1 = await call(eng.cookie, "POST", `/meetings/${id}/acknowledge`);
  record(12, "Employee acknowledges", a1.status === 201 && !!a1.body.acknowledgedAt);
  const a2 = await call(eng.cookie, "POST", `/meetings/${id}/acknowledge`);
  const a3 = await Promise.all([1, 2, 3].map(() => call(eng.cookie, "POST", `/meetings/${id}/acknowledge`)));
  const rep = await call(hr.cookie, "GET", `/meetings/${id}/acknowledgements`);
  record(13, "Repeat acknowledgement creates no duplicate", a2.status === 200 && a2.body.alreadyAcknowledged && a3.every((r) => r.status < 300) && rep.body.acknowledged.length === 1);
  const dash = await call(hr.cookie, "GET", `/hr/dashboard`);
  const ed = await call(eng.cookie, "GET", `/employee/dashboard`);
  record(14, "HR stats reflect real actions", rep.body.stats.acknowledged === 1 && rep.body.stats.pending === 1 && rep.body.stats.percentage === 50 && rep.body.pending[0].email === "neha@peoplesync.demo" && ed.body.totals.acknowledged >= 1, `${rep.body.stats.acknowledged}/${rep.body.stats.total} acknowledged; HR coverage ${dash.body.totals.coverage}%`);

  const e1 = await call(eng.cookie, "PATCH", `/meetings/${id}/content`, { approvedContent: edited });
  const e2 = await call(eng.cookie, "POST", `/meetings/${id}/publish`);
  const e3 = await call(eng.cookie, "POST", `/meetings/${id}/generate`);
  const e4 = await call(eng.cookie, "GET", `/hr/dashboard`);
  const e5 = await call(eng.cookie, "POST", `/meetings`, new FormData());
  const e6 = await call(eng.cookie, "GET", `/meetings/${id}/acknowledgements`);
  record(17, "Employee cannot call HR APIs", [e1, e2, e3, e4, e5, e6].every((r) => r.status === 403), [e1, e2, e3, e4, e5, e6].map((r) => r.status).join(","));

  fs.mkdirSync(path.join(__dirname, "..", "data"), { recursive: true });
  fs.writeFileSync(path.join(__dirname, "..", "data", "last-test-meeting.txt"), id);
  finish();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

function finish() {
  const failed = results.filter((r) => !r.pass).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exitCode = failed ? 1 : 0;
}
