import { tenantModel } from "../config/tenant.js";
import mongoose from "mongoose";
const ref = (ref) => ({ type: mongoose.Schema.Types.ObjectId, ref, required: true });
const schema = new mongoose.Schema(
  {
    slot: ref("Slot"),
    course: ref("Course"),
    department: ref("Department"),
    teacher: ref("User"),
    instructor: ref("User"),
    date: { type: String, required: true },
    period: { type: Number, min: 1, max: 16 },
    day: Number,
    start: String,
    end: String,
    room: String,
    code: String,
    section: String,
    topic: { type: String, maxlength: 300 },
    completedAt: Date,
    updatedBy: ref("User"),
  },
  { timestamps: true, strict: "throw", optimisticConcurrency: true },
);
schema.index({ slot: 1, date: 1 }, { unique: true });
schema.index(
  { course: 1, date: 1, period: 1 },
  { unique: true, partialFilterExpression: { period: { $exists: true } } },
);
schema.index({ instructor: 1, date: 1 });
schema.index({ department: 1, date: 1 });
export const Lecture = tenantModel("Lecture", schema, "erp_lectures");
