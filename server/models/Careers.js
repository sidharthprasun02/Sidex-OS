import { tenantModel } from "../config/tenant.js";
import mongoose from "mongoose";
const { Schema } = mongoose;
const options = { timestamps: true, strict: "throw", optimisticConcurrency: true };
const line = (maxlength) => ({ type: String, trim: true, required: true, maxlength });
const ref = (ref) => ({ type: Schema.Types.ObjectId, required: true, ref });
export const types = ["Placement", "Internship"];
export const stages = [
  "Applied",
  "Shortlisted",
  "Interview",
  "Offered",
  "Accepted",
  "Declined",
  "Withdrawn",
  "Rejected",
  "Joined",
  "Completed",
];
const company = new Schema(
  {
    name: line(100),
    sector: line(80),
    email: { ...line(254), lowercase: true },
    archived: { type: Boolean, default: false },
  },
  options,
);
company.index({ name: 1 }, { unique: true, collation: { locale: "en", strength: 2 } });
const opening = new Schema(
  {
    company: ref("Company"),
    title: line(120),
    kind: { type: String, enum: types, required: true },
    location: line(100),
    description: line(2000),
    compensation: line(100),
    semester: { type: Number, min: 1, max: 16, required: true },
    deadline: line(10),
    closed: { type: Boolean, default: false },
  },
  options,
);
opening.index({ closed: 1, deadline: 1 });
opening.index({ company: 1, kind: 1, title: 1, deadline: 1 }, { unique: true });
const event = new Schema(
  {
    status: { type: String, enum: stages, required: true },
    note: line(600),
    date: String,
    start: String,
    letter: { type: String, maxlength: 500 },
    at: { type: Date, default: Date.now },
    attendance: { type: String, enum: ["Present", "Absent"] },
    recordedAt: Date,
    recordedBy: Schema.Types.ObjectId,
    actor: ref("User"),
  },
  { _id: false },
);
const application = new Schema(
  {
    student: ref("User"),
    opening: ref("Opening"),
    statement: line(1500),
    portfolio: { type: String, maxlength: 500 },
    resume: { type: String, maxlength: 500 },
    rollNumber: line(40),
    semester: Number,
    status: { type: String, enum: stages, default: "Applied" },
    history: [event],
  },
  options,
);
application.index({ student: 1, opening: 1 }, { unique: true });
const resume = new Schema({ student: ref("User"), url: line(500) }, options);
resume.index({ student: 1 }, { unique: true });
export const Resume = tenantModel("Resume", resume, "erp_resumes");
application.index({ opening: 1, status: 1 });
application.index({ status: 1, updatedAt: -1 });
export const Company = tenantModel("Company", company, "erp_companies");
export const Opening = tenantModel("Opening", opening, "erp_openings");
export const Application = tenantModel("Application", application, "erp_applications");
