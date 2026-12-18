const mongoose = require("mongoose");
const { DEPARTMENTS } = require("../config/constants");

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ["hr", "employee"], required: true },
    department: { type: String, enum: DEPARTMENTS, required: true },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);
userSchema.index({ role: 1, department: 1, active: 1 });

userSchema.methods.toPublic = function () {
  return { id: this._id.toString(), name: this.name, email: this.email, role: this.role, department: this.department };
};

module.exports = mongoose.model("User", userSchema);
