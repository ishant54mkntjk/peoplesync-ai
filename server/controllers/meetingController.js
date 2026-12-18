const path = require("path");
const Meeting = require("../models/Meeting");
const Acknowledgement = require("../models/Acknowledgement");
const { HttpError } = require("../middleware/errors");
const { DEPARTMENTS } = require("../config/constants");
const { detectFileType, extractDocument } = require("../services/documentService");
const { validateInsights, AIError, providerConfig } = require("../services/aiService");
const { MAX_UPLOAD_BYTES } = require("../config/constants");
const ms = require("../services/meetingService");
const ackService = require("../services/acknowledgementService");
const storage = require("../services/storageService");

function parseDepartments(body) {
  let d = body.departments;
  if (typeof d === "string") {
    try {
      d = JSON.parse(d);
    } catch {
      d = d.split(",");
    }
  }
  d = (Array.isArray(d) ? d : []).map((x) => String(x).trim()).filter(Boolean);
  const bad = d.filter((x) => !DEPARTMENTS.includes(x));
  if (bad.length) throw new HttpError(400, `Unknown department: ${bad.join(", ")}`);
  return [...new Set(d)];
}

function parseOptionalDate(v) {
  if (v === undefined || v === null || v === "") return null;
  if (isNaN(Date.parse(v))) throw new HttpError(400, "Invalid acknowledgement deadline");
  return new Date(v);
}

// POST /api/meetings (HR)
// Either multipart (field "presentation", local development / small files) or JSON with
// blobPathname after the browser uploaded the file directly to private Vercel Blob storage.
exports.create = async (req, res) => {
  let uploadedBlob = null; // a direct Blob upload we must delete if the request is rejected
  let stored = null;
  try {
    if (!req.file && req.body && req.body.blobPathname) {
      storage.validateUploadPathname(req.body.blobPathname);
      if (await Meeting.exists({ blobPathname: req.body.blobPathname })) throw new HttpError(409, "This upload is already attached to a meeting");
      uploadedBlob = { storage: "blob", blobPathname: req.body.blobPathname };
    }
    const { title, description = "", meetingNotes = "", meetingDate } = req.body || {};
    const companyWide = req.body.companyWide === "true" || req.body.companyWide === true;
    if (!title || !String(title).trim()) throw new HttpError(400, "Meeting title is required");
    if (!meetingDate || isNaN(Date.parse(meetingDate))) throw new HttpError(400, "A valid meeting date is required");
    const departments = parseDepartments(req.body);
    if (!companyWide && !departments.length) throw new HttpError(400, "Select at least one department or company-wide");

    let buffer;
    let originalName;
    if (req.file) {
      buffer = req.file.buffer;
      originalName = req.file.originalname;
    } else if (uploadedBlob) {
      const loaded = await storage.readUploadedBlob(uploadedBlob.blobPathname);
      uploadedBlob = loaded.ref;
      buffer = loaded.buffer;
      originalName = String(req.body.originalFileName || path.basename(uploadedBlob.blobPathname));
    } else {
      throw new HttpError(400, "Upload the presentation (PDF or PPTX)");
    }
    if (buffer.length > MAX_UPLOAD_BYTES) throw new HttpError(400, "File is larger than the 20 MB limit");

    const fileType = detectFileType(buffer, originalName);
    if (!fileType) throw new HttpError(400, "Only real PDF or PPTX files are accepted");
    const extractedContent = await extractDocument(buffer, fileType);
    stored = uploadedBlob || (await storage.save(buffer, fileType));

    const meeting = await Meeting.create({
      title: String(title).trim(),
      description,
      meetingNotes,
      meetingDate: new Date(meetingDate),
      acknowledgeBy: parseOptionalDate(req.body.acknowledgeBy),
      departments,
      companyWide,
      uploadedBy: req.user._id,
      originalFileName: path.basename(originalName).slice(0, 200),
      ...stored,
      fileType,
      fileSize: buffer.length,
      extractedContent,
      processingStatus: "uploaded",
    });
    res.status(201).json({ meeting: ms.serialize(meeting, req.user) });
  } catch (e) {
    if (e && e.code === 11000) throw new HttpError(409, "This upload is already attached to a meeting"); // keep the other meeting's file
    const orphan = stored || uploadedBlob; // rejected upload: don't leave an unreferenced private file behind
    if (orphan) await storage.remove(orphan);
    throw e;
  }
};

