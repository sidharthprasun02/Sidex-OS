import mongoose from "mongoose";
import { tenantModel } from "../config/tenant.js";
import { delegatedDuties } from "../config/permissions.js";
const ref = (ref) => ({ type: mongoose.Schema.Types.ObjectId, ref, required: true });
const schema = new mongoose.Schema(
  {
    holder: ref("User"),
    issuer: ref("User"),
    department: {
      ...ref("Department"),
      required: function () {
        return !delegatedDuties[this.duty]?.institution;
      },
    },
    duty: { type: String, enum: Object.keys(delegatedDuties), required: true },
    start: { type: Date, required: true },
    expiry: { type: Date, required: true },
    reason: { type: String, required: true, maxlength: 300 },
    revokedAt: Date,
    revokedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    revocation: String,
  },
  { timestamps: true, strict: "throw" },
);
schema.index({ holder: 1, duty: 1, department: 1, expiry: 1 });
export const Duty = tenantModel("Duty", schema, "erp_duties");
const intake = new mongoose.Schema(
  {
    plan: ref("FeePlan"),
    section: { type: String, required: true },
    capacity: { type: Number, min: 1, max: 5000, required: true },
    issuer: ref("User"),
  },
  { strict: "throw", timestamps: true },
);
intake.index({ plan: 1, section: 1 }, { unique: true });
export const Intake = tenantModel("Intake", intake, "erp_intakes");
export function activeDuty(actor, duty) {
  const now = new Date();
  return {
    holder: actor._id,
    duty,
    start: { $lte: now },
    expiry: { $gt: now },
    revokedAt: null,
    ...(duty === "acting_hod" ? { department: actor.department || null } : {}),
  };
}

// Append-only institution decisions. Bind to a particular grant, never a future holder.
export const ApexDecision = tenantModel(
  "ApexDecision",
  new mongoose.Schema(
    {
      _id: { type: Number, min: 1, required: true },
      grant: { type: mongoose.Schema.Types.ObjectId, ref: "Duty", default: null },
      issuer: ref("User"),
      reason: { type: String, required: true, minlength: 8, maxlength: 300 },
    },
    { strict: "throw", timestamps: true },
  ),
  "erp_apex_decisions",
);

const withdrawal = new mongoose.Schema(
  {
    grant: ref("Duty"),
    author: ref("User"),
    mandate: ref("Duty"),
    reason: { type: String, minlength: 8, maxlength: 300, required: true },
    status: { type: String, enum: ["Pending", "Approved", "Rejected"], default: "Pending" },
    reviewer: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    authority: { type: mongoose.Schema.Types.ObjectId, ref: "Duty" },
    decision: { type: String, maxlength: 300 },
  },
  { timestamps: true, strict: "throw" },
);
withdrawal.index({ grant: 1 }, { unique: true, partialFilterExpression: { status: "Pending" } });
withdrawal.index({ author: 1, createdAt: -1 });
export const Withdrawal = tenantModel("Withdrawal", withdrawal, "erp_academic_withdrawals");
