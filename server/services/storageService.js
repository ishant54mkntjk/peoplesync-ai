// Presentation file storage.
//   local: files in server/uploads (local development, `npm start`).
//   blob:  private Vercel Blob store (default on Vercel). Browsers upload directly to Blob with a
//          short-lived client token that only HR users can obtain; files are only ever served
//          through the authorized /api/meetings/:id/file route, never by a public URL.
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { Readable } = require("stream");
const { pipeline } = require("stream/promises");
const { HttpError } = require("../middleware/errors");
const { MAX_UPLOAD_BYTES } = require("../config/constants");

const UPLOAD_DIR = path.join(__dirname, "..", "uploads");
const BLOB_PREFIX = "presentations/";
const MIME = {
  pdf: "application/pdf",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

function driver() {
  const d = (process.env.STORAGE_DRIVER || (process.env.VERCEL ? "blob" : "local")).trim().toLowerCase();
  return d === "blob" ? "blob" : "local";
}

/** Why uploads cannot work right now, or null. */
function uploadProblem() {
  if (driver() === "blob" && !process.env.BLOB_READ_WRITE_TOKEN) {
    return "BLOB_READ_WRITE_TOKEN is not set: connect a private Vercel Blob store with a read-write token";
  }
  return null;
}

/** Blob pathnames the browser may upload to: presentations/<safe-name>.pdf|pptx. Returns the extension. */
function validateUploadPathname(pathname) {
  const m = typeof pathname === "string" && pathname.match(/^presentations\/[A-Za-z0-9][A-Za-z0-9._-]{0,150}\.(pdf|pptx)$/);
  if (!m || pathname.includes("..")) throw new HttpError(400, "Invalid upload file name");
  return m[1];
}

function blobSdk() {
  const problem = uploadProblem();
  if (problem) throw new HttpError(503, problem);
  return require("@vercel/blob");
}

async function readLimited(webStream, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of Readable.fromWeb(webStream)) {
    size += chunk.length;
    if (size > limit) throw new HttpError(400, "File is larger than the 20 MB limit");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/**
 * Loads a file the browser uploaded directly to Blob. Only the pathname comes from the client;
 * size and the canonical URL come from the Blob API for our own store.
 */
async function readUploadedBlob(pathname) {
  validateUploadPathname(pathname);
  const { head, get, BlobNotFoundError } = blobSdk();
  let info;
  try {
    info = await head(pathname);
  } catch (e) {
    if (e instanceof BlobNotFoundError) throw new HttpError(400, "The uploaded file was not found. Upload it again.");
    throw e;
  }
  const ref = { storage: "blob", blobUrl: info.url, blobPathname: info.pathname };
  if (info.size > MAX_UPLOAD_BYTES) {
    await remove(ref);
    throw new HttpError(400, "File is larger than the 20 MB limit");
  }
  const result = await get(info.url, { access: "private", useCache: false });
  if (!result || result.statusCode !== 200 || !result.stream) throw new HttpError(400, "The uploaded file could not be read. Upload it again.");
  return { buffer: await readLimited(result.stream, MAX_UPLOAD_BYTES), ref };
}

/** Saves a file received by the API itself (multipart upload). */
async function save(buffer, fileType) {
  if (driver() === "blob") {
    const { put } = blobSdk();
    const blob = await put(`${BLOB_PREFIX}${crypto.randomUUID()}.${fileType}`, buffer, {
      access: "private",
      contentType: MIME[fileType],
      addRandomSuffix: true,
    });
    return { storage: "blob", blobUrl: blob.url, blobPathname: blob.pathname };
  }
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  const storedFileName = crypto.randomUUID(); // random server-side name, never derived from user input
  await fs.promises.writeFile(path.join(UPLOAD_DIR, storedFileName), buffer, { flag: "wx" });
  return { storage: "local", storedFileName };
}

/** Best-effort delete (used when an upload is rejected after it was stored). */
async function remove(ref) {
  try {
    if (ref.storage === "blob") await blobSdk().del(ref.blobUrl || ref.blobPathname);
    else if (ref.storedFileName) await fs.promises.rm(path.join(UPLOAD_DIR, path.basename(ref.storedFileName)), { force: true });
  } catch (e) {
    console.warn("[storage] cleanup failed:", e.message);
  }
}

function setFileHeaders(res, meeting, download) {
  const name = meeting.originalFileName || `presentation.${meeting.fileType}`;
  const ascii = name.replace(/[^\x20-\x7e]|["\\]/g, "_");
  res.setHeader("Content-Type", MIME[meeting.fileType] || "application/octet-stream");
  res.setHeader("Content-Disposition", `${download ? "attachment" : "inline"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, no-store"); // never cached by the CDN or shared caches
  res.setHeader("Accept-Ranges", "bytes");
}

/**
 * Streams the original file to an already-authorized user, with single-range support
 * (PDF viewers use Range requests). Access checks happen before this is called.
 */
async function sendFile(meeting, req, res) {
  setFileHeaders(res, meeting, !!req.query.download);
  if ((meeting.storage || "local") === "blob") return sendBlob(meeting, req, res);
  const filePath = path.join(UPLOAD_DIR, path.basename(meeting.storedFileName || ""));
  if (!meeting.storedFileName || !fs.existsSync(filePath)) throw new HttpError(404, "Original file is missing");
  await new Promise((resolve, reject) => {
    // send() handles Range/If-Range and 206/416 responses; Content-Type set above is kept.
    res.sendFile(filePath, { cacheControl: false, dotfiles: "deny" }, (err) => {
      if (!err || res.headersSent) return resolve();
      reject(err.code === "ENOENT" ? new HttpError(404, "Original file is missing") : err);
    });
  });
}

async function sendBlob(meeting, req, res) {
  const { get } = blobSdk();
  const range = /^bytes=\d*-\d*$/.test(req.headers.range || "") ? req.headers.range : null; // single ranges only
  let result;
  try {
    result = await get(meeting.blobUrl || meeting.blobPathname, { access: "private", ...(range ? { headers: { range } } : {}) });
  } catch (e) {
    if (range && /\b416\b/.test(e.message)) {
      res.status(416).setHeader("Content-Range", `bytes */${meeting.fileSize || "*"}`);
      return res.end();
    }
    throw e;
  }
  if (!result || !result.stream) throw new HttpError(404, "Original file is missing");
  const contentRange = result.headers.get("content-range");
  const length = result.headers.get("content-length");
  if (range && contentRange) {
    res.status(206);
    res.setHeader("Content-Range", contentRange);
  }
  if (length) res.setHeader("Content-Length", length);
  try {
    await pipeline(Readable.fromWeb(result.stream), res);
  } catch (e) {
    if (!res.headersSent) throw e;
    // the viewer closed the connection mid-stream (normal for PDF viewers); nothing to report
  }
}

module.exports = { driver, uploadProblem, validateUploadPathname, readUploadedBlob, save, remove, sendFile, MIME, BLOB_PREFIX };
