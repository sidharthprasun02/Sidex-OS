import mongoose from "mongoose";
import { tenantModel } from "../config/tenant.js";
const { Schema } = mongoose;
export const types = [
  "Attendance",
  "Exam query",
  "Mentoring",
  "Grievance appeal",
  "Receipt review",
  "Hostel leave",
  "Past paper",
  "Syllabus",
  "Placement advice",
];
export const states = [
  "Open",
  "Answered",
  "Closed",
  "Approved",
  "Denied",
  "Outside",
  "Returned",
  "Cancelled",
];
const ref = (ref, required = false) => ({ type: Schema.Types.ObjectId, ref, required });
const schema = new Schema(
  {
    student: ref("User", true),
    erp: { type: String, required: true },
    kind: { type: String, enum: types, required: true },
    status: { type: String, enum: states, default: "Open" },
    course: ref("Course"),
    teacher: ref("User"),
    allocation: ref("Allocation"),
    invoice: ref("Invoice"),
    grievance: ref("Grievance"),
    excluded: ref("User"),
    reference: { type: String, required: true, maxlength: 180 },
    start: String,
    end: String,
    events: [
      {
        _id: false,
        by: ref("User", true),
        action: { type: String, required: true },
        note: { type: String, required: true, maxlength: 800 },
        at: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true, strict: "throw", optimisticConcurrency: true },
);
schema.index({ student: 1, updatedAt: -1 });
schema.index({ teacher: 1, kind: 1, status: 1 });
schema.index({ kind: 1, status: 1, updatedAt: -1 });
export const ServiceCase = tenantModel("ServiceCase", schema, "erp_service_cases");
