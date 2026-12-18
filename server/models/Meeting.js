const mongoose = require("mongoose");
const { DEPARTMENTS } = require("../config/constants");

const meetingSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, default: "", maxlength: 5000 },
    meetingDate: { type: Date, required: true },
    meetingNotes: { type: String, default: "", maxlength: 50000 },
    acknowledgeBy: { type: Date, default: null }, // optional acknowledgement deadline set by HR
    departments: [{ type: String, enum: DEPARTMENTS }],
    companyWide: { type: Boolean, default: false },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },

    originalFileName: String,
    // Where the original file lives. None of these are ever sent to clients.
    storage: { type: String, enum: ["local", "blob"], default: "local" },
    storedFileName: String, // local: random name in server/uploads
    blobUrl: String, // blob: private Vercel Blob URL (requires the server token to read)
    blobPathname: { type: String, index: { unique: true, sparse: true } },
    fileType: { type: String, enum: ["pdf", "pptx"] },
    fileSize: Number,

    // [{ sourceType: "page" | "slide", sourceNumber, text }]
    extractedContent: { type: Array, default: [] },
    extractionError: { type: String, default: null },

    aiGeneratedContent: { type: Object, default: null }, // raw validated AI output, kept separately
    approvedContent: { type: Object, default: null }, // HR-reviewed version that employees see
    contentEditedByHR: { type: Boolean, default: false },
    aiProvider: String,
    aiModel: String,
    aiDurationMs: Number,
    aiUsage: { type: Object, default: null }, // token counts reported by the provider
    aiGeneratedAt: Date,

    processingStatus: { type: String, enum: ["uploaded", "processing", "completed", "failed"], default: "uploaded" },
    processingError: { type: String, default: null },
    processingStartedAt: { type: Date, default: null }, // used to recover generations cut off by a timeout

    status: { type: String, enum: ["draft", "published"], default: "draft" },
    publishedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    publishedAt: { type: Date, default: null },
    audienceEmployeeIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
  },
  { timestamps: true }
);
meetingSchema.index({ status: 1, departments: 1 });
meetingSchema.index({ status: 1, companyWide: 1 });

module.exports = mongoose.model("Meeting", meetingSchema);
