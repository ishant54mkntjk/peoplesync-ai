const express = require("express");
const multer = require("multer");
const { requireAuth, requireRole } = require("../middleware/auth");
const { asyncHandler: a } = require("../middleware/errors");
const { MAX_UPLOAD_BYTES } = require("../config/constants");
const auth = require("../controllers/authController");
const mc = require("../controllers/meetingController");

// Multipart uploads are buffered in memory (max 20 MB), validated, then stored by storageService
// (local disk in development, private Vercel Blob in production). On Vercel the browser uploads
// large files directly to Blob instead, because function request bodies are limited to 4.5 MB.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => cb(null, /\.(pdf|pptx)$/i.test(file.originalname)),
});

const r = express.Router();
const hr = requireRole("hr");
const employee = requireRole("employee");

// auth
r.post("/auth/login", a(auth.login));
r.post("/auth/logout", auth.logout);
r.get("/auth/me", requireAuth, auth.me);

r.get("/config", requireAuth, mc.config);

// HR
r.post("/uploads/blob", requireAuth, hr, a(mc.blobUploadToken));
r.post("/meetings", requireAuth, hr, upload.single("presentation"), a(mc.create));
r.post("/meetings/:id/generate", requireAuth, hr, a(mc.generate));
r.patch("/meetings/:id/content", requireAuth, hr, a(mc.updateContent));
r.post("/meetings/:id/publish", requireAuth, hr, a(mc.publish));
r.get("/meetings/:id/acknowledgements", requireAuth, hr, a(mc.acknowledgements));
r.get("/hr/meetings", requireAuth, hr, a(mc.list));
r.get("/hr/dashboard", requireAuth, hr, a(mc.hrDashboard));

// shared (role-aware, access enforced in the service layer)
r.get("/meetings", requireAuth, a(mc.list));
r.get("/meetings/:id", requireAuth, a(mc.get));
r.get("/meetings/:id/file", requireAuth, a(mc.file));

// employee
r.post("/meetings/:id/acknowledge", requireAuth, employee, a(mc.acknowledge));
r.get("/employee/dashboard", requireAuth, employee, a(mc.employeeDashboard));

module.exports = r;
