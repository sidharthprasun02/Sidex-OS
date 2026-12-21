import { tenantModel } from "../config/tenant.js";
import mongoose from "mongoose";
const ref = (ref) => ({ type: mongoose.Schema.Types.ObjectId, ref, required: true });
function model(name, fields, keys, unique = false) {
  const schema = new mongoose.Schema(fields, { timestamps: true, strict: "throw" });
  schema.index(keys, { unique });
  return tenantModel(name, schema, "erp_" + name.toLowerCase());
}
export const Feedback = model(
  "Feedback",
  {
    course: ref("Course"),
    student: ref("User"),
    faculty: ref("User"),
    clarity: { type: Number, min: 1, max: 5, required: true },
    support: { type: Number, min: 1, max: 5, required: true },
  },
  { course: 1, student: 1, faculty: 1 },
  true,
);
export const Grievance = model(
  "Grievance",
  {
    student: ref("User"),
    category: { type: String, required: true },
    subject: { type: String, required: true, maxlength: 100 },
    detail: { type: String, required: true, maxlength: 1200 },
    stage: { type: String, enum: ["Open", "Reviewing", "Resolved"], default: "Open" },
    reply: { type: String, maxlength: 600 },
    reviewer: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { student: 1, createdAt: -1 },
);
