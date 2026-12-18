// Meeting access rules, publishing and generation orchestration.
const Meeting = require("../models/Meeting");
const User = require("../models/User");
const Acknowledgement = require("../models/Acknowledgement");
const { HttpError } = require("../middleware/errors");
const { waitUntil } = require("@vercel/functions");
const { generateInsights, validateInsights, aiTimeoutMs } = require("./aiService");

// Older (v1) stored summaries are upgraded to the v2 shape on read. Nothing is invented.
function normalizeStored(content, meeting) {
  if (!content) return content;
  try {
    return validateInsights(content, meeting, { origin: "stored" });
  } catch {
    return content;
  }
}

/** Mongo filter for meetings an employee may see: published AND (company-wide OR their department). */
const employeeVisibilityFilter = (user) => ({
  status: "published",
  $or: [{ companyWide: true }, { departments: user.department }],
});

function canAccess(meeting, user) {
  if (user.role === "hr") return true;
  return meeting.status === "published" && (meeting.companyWide || meeting.departments.includes(user.department));
}

/** Loads a meeting and enforces access. Returns 404 (not 403) to avoid revealing that it exists. */
async function getAccessibleMeeting(id, user) {
  const meeting = await Meeting.findById(id);
  if (!meeting || !canAccess(meeting, user)) throw new HttpError(404, "Meeting not found");
  return meeting;
}

/** Client-safe view. Never includes storedFileName (filesystem path). Employees only get approved content. */
function serialize(meeting, user, extra = {}) {
  const m = meeting.toObject();
  const base = {
    id: m._id.toString(),
    title: m.title,
    description: m.description,
    meetingDate: m.meetingDate,
    departments: m.departments,
    companyWide: m.companyWide,
    originalFileName: m.originalFileName,
    fileType: m.fileType,
    fileSize: m.fileSize,
    status: m.status,
    publishedAt: m.publishedAt,
    approvedContent: normalizeStored(m.approvedContent, meeting),
    acknowledgeBy: m.acknowledgeBy,
    pageCount: (m.extractedContent || []).length,
    createdAt: m.createdAt,
    ...extra,
  };
  if (user.role === "hr") {
    Object.assign(base, {
      meetingNotes: m.meetingNotes,
      extractedContent: m.extractedContent,
      extractionError: m.extractionError,
      aiGeneratedContent: normalizeStored(m.aiGeneratedContent, meeting),
      aiUsage: m.aiUsage,
      contentEditedByHR: m.contentEditedByHR,
      aiProvider: m.aiProvider,
      aiModel: m.aiModel,
      aiDurationMs: m.aiDurationMs,
      aiGeneratedAt: m.aiGeneratedAt,
      processingStatus: m.processingStatus,
      processingError: m.processingError,
      audienceCount: (m.audienceEmployeeIds || []).length,
      updatedAt: m.updatedAt,
    });
  } else {
    // text preview is useful for PPTX on the employee side
    if (m.fileType === "pptx") base.extractedContent = m.extractedContent;
  }
  return base;
}

/**
 * A generation still "processing" long after the AI timeout was cut off (function timeout, crash,
 * redeploy). Mark it failed so HR can retry. Cheap; called from HR reads and before generating.
 */
async function expireStaleGenerations() {
  const cutoff = new Date(Date.now() - aiTimeoutMs() - 60 * 1000);
  await Meeting.updateMany(
    { processingStatus: "processing", $or: [{ processingStartedAt: { $lt: cutoff } }, { processingStartedAt: null, updatedAt: { $lt: cutoff } }] },
    { processingStatus: "failed", processingError: "Generation did not finish (the server stopped or timed out). Retry." }
  );
}

/**
 * Runs AI generation in the background. Status is persisted so the UI can poll and HR can retry.
 * On Vercel, waitUntil keeps the function alive after the 202 response until the job settles
 * (bounded by the function's maxDuration); locally it is a no-op and the promise simply runs.
 */
async function startGeneration(meeting, { overwrite = false } = {}) {
  if (!meeting.extractedContent.length) throw new HttpError(400, "No extracted document content to analyse");
  if (meeting.processingStatus === "processing") throw new HttpError(409, "Generation is already running");
  if (meeting.contentEditedByHR && !overwrite) {
    throw new HttpError(409, "This meeting has HR edits. Confirm to overwrite them with newly generated content.", { needsConfirmation: true });
  }
  meeting.processingStatus = "processing";
  meeting.processingError = null;
  meeting.processingStartedAt = new Date();
  await meeting.save();

  const job = (async () => {
    try {
      const { content, provider, model, durationMs, usage } = await generateInsights(meeting);
      await Meeting.updateOne(
        { _id: meeting._id },
        {
          aiGeneratedContent: content,
          approvedContent: content, // HR starts reviewing from the AI draft
          contentEditedByHR: false,
          aiProvider: provider,
          aiModel: model,
          aiDurationMs: durationMs,
          aiUsage: usage,
          aiGeneratedAt: new Date(),
          processingStatus: "completed",
          processingError: null,
        }
      );
      console.log(`[ai] meeting ${meeting._id} generated by ${provider}/${model} in ${durationMs} ms`);
    } catch (e) {
      console.error(`[ai] meeting ${meeting._id} failed:`, e.message);
      await Meeting.updateOne({ _id: meeting._id }, { processingStatus: "failed", processingError: e.message || "AI generation failed" }).catch((err) =>
        console.error(`[ai] could not record failure for ${meeting._id}:`, err.message)
      );
    }
  })();
  waitUntil(job);
}

async function publish(meeting, hrUser) {
  if (meeting.status === "published") throw new HttpError(409, "Meeting is already published");
  if (!meeting.approvedContent || !meeting.approvedContent.overview) throw new HttpError(400, "Generate and review content before publishing");
  if (!meeting.companyWide && !meeting.departments.length) throw new HttpError(400, "Select at least one department or company-wide");
  const audienceFilter = { role: "employee", active: true, ...(meeting.companyWide ? {} : { department: { $in: meeting.departments } }) };
  const audience = await User.find(audienceFilter).select("_id");
  meeting.status = "published";
  meeting.publishedBy = hrUser._id;
  meeting.publishedAt = new Date();
  meeting.audienceEmployeeIds = audience.map((u) => u._id);
  await meeting.save();
  return meeting;
}

async function ackStats(meeting) {
  const acks = await Acknowledgement.find({ meetingId: meeting._id });
  const ackIds = new Set(acks.map((a) => a.employeeId.toString()));
  const audience = meeting.audienceEmployeeIds.map(String);
  const acknowledged = audience.filter((id) => ackIds.has(id)).length;
  return { total: audience.length, acknowledged, pending: audience.length - acknowledged, percentage: audience.length ? Math.round((100 * acknowledged) / audience.length) : 0 };
}

module.exports = { employeeVisibilityFilter, canAccess, getAccessibleMeeting, serialize, startGeneration, expireStaleGenerations, publish, ackStats };