// POST /api/uploads/blob (HR): issues a short-lived client token so the browser can upload one
// PDF/PPTX (max 20 MB) straight to the private Blob store. Upload-completed webhooks are not used.
exports.blobUploadToken = async (req, res) => {
  if (storage.driver() !== "blob") throw new HttpError(400, "Direct uploads are only used with Blob storage");
  const problem = storage.uploadProblem();
  if (problem) throw new HttpError(503, problem);
  if (!req.body || req.body.type !== "blob.generate-client-token") throw new HttpError(400, "Unsupported upload request");
  const { handleUpload } = require("@vercel/blob/client");
  const result = await handleUpload({
    body: req.body,
    request: req,
    onBeforeGenerateToken: async (pathname) => {
      const ext = storage.validateUploadPathname(pathname);
      return {
        allowedContentTypes: [storage.MIME[ext]],
        maximumSizeInBytes: MAX_UPLOAD_BYTES,
        addRandomSuffix: true,
        allowOverwrite: false,
        validUntil: Date.now() + 10 * 60 * 1000,
      };
    },
  });
  res.setHeader("Cache-Control", "no-store");
  res.json(result);
};

// GET /api/config: how the browser should upload files.
exports.config = (req, res) => {
  const problem = storage.uploadProblem();
  res.json({
    uploadMode: storage.driver() === "blob" ? "blob" : "server",
    maxUploadBytes: MAX_UPLOAD_BYTES,
    uploadReady: !problem,
    uploadProblem: req.user.role === "hr" ? problem : null,
  });
};

// POST /api/meetings/:id/generate (HR)  body: { overwrite?: boolean }
exports.generate = async (req, res) => {
  await ms.expireStaleGenerations();
  const meeting = await Meeting.findById(req.params.id);
  if (!meeting) throw new HttpError(404, "Meeting not found");
  if (meeting.status === "published") throw new HttpError(409, "Published meetings cannot be regenerated");
  await ms.startGeneration(meeting, { overwrite: !!(req.body && req.body.overwrite) });
  res.status(202).json({ meeting: ms.serialize(meeting, req.user) });
};

// PATCH /api/meetings/:id/content (HR) body: { approvedContent, title?, description?, departments?, companyWide? }
exports.updateContent = async (req, res) => {
  const meeting = await Meeting.findById(req.params.id);
  if (!meeting) throw new HttpError(404, "Meeting not found");
  if (meeting.status === "published") throw new HttpError(409, "Published meetings are locked");
  const { approvedContent } = req.body || {};
  if (approvedContent) {
    try {
      meeting.approvedContent = validateInsights(approvedContent, meeting, { origin: "hr" });
    } catch (e) {
      if (e instanceof AIError) throw new HttpError(400, "The overview is required");
      throw e;
    }
    meeting.contentEditedByHR = true;
  }
  if (req.body.title !== undefined) {
    if (!String(req.body.title).trim()) throw new HttpError(400, "Title cannot be empty");
    meeting.title = String(req.body.title).trim();
  }
  if (req.body.description !== undefined) meeting.description = String(req.body.description);
  if (req.body.departments !== undefined) meeting.departments = parseDepartments(req.body);
  if (req.body.companyWide !== undefined) meeting.companyWide = !!req.body.companyWide;
  if (req.body.acknowledgeBy !== undefined) meeting.acknowledgeBy = parseOptionalDate(req.body.acknowledgeBy);
  await meeting.save();
  res.json({ meeting: ms.serialize(meeting, req.user) });
};

// POST /api/meetings/:id/publish (HR)
exports.publish = async (req, res) => {
  const meeting = await Meeting.findById(req.params.id);
  if (!meeting) throw new HttpError(404, "Meeting not found");
  await ms.publish(meeting, req.user);
  res.json({ meeting: ms.serialize(meeting, req.user), stats: await ms.ackStats(meeting) });
};

