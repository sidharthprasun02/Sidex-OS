import { tenantModel } from "../config/tenant.js";
import mongoose from "mongoose";
const line = (maxlength) => ({ type: String, required: true, trim: true, maxlength });
const ref = (ref) => ({ type: mongoose.Schema.Types.ObjectId, ref, required: true });
function model(name, fields, index) {
  const schema = new mongoose.Schema(fields, { timestamps: true, strict: "throw" });
  schema.index(index);
  return tenantModel(name, schema, "erp_" + name.toLowerCase());
}
export const Admission = model(
  "Admission",
  {
    name: line(100),
    email: line(254),
    program: ref("Program"),
    subject: line(150),
    statement: line(800),
    digest: { ...line(64), select: false, unique: true },
    status: {
      type: String,
      enum: ["Submitted", "Reviewing", "Offered", "Declined"],
      default: "Submitted",
    },
    reply: String,
    reviewer: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    conversion: {
      student: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      erpNumber: String,
      invoice: { type: mongoose.Schema.Types.ObjectId, ref: "Invoice" },
      operator: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      evidence: String,
      at: Date,
    },
  },
  { status: 1, createdAt: -1 },
);
export const Certificate = model(
  "Certificate",
  {
    student: ref("User"),
    issuer: ref("User"),
    name: line(100),
    subject: line(100),
    description: line(500),
    issued: line(10),
    status: { type: String, enum: ["Valid", "Revoked"], default: "Valid" },
    revoked: String,
  },
  { student: 1, issued: -1 },
);
export const Scheme = model(
  "Scheme",
  {
    subject: { ...line(90), unique: true },
    description: line(500),
    amount: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    deadline: line(10),
    issuer: ref("User"),
    closed: { type: Boolean, default: false },
  },
  { closed: 1, deadline: 1 },
);

export const DocumentRequest = model(
  "DocumentRequest",
  {
    student: ref("User"),
    subject: line(60),
    status: line(40),
    certificate: { type: mongoose.Schema.Types.ObjectId, ref: "Certificate" },
    history: [
      {
        status: line(40),
        note: line(300),
        actor: ref("User"),
        at: { type: Date, default: Date.now },
      },
    ],
  },
  { student: 1, createdAt: -1 },
);

const registration = new mongoose.Schema(
  {
    student: ref("User"),
    term: ref("AcademicTerm"),
    semester: Number,
    snapshot: mongoose.Schema.Types.Mixed,
    address: line(300),
    status: {
      type: String,
      enum: ["Submitted", "Correction", "Approved", "Rejected"],
      required: true,
    },
    history: [mongoose.Schema.Types.Mixed],
  },
  { timestamps: true, strict: "throw", optimisticConcurrency: true },
);
registration.index({ student: 1, term: 1, semester: 1 }, { unique: true });
registration.index({ "snapshot.elective._id": 1, status: 1 });
registration.index({ status: 1, updatedAt: -1 });
export const Registration = tenantModel("Registration", registration, "erp_registrations");

const elective = new mongoose.Schema(
  {
    program: ref("Program"),
    term: ref("AcademicTerm"),
    semester: { type: Number, required: true, min: 1 },
    batch: Number,
    sections: [String],
    code: line(32),
    name: line(100),
    capacity: { type: Number, min: 1, max: 5000, required: true },
    issuer: ref("User"),
  },
  { timestamps: true, strict: "throw" },
);
elective.index({ program: 1, term: 1, semester: 1, code: 1 }, { unique: true });
export const Elective = tenantModel("Elective", elective, "erp_electives");
