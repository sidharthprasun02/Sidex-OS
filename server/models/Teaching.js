import { tenantModel } from "../config/tenant.js";
import mongoose from "mongoose";

const { Schema } = mongoose;
const ref = (model) => ({ type: Schema.Types.ObjectId, ref: model, required: true });
const record = { course: ref("Course"), student: ref("User"), updatedBy: ref("User") };
const score = (max) => ({
  type: Number,
  min: 0,
  max,
  default: null,
  validate: (v) => v === null || Number.isInteger(v),
});
function model(name, fields, index) {
  const schema = new Schema(fields, {
    timestamps: true,
    strict: "throw",
    optimisticConcurrency: true,
  });
  schema.index(index, { unique: true });
  if (name === "Exam" || name === "Supplement") {
    schema.index({ phase: 1, publishAt: 1 });
    schema.index({ date: 1, room: 1 });
    schema.index({ invigilator: 1, date: 1 });
    schema.index({ "candidates.student": 1, date: 1 });
  }
  if (fields.student) schema.index({ student: 1, course: 1 });
  return tenantModel(name, schema, "erp_" + name.toLowerCase());
}
const lectureKey = { course: 1, date: 1, period: 1 };
export const RegisterClock = model(
  "RegisterClock",
  {
    course: ref("Course"),
    date: { type: String, required: true },
    period: { type: Number, required: true },
    firstMarkedAt: { type: Date, immutable: true },
    lockedAt: { type: Date, required: true, immutable: true },
    teacher: ref("User"),
    roster: [ref("User")],
    editor: ref("User"),
    revision: { type: Number, default: 0 },
  },
  lectureKey,
);
const correctionSchema = new Schema(
  {
    course: ref("Course"),
    department: ref("Department"),
    student: ref("User"),
    author: ref("User"),
    date: { type: String, required: true },
    period: { type: Number, required: true },
    version: Number,
    before: String,
    proposed: { type: String, enum: ["Present", "Absent", "Excused"], required: true },
    reason: { type: String, required: true, maxlength: 400 },
    decision: String,
    reviewer: { type: Schema.Types.ObjectId, ref: "User" },
    status: { type: String, enum: ["Pending", "Approved", "Rejected"], default: "Pending" },
  },
  { timestamps: true, strict: "throw" },
);
correctionSchema.index(
  { ...lectureKey, student: 1 },
  { unique: true, partialFilterExpression: { status: "Pending" } },
);
correctionSchema.index({ department: 1, status: 1, createdAt: -1 });
correctionSchema.index({ author: 1, createdAt: -1 });
correctionSchema.index({ student: 1, createdAt: -1 });
export const Correction = tenantModel("Correction", correctionSchema, "erp_attendance_corrections");
export const RegisterChange = model(
  "RegisterChange",
  {
    register: ref("RegisterClock"),
    revision: Number,
    editor: ref("User"),
    department: ref("Department"),
    reason: String,
    changes: [{ student: ref("User"), before: String, after: String }],
  },
  { register: 1, revision: 1 },
);
export const Attendance = model(
  "Attendance",
  {
    ...record,
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    period: { type: Number, min: 1, max: 16, required: true },
    status: { type: String, required: true, enum: ["Present", "Absent", "Excused"] },
  },
  { course: 1, date: 1, period: 1, student: 1 },
);
export const Mark = model(
  "Mark",
  {
    ...record,
    withheld: Boolean,
    scale: Schema.Types.Mixed,
    internal: score(99),
    external: score(99),
  },
  { course: 1, student: 1 },
);
export const Slot = model(
  "Slot",
  {
    course: ref("Course"),
    day: { type: Number, min: 1, max: 7, required: true },
    start: { type: String, required: true },
    end: { type: String, required: true },
    room: { type: String, trim: true, uppercase: true, required: true, maxlength: 48 },
    updatedBy: ref("User"),
  },
  { day: 1, start: 1, course: 1 },
);
export const phases = ["Scheduled", "Submitted", "Approved", "Published"];
const candidate = new Schema(
  {
    student: ref("User"),
    rollNumber: { type: String, required: true },
    seat: { type: Number, min: 1, required: true },
    held: Boolean,
    request: { type: String, maxlength: 500 },
    decision: { type: String, maxlength: 500 },
    original: Number,
    previousResult: Schema.Types.Mixed,
    result: Schema.Types.Mixed,
    attendance: Number,
    application: { type: String, enum: ["Pending", "Approved", "Detained"] },
    appliedAt: Date,
    ruling: String,
    reviewedBy: { type: Schema.Types.ObjectId, ref: "User" },
    reviewedAt: Date,
    backlog: Boolean,
    nextExam: Schema.Types.ObjectId,
  },
  { _id: false, strict: "throw" },
);
const examFields = {
  source: Schema.Types.ObjectId,
  scale: Schema.Types.Mixed,
  opens: String,
  closes: String,
  requireClearance: Boolean,
  edition: { type: Number, default: 1 },
  minimum: Number,
  publishAt: Date,
  publishedAt: Date,
  moderation: [{ _id: false, action: String, note: String, by: String, at: Date }],
  course: ref("Course"),
  examType: String,
  title: { type: String, required: true, maxlength: 90 },
  date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  start: { type: String, required: true },
  end: { type: String, required: true },
  room: { type: String, required: true, maxlength: 48 },
  capacity: { type: Number, min: 1, max: 2000, required: true },
  phase: { type: String, enum: phases, default: "Scheduled" },
  candidates: [candidate],
  invigilator: { type: Schema.Types.ObjectId, ref: "User" },
  updatedBy: ref("User"),
};
export const Exam = model("Exam", examFields, { course: 1 });
export const Supplement = model("Supplement", examFields, { course: 1, source: 1, createdAt: 1 });
export async function scheduledExams(filter, limit = 0) {
  const load = (Model) =>
    Model.find({ ...filter, phase: "Scheduled" })
      .sort({ date: 1, start: 1 })
      .limit(limit)
      .select("title date start room")
      .lean();
  const rows = [...(await load(Exam)), ...(await load(Supplement))].sort((a, b) =>
    (a.date + a.start).localeCompare(b.date + b.start),
  );
  return limit ? rows.slice(0, limit) : rows;
}
export const initTeaching = () =>
  Promise.all([
    Correction.init(),
    RegisterClock.init(),
    RegisterChange.init(),
    Attendance.init(),
    Mark.init(),
    Slot.init(),
    Exam.init(),
    Supplement.init(),
  ]);
