import { tenantModel } from "../config/tenant.js";
import mongoose from "mongoose";
const person = (required = true) => ({
  type: mongoose.Schema.Types.ObjectId,
  ref: "User",
  required,
});
const text = (maxlength) => ({ type: String, trim: true, required: true, maxlength });
const money = { type: Number, required: true, min: 0, validate: Number.isSafeInteger };
function record(name, fields, states, index, unique = false) {
  const schema = new mongoose.Schema(
    { ...fields, status: { type: String, enum: states, default: states[0], required: true } },
    { timestamps: true, strict: "throw", optimisticConcurrency: true },
  );
  schema.index(index, { unique });
  schema.index({ status: 1, createdAt: -1 });
  return tenantModel(name, schema, "erp_" + name.toLowerCase());
}
export const Pay = record(
  "Payroll",
  {
    employee: person(),
    name: text(100),
    month: text(7),
    basic: money,
    allowance: money,
    deduction: money,
    net: money,
    prepared: person(),
    released: person(false),
    paid: String,
    reference: { type: String, maxlength: 60 },
  },
  ["Draft", "Released", "Paid"],
  { employee: 1, month: 1 },
  true,
);
export const StaffLeave = record(
  "StaffLeave",
  {
    employee: person(),
    name: text(100),
    start: text(10),
    end: text(10),
    reason: text(240),
    decision: String,
    reviewer: person(false),
  },
  ["Pending", "Approved", "Declined", "Cancelled"],
  { employee: 1, start: 1, end: 1 },
);
export const Asset = record(
  "Asset",
  {
    tag: text(40),
    name: text(100),
    location: text(100),
    cost: money,
    holder: person(false),
    assigned: String,
  },
  ["Available", "Assigned", "Maintenance", "Retired"],
  { tag: 1 },
  true,
);
export const Event = record(
  "CollegeEvent",
  {
    name: text(120),
    venue: text(100),
    date: text(10),
    start: text(5),
    capacity: { type: Number, min: 1, max: 5000, required: true },
    attendees: [person()],
    organizer: person(),
  },
  ["Scheduled", "Cancelled"],
  { date: 1, start: 1, venue: 1 },
);
export const Alumni = record(
  "Alumni",
  {
    member: person(),
    name: text(100),
    year: { type: Number, min: 1900, required: true },
    headline: text(120),
    bio: text(350),
    reviewer: person(false),
  },
  ["Pending", "Published", "Declined", "Hidden"],
  { member: 1 },
  true,
);
const club = { type: mongoose.Schema.Types.ObjectId, ref: "Club", required: true };
export const Club = record(
  "Club",
  {
    name: text(100),
    code: text(20),
    year: Number,
    capacity: Number,
    owner: person(),
    until: text(10),
  },
  ["Open", "Closed"],
  { year: 1, code: 1 },
  true,
);
export const Membership = record(
  "Membership",
  { student: person(), year: Number, club, choices: [club] },
  ["Joined", "Withdrawn"],
  { student: 1, year: 1, status: 1 },
);
Membership.schema.index({ club: 1, status: 1 });
export const Achievement = record(
  "Achievement",
  {
    student: person(),
    club,
    title: text(120),
    url: text(500),
    reviewer: person(false),
    decision: String,
  },
  ["Submitted", "Verified", "Returned"],
  { club: 1, student: 1, createdAt: -1 },
);
export const initInstitution = () =>
  Promise.all(
    [Pay, StaffLeave, Asset, Event, Alumni, Club, Membership, Achievement].map((m) => m.init()),
  );
