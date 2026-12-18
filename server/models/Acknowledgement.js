const mongoose = require("mongoose");

const ackSchema = new mongoose.Schema({
  meetingId: { type: mongoose.Schema.Types.ObjectId, ref: "Meeting", required: true },
  employeeId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  acknowledgedAt: { type: Date, default: Date.now },
});
ackSchema.index({ meetingId: 1, employeeId: 1 }, { unique: true });
ackSchema.index({ employeeId: 1 });

module.exports = mongoose.model("Acknowledgement", ackSchema);