// GET /api/meetings (role-aware)  ?q=&ack=acknowledged|pending
exports.list = async (req, res) => {
  const user = req.user;
  if (user.role === "hr") await ms.expireStaleGenerations();
  const filter = user.role === "hr" ? {} : ms.employeeVisibilityFilter(user);
  if (req.query.q) filter.title = { $regex: String(req.query.q).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
  const meetings = await Meeting.find(filter).sort({ meetingDate: -1, createdAt: -1 });
  let acks = new Map();
  if (user.role === "employee") {
    const list = await Acknowledgement.find({ employeeId: user._id, meetingId: { $in: meetings.map((m) => m._id) } });
    acks = new Map(list.map((a) => [a.meetingId.toString(), a.acknowledgedAt]));
  }
  let out = meetings.map((m) => {
    const s = ms.serialize(m, user);
    delete s.extractedContent;
    delete s.aiGeneratedContent;
    if (user.role === "employee") s.acknowledgedAt = acks.get(s.id) || null;
    return s;
  });
  if (req.query.ack === "acknowledged") out = out.filter((m) => m.acknowledgedAt);
  if (req.query.ack === "pending") out = out.filter((m) => !m.acknowledgedAt);
  res.json({ meetings: out });
};

// GET /api/meetings/:id (role-aware, enforced)
exports.get = async (req, res) => {
  if (req.user.role === "hr") await ms.expireStaleGenerations();
  const meeting = await ms.getAccessibleMeeting(req.params.id, req.user);
  const extra = {};
  if (req.user.role === "employee") {
    const ack = await ackService.getForEmployee(meeting._id, req.user._id);
    extra.acknowledgedAt = ack ? ack.acknowledgedAt : null;
  } else if (meeting.status === "published") {
    extra.ackStats = await ms.ackStats(meeting);
  }
  res.json({ meeting: ms.serialize(meeting, req.user, extra) });
};

// GET /api/meetings/:id/file  (?download=1)
// Access is enforced first (HR, or an employee of a target department of a published meeting);
// then the file is streamed from local disk or private Blob storage, with Range support.
exports.file = async (req, res) => {
  const meeting = await ms.getAccessibleMeeting(req.params.id, req.user);
  await storage.sendFile(meeting, req, res);
};

// POST /api/meetings/:id/acknowledge (employee)
exports.acknowledge = async (req, res) => {
  const meeting = await ms.getAccessibleMeeting(req.params.id, req.user);
  const { acknowledgement, created } = await ackService.acknowledge(meeting, req.user);
  res.status(created ? 201 : 200).json({ acknowledgedAt: acknowledgement.acknowledgedAt, alreadyAcknowledged: !created });
};

// GET /api/meetings/:id/acknowledgements (HR)
exports.acknowledgements = async (req, res) => {
  const meeting = await Meeting.findById(req.params.id);
  if (!meeting) throw new HttpError(404, "Meeting not found");
  const report = await ackService.report(meeting);
  res.json({ meeting: { id: meeting._id.toString(), title: meeting.title, meetingDate: meeting.meetingDate, departments: meeting.departments, companyWide: meeting.companyWide, status: meeting.status, publishedAt: meeting.publishedAt }, ...report });
};

// GET /api/hr/dashboard
exports.hrDashboard = async (_req, res) => {
  await ms.expireStaleGenerations();
  const meetings = await Meeting.find().sort({ createdAt: -1 });
  const published = meetings.filter((m) => m.status === "published");
  const totalAudience = published.reduce((n, m) => n + m.audienceEmployeeIds.length, 0);
  let totalAcks = 0;
  const perMeeting = [];
  for (const m of published) {
    const s = await ms.ackStats(m);
    totalAcks += s.acknowledged;
    perMeeting.push({ id: m._id.toString(), title: m.title, ...s });
  }
  res.json({
    totals: {
      meetings: meetings.length,
      drafts: meetings.length - published.length,
      published: published.length,
      recipients: totalAudience,
      acknowledged: totalAcks,
      coverage: totalAudience ? Math.round((100 * totalAcks) / totalAudience) : 0,
    },
    ai: providerConfig(),
    recent: meetings.slice(0, 6).map((m) => ({ id: m._id.toString(), title: m.title, meetingDate: m.meetingDate, status: m.status, processingStatus: m.processingStatus, departments: m.departments, companyWide: m.companyWide })),
    acknowledgements: perMeeting,
  });
};

// GET /api/employee/dashboard
exports.employeeDashboard = async (req, res) => {
  const meetings = await Meeting.find(ms.employeeVisibilityFilter(req.user)).sort({ publishedAt: -1 });
  const acks = await Acknowledgement.find({ employeeId: req.user._id, meetingId: { $in: meetings.map((m) => m._id) } });
  const ackSet = new Map(acks.map((a) => [a.meetingId.toString(), a.acknowledgedAt]));
  res.json({
    user: req.user.toPublic(),
    totals: { total: meetings.length, acknowledged: ackSet.size, pending: meetings.length - ackSet.size },
    recent: meetings.slice(0, 6).map((m) => {
      const s = ms.serialize(m, req.user);
      delete s.extractedContent;
      return { ...s, acknowledgedAt: ackSet.get(s.id) || null };
    }),
  });
};
