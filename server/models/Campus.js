import { tenantModel } from "../config/tenant.js";
import mongoose from "mongoose";
const { Schema } = mongoose;
const options = { timestamps: true, strict: "throw", optimisticConcurrency: true };
export const kinds = ["Library", "Hostel", "Transport"];
export const states = ["Pending", "Active", "Declined", "Cancelled", "Closed"];
const kind = { type: String, required: true, enum: kinds };
const line = (maxlength) => ({ type: String, required: true, trim: true, maxlength });
const facility = new Schema(
  {
    kind,
    code: { ...line(32), uppercase: true },
    name: line(120),
    details: line(400),
    stops: { type: [String], default: undefined },
    capacity: { type: Number, min: 1, max: 1000, required: true, validate: Number.isInteger },
    author: String,
    publisher: String,
    edition: String,
    isbn: String,
    subject: String,
    branch: String,
    rack: String,
    used: { type: Number, min: 0, default: 0 },
    archived: { type: Boolean, default: false },
    dailyFine: { type: Number, min: 0, max: 1000, validate: Number.isInteger },
  },
  options,
);
facility.index({ kind: 1, code: 1 }, { unique: true });
facility.index({ kind: 1, archived: 1, name: 1 });
export const Facility = tenantModel("Facility", facility, "erp_facilities");
const ref = (ref) => ({ type: Schema.Types.ObjectId, ref, required: true });
const allocation = new Schema(
  {
    kind,
    facility: ref("Facility"),
    snapshot: { name: line(120), code: line(32), details: line(400) },
    student: ref("User"),
    pickup: { type: String, maxlength: 100 },
    previous: { type: Schema.Types.ObjectId, ref: "Allocation" },
    fromCode: String,
    status: { type: String, enum: states, default: "Pending" },
    unit: { type: Number, min: 1, max: 1000 },
    due: String,
    issued: String,
    fineInvoice: Schema.Types.ObjectId,
    dailyFine: { type: Number, min: 0, max: 1000, validate: Number.isInteger },
    closed: String,
    decision: { type: String, maxlength: 240 },
  },
  options,
);
allocation.index({ student: 1, kind: 1, status: 1 });
allocation.index({ previous: 1, status: 1 });
allocation.index({ facility: 1, status: 1, createdAt: 1, _id: 1 });
allocation.index({ kind: 1, status: 1, due: 1 });
allocation.index(
  { facility: 1, unit: 1 },
  { unique: true, partialFilterExpression: { status: "Active" } },
);
export const Allocation = tenantModel("Allocation", allocation, "erp_allocations");

const visit = new Schema(
  {
    student: ref("User"),
    operator: ref("User"),
    branch: line(32),
    station: line(32),
    erp: line(48),
    date: line(10),
    open: { type: Boolean, default: true },
    exit: Date,
    exitOperator: Schema.Types.ObjectId,
    exitStation: String,
    correction: String,
  },
  options,
);
visit.index({ student: 1, branch: 1 }, { unique: true, partialFilterExpression: { open: true } });
visit.index({ branch: 1, date: 1, createdAt: -1 });
export const Visit = tenantModel("Visit", visit, "erp_visits");
const booking = new Schema(
  {
    facility: ref("Facility"),
    operator: ref("User"),
    student: Schema.Types.ObjectId,
    unit: { type: Number, min: 1, max: 1000, required: true },
    start: line(10),
    end: line(10),
    expires: Date,
    status: {
      type: String,
      enum: ["Hold", "Reserved", "Maintenance", "Cancelled", "Checked in"],
      required: true,
    },
    allocation: Schema.Types.ObjectId,
  },
  options,
);
booking.index({ facility: 1, unit: 1, start: 1, end: 1 });
booking.index({ student: 1, start: 1, end: 1 });
export const Booking = tenantModel("Booking", booking, "erp_bookings");
