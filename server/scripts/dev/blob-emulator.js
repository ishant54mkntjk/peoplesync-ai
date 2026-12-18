// Minimal local stand-in for the Vercel Blob API, for testing the "blob" storage path without a
// Vercel account. NOT used in production. It mimics the parts the app uses: client-token uploads
// (signature, pathname, content type, size and expiry checks), server put, head, delete and
// private reads with Range support. Data is kept in memory.
//   node server/scripts/dev/blob-emulator.js 9966 vercel_blob_rw_localstore_secret
// then run the API with:
//   STORAGE_DRIVER=blob BLOB_READ_WRITE_TOKEN=vercel_blob_rw_localstore_secret VERCEL_BLOB_API_URL=http://localhost:9966/api/blob
const http = require("http");
const crypto = require("crypto");

const port = Number(process.argv[2] || 9966);
const rwToken = process.argv[3] || "vercel_blob_rw_localstore_secret";
const origin = `http://localhost:${port}`;
const blobs = new Map(); // pathname -> { body, contentType, uploadedAt, etag }

const send = (res, status, body, headers = {}) => {
  res.writeHead(status, { "content-type": "application/json", "access-control-allow-origin": "*", ...headers });
  res.end(JSON.stringify(body));
};
const fail = (res, status, code, message) => send(res, status, { error: { code, message } });
const readBody = (req) => new Promise((resolve, reject) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => resolve(Buffer.concat(chunks)));
  req.on("error", reject);
});
const meta = (pathname, b) => ({
  url: `${origin}/blob/${pathname}`,
  downloadUrl: `${origin}/blob/${pathname}?download=1`,
  pathname,
  size: b.body.length,
  contentType: b.contentType,
  contentDisposition: `attachment; filename="${pathname.split("/").pop()}"`,
  cacheControl: "private, max-age=0",
  uploadedAt: b.uploadedAt.toISOString(),
  etag: b.etag,
});
const toPathname = (v) => {
  try {
    return new URL(v).pathname.replace(/^\/blob\//, "");
  } catch {
    return v;
  }
};

/** Returns { kind: "rw" } or { kind: "client", payload } or null. */
function auth(req) {
  const token = (req.headers.authorization || "").replace(/^Bearer /, "");
  if (token === rwToken) return { kind: "rw" };
  if (token.startsWith("vercel_blob_client_")) {
    const encoded = token.split("_")[4] || "";
    const [key, payloadB64] = Buffer.from(encoded, "base64").toString().split(".");
    const expected = crypto.createHmac("sha256", rwToken).update(payloadB64 || "").digest("hex");
    if (!key || key !== expected) return null;
    return { kind: "client", payload: JSON.parse(Buffer.from(payloadB64, "base64").toString()) };
  }
  return null;
}

http.createServer(async (req, res) => {
  try {
    if (req.method === "OPTIONS") {
      res.writeHead(204, { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,PUT,POST,DELETE" });
      return res.end();
    }
    const url = new URL(req.url, origin);
    const who = auth(req);
    // private read
    if (req.method === "GET" && url.pathname.startsWith("/blob/")) {
      if (!who || who.kind !== "rw") return fail(res, 403, "forbidden", "Access denied");
      const b = blobs.get(decodeURIComponent(url.pathname.slice(6)));
      if (!b) return fail(res, 404, "not_found", "The requested blob does not exist");
      const total = b.body.length;
      const headers = { "content-type": b.contentType, "accept-ranges": "bytes", etag: b.etag, "last-modified": b.uploadedAt.toUTCString(), "cache-control": "private, max-age=0" };
      const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || "");
      if (m && (m[1] || m[2])) {
        let start = m[1] ? Number(m[1]) : total - Number(m[2]);
        let end = m[1] && m[2] ? Number(m[2]) : total - 1;
        if (start < 0) start = 0;
        end = Math.min(end, total - 1);
        if (start >= total || start > end) {
          res.writeHead(416, { "content-range": `bytes */${total}` });
          return res.end();
        }
        res.writeHead(206, { ...headers, "content-range": `bytes ${start}-${end}/${total}`, "content-length": end - start + 1 });
        return res.end(b.body.subarray(start, end + 1));
      }
      res.writeHead(200, { ...headers, "content-length": total });
      return res.end(b.body);
    }
    if (!url.pathname.startsWith("/api/blob")) return fail(res, 404, "not_found", "Unknown route");
    const route = url.pathname.slice("/api/blob".length) || "/";
    if (!who) return fail(res, 403, "forbidden", "Access denied, please provide a valid token for this resource.");
    if (req.method === "PUT" && route === "/") {
      let pathname = url.searchParams.get("pathname") || "";
      const body = await readBody(req);
      const contentType = req.headers["x-content-type"] || "application/octet-stream";
      if (req.headers["x-vercel-blob-access"] !== "private") return fail(res, 400, "bad_request", "This store only accepts private blobs");
      let addRandomSuffix = req.headers["x-add-random-suffix"] === "1";
      let allowOverwrite = req.headers["x-allow-overwrite"] === "1";
      if (who.kind === "client") {
        const p = who.payload;
        if (p.pathname !== pathname) return fail(res, 400, "bad_request", `The "pathname" does not match the token payload`);
        if (p.validUntil && Date.now() > p.validUntil) return fail(res, 403, "forbidden", "Token expired");
        if (p.allowedContentTypes && !p.allowedContentTypes.includes(contentType)) return fail(res, 400, "bad_request", `contentType ${contentType} is not allowed`);
        if (p.maximumSizeInBytes && body.length > p.maximumSizeInBytes) return fail(res, 400, "bad_request", `the file length cannot be greater than ${p.maximumSizeInBytes} bytes`);
        if (p.addRandomSuffix !== undefined) addRandomSuffix = !!p.addRandomSuffix;
        if (p.allowOverwrite !== undefined) allowOverwrite = !!p.allowOverwrite;
      }
      if (addRandomSuffix) pathname = pathname.replace(/(\.[^./]+)?$/, (ext) => `-${crypto.randomBytes(8).toString("base64url").replace(/[-_]/g, "x")}${ext}`);
      if (blobs.has(pathname) && !allowOverwrite) return fail(res, 400, "bad_request", "This blob already exists");
      const b = { body, contentType, uploadedAt: new Date(), etag: `"${crypto.createHash("md5").update(body).digest("hex")}"` };
      blobs.set(pathname, b);
      return send(res, 200, meta(pathname, b));
    }
    if (who.kind !== "rw") return fail(res, 403, "forbidden", "Client tokens can only upload");
    if (req.method === "GET" && route === "/") {
      const pathname = toPathname(url.searchParams.get("url") || "");
      const b = blobs.get(pathname);
      if (!b) return fail(res, 404, "not_found", "The requested blob does not exist");
      return send(res, 200, meta(pathname, b));
    }
    if (req.method === "POST" && route === "/delete") {
      const { urls = [] } = JSON.parse((await readBody(req)).toString() || "{}");
      for (const u of urls) blobs.delete(toPathname(u));
      return send(res, 200, {});
    }
    return fail(res, 404, "not_found", "Unknown route");
  } catch (e) {
    fail(res, 500, "internal_server_error", e.message);
  }
}).listen(port, () => console.log(`[blob-emulator] ${origin}/api/blob (private store, in memory)`));
