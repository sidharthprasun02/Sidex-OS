import { tenantModel } from "../config/tenant.js";
import mongoose from "mongoose";
const ref = (ref) => ({ type: mongoose.Schema.Types.ObjectId, ref, required: true });
function model(name, fields, keys, unique = false) {
  const schema = new mongoose.Schema(fields, { timestamps: true, strict: "throw" });
  if (name === "Release") {
    schema.index({ status: 1, effective: 1 });
    schema.index({ "entries.course": 1, createdAt: -1 });
  }
  schema.index(keys, { unique });
  return tenantModel(name, schema, "erp_" + name.toLowerCase());
}
export const FollowUp = model(
  "FollowUp",
  {
    course: ref("Course"),
    student: ref("User"),
    editor: ref("User"),
    stage: { type: String, enum: ["Contacted", "Monitoring", "Closed"], required: true },
    due: String,
    baseline: Number,
    percent: Number,
    action: {
      type: String,
      enum: ["Reminder", "Meeting", "Recovery plan", "Review"],
      required: true,
    },
    revision: { type: Number, required: true },
  },
  { course: 1, student: 1, revision: -1 },
  true,
);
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

export const Release = model(
  "Release",
  {
    author: ref("User"),
    department: { type: mongoose.Schema.Types.ObjectId, ref: "Department" },
    kind: {
      type: String,
      enum: ["Published", "Reversed", "Added", "Edited", "Removed", "Scheduled", "Draft"],
      required: true,
    },
    effective: String,
    settings: { type: mongoose.Schema.Types.Mixed, select: false },
    digest: { type: String, select: false },
    original: { type: mongoose.Schema.Types.ObjectId, ref: "Release" },
    entries: [
      {
        _id: false,
        slot: ref("Slot"),
        course: ref("Course"),
        day: Number,
        start: String,
        end: String,
        room: String,
        label: String,
      },
    ],
    status: {
      type: String,
      enum: [
        "Draft",
        "Active",
        "Pending",
        "Rejected",
        "Reversed",
        "Recorded",
        "Scheduled",
        "Blocked",
        "Cancelled",
      ],
      required: true,
    },
    requester: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    requestedAt: Date,
    reason: String,
    reviewer: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    decision: String,
    reviewedAt: Date,
  },
  { department: 1, createdAt: -1 },
);
export const PlannerTemplate = model(
  "PlannerTemplate",
  {
    owner: ref("User"),
    department: { type: mongoose.Schema.Types.ObjectId, ref: "Department" },
    settings: {
      rooms: [{ _id: false, name: String, capacity: Number, closed: [Number] }],
      periods: Number,
      days: [Number],
      windows: [{ _id: false, start: String, end: String }],
      dailyLimit: Number,
    },
  },
  { owner: 1, department: 1 },
  true,
);

const slot = new mongoose.Schema(
  {
    provider: ref("User"),
    student: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    start: { type: Date, required: true },
    state: {
      type: String,
      enum: ["Available", "Booked", "Cancelled", "Completed"],
      default: "Available",
    },
    history: [
      { _id: false, actor: ref("User"), action: String, at: { type: Date, default: Date.now } },
    ],
  },
  { timestamps: true, strict: "throw", optimisticConcurrency: true },
);
slot.index({ provider: 1, start: 1 }, { unique: true });
slot.index(
  { student: 1, start: 1 },
  { unique: true, partialFilterExpression: { state: "Booked" } },
);
slot.index({ state: 1, start: 1 });
export const Appointment = tenantModel("Appointment", slot, "erp_appointments");
