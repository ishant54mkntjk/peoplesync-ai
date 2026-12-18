const Acknowledgement = require("../models/Acknowledgement");
const User = require("../models/User");
const { HttpError } = require("../middleware/errors");
const { ackStats } = require("./meetingService");

async function acknowledge(meeting, employee) {
  if (employee.role !== "employee") throw new HttpError(403, "Only employees acknowledge meeting updates");
  // Idempotent upsert + unique index => no duplicate records even with double clicks
  const key = { meetingId: meeting._id, employeeId: employee._id };
  try {
    const res = await Acknowledgement.findOneAndUpdate(key, { $setOnInsert: { acknowledgedAt: new Date() } }, { upsert: true, returnDocument: "after", includeResultMetadata: true });
    return { acknowledgement: res.value, created: !res.lastErrorObject?.updatedExisting };
  } catch (e) {
    if (e.code !== 11000) throw e; // concurrent duplicate click lost the race: record already exists
    return { acknowledgement: await Acknowledgement.findOne(key), created: false };
  }
}

async function getForEmployee(meetingId, employeeId) {
  return Acknowledgement.findOne({ meetingId, employeeId });
}

async function report(meeting) {
  const acks = await Acknowledgement.find({ meetingId: meeting._id });
  const ackMap = new Map(acks.map((a) => [a.employeeId.toString(), a.acknowledgedAt]));
  const users = await User.find({ _id: { $in: meeting.audienceEmployeeIds } }).sort({ name: 1 });
  const acknowledged = [];
  const pending = [];
  for (const u of users) {
    const row = { id: u._id.toString(), name: u.name, email: u.email, department: u.department };
    if (ackMap.has(row.id)) acknowledged.push({ ...row, acknowledgedAt: ackMap.get(row.id) });
    else pending.push(row);
  }
  return { stats: await ackStats(meeting), acknowledged, pending };
}

module.exports = { acknowledge, getForEmployee, report };
