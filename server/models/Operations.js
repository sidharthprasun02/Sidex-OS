import { tenantModel } from "../config/tenant.js";
import mongoose from "mongoose";
import { roles } from "../config/permissions.js";
const { Schema } = mongoose;
const ref = (ref, required = true) => ({ type: Schema.Types.ObjectId, ref, required, index: true });
const line = (maxlength = 120) => ({ type: String, required: true, trim: true, maxlength });
const money = {
  type: Number,
  required: true,
  min: 1,
  max: 1000000000,
  validate: Number.isSafeInteger,
};
const publication = { title: line(), body: line(3000), author: ref("User") };
function model(name, fields, unique) {
  const schema = new Schema(fields, { timestamps: true, strict: "throw" });
  schema.index({ createdAt: -1 });
  if (name === "Assignment") schema.index({ course: 1, due: 1, _id: 1 });
  if (name === "Subscription") {
    schema.index({ notices: 1, noticeFailed: 1, checked: 1 });
    schema.index({ digest: 1, digestFailed: 1, digestCheck: 1 });
  }
  if (name === "Invoice") {
    schema.index({ student: 1, due: 1 });
    schema.index({ student: 1, createdAt: -1, _id: -1 });
  }
  if (name === "Audit") schema.index({ resource: 1, createdAt: -1, _id: -1 });
  if (unique) schema.index(unique, { unique: true });
  return tenantModel(name, schema, "erp_" + name.toLowerCase());
}
const file = new Schema(
  { name: line(80), text: { type: String, required: true, maxlength: 16384 } },
  { _id: false },
);
const attempt = {
  body: line(3000),
  attachment: String,
  file,
  submittedAt: Date,
  late: Boolean,
  feedback: String,
  score: { type: Number, min: 0, max: 1000 },
  marks: { type: [Number], default: undefined },
  reviewer: ref("User", false),
  request: String,
  revision: Boolean,
};
export const Assignment = model(
  "Assignment",
  {
    ...publication,
    course: ref("Course"),
    due: line(10),
    attachment: String,
    opens: String,
    allowLate: Boolean,
    file,
    rubric: [{ _id: false, label: line(80), points: { type: Number, min: 1, max: 1000 } }],
    exemptions: [{ _id: false, student: ref("User"), reason: line(300) }],
    maximum: { type: Number, required: true, min: 1, max: 1000 },
  },
  { course: 1, title: 1 },
);
export const Submission = model(
  "Submission",
  {
    assignment: ref("Assignment"),
    student: ref("User"),
    ...attempt,
    history: [{ ...attempt, at: Date, event: String, _id: false }],
  },
  { assignment: 1, student: 1 },
);
export const Notice = model("Notice", {
  important: { type: Boolean, default: false },
  meetingDate: String,
  expires: String,
  ...publication,
  course: ref("Course", false),
  department: ref("Department", false),
  role: { type: String, enum: roles },
  batch: Number,
});
export const FeePlan = model(
  "FeePlan",
  {
    title: line(84),
    program: ref("Program"),
    semester: { type: Number, min: 1, max: 16, required: true },
    batch: { type: Number, min: 1900, max: 2200, required: true },
    lines: [{ label: line(64), amount: money }],
    dates: [String],
    lateFee: { type: Number, min: 0, max: 1000000000 },
    author: ref("User"),
  },
  { program: 1, semester: 1, batch: 1, title: 1 },
);
export const Invoice = model(
  "Invoice",
  {
    title: line(),
    student: ref("User"),
    due: line(10),
    departmentName: String,
    plan: ref("FeePlan", false),
    instalment: Number,
    concession: Number,
    creditNote: String,
    lateFee: Number,
    lateAppliedAt: Date,
    onlineOrders: [
      {
        provider: String,
        remote: String,
        amount: money,
        started: Date,
        checked: Date,
        state: {
          type: String,
          enum: [
            "Creating",
            "Unavailable",
            "Open",
            "Failed",
            "Authorized",
            "Captured",
            "Partially refunded",
            "Refunded",
            "Review",
          ],
        },
        payment: String,
        method: String,
        refunded: Number,
        attempts: [{ _id: false, payment: String, status: String, method: String }],
        refunds: [{ _id: false, reference: String, amount: money, status: String }],
      },
    ],
    amount: { ...money, min: 0 },
    lines: [{ label: line(64), amount: money }],
    paid: { type: Number, min: 0, default: 0 },
    aid: { type: Number, min: 0, default: 0, validate: Number.isSafeInteger },
    requests: [
      {
        kind: { type: String, enum: ["Transfer", "Scholarship"], required: true },
        amount: money,
        detail: line(120),
        status: { type: String, enum: ["Pending", "Approved", "Rejected"], default: "Pending" },
        submitted: { type: Date, default: Date.now },
        reviewed: Date,
        reviewer: { type: Schema.Types.ObjectId, ref: "User" },
        decision: { type: String, maxlength: 180 },
      },
    ],
    cheques: [
      {
        amount: money,
        reference: line(64),
        receivedBy: ref("User"),
        received: { type: Date, default: Date.now },
        state: { type: String, enum: ["Pending", "Cleared", "Bounced"], default: "Pending" },
        reviewer: ref("User", false),
        reviewed: Date,
        note: String,
      },
    ],
    payments: [
      {
        amount: money,
        reference: line(64),
        online: Boolean,
        method: {
          type: String,
          enum: [
            "Cash",
            "Bank transfer",
            "UPI",
            "Card",
            "Net banking",
            "Cheque",
            "Other",
            "Demo",
            "Unspecified",
          ],
        },
        receivedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
        date: { type: Date, default: Date.now },
      },
    ],
    reversals: [
      {
        payment: { type: Schema.Types.ObjectId, required: true },
        amount: money,
        reason: line(240),
        refundReference: String,
        kind: { type: String, enum: ["Correction", "Refund"] },
        requestedBy: ref("User", false),
        requestedAt: { type: Date, default: Date.now },
        status: { type: String, enum: ["Pending", "Approved", "Rejected"], default: "Pending" },
        reviewedBy: ref("User", false),
        reviewedAt: Date,
        decision: { type: String, maxlength: 240 },
      },
    ],
  },
  { student: 1, title: 1 },
);
Invoice.schema.index({ "cheques.reference": 1 }, { unique: true, sparse: true });
Invoice.schema.index({ "payments.reference": 1 }, { unique: true, sparse: true });
Invoice.schema.index({ "onlineOrders.remote": 1 });
export const Family = model(
  "Family",
  { student: ref("User"), parent: ref("User"), createdBy: ref("User") },
  { parent: 1, student: 1 },
);
export const Subscription = model(
  "Subscription",
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    since: Date,
    checked: { type: Date, index: true },
    notices: { type: Boolean, default: true },
    digest: { type: Boolean, default: false },
    digestDay: String,
    digestCheck: Date,
    digestLease: Date,
    noticeLease: Date,
    noticeAttempts: Number,
    digestAttempts: Number,
    noticeFailed: Date,
    digestFailed: Date,
    noticeCode: Number,
    digestCode: Number,
    digestRetry: Date,
    retryAfter: Date,
  },
  { user: 1 },
);
export const InboxRead = model(
  "InboxRead",
  {
    user: ref("User"),
    key: line(64),
    expires: { type: Date, required: true, expires: 0 },
  },
  { user: 1, key: 1 },
);
export const Audit = model("Audit", {
  actor: ref("User"),
  name: line(),
  action: line(),
  resource: line(),
  target: line(),
  count: Number,
});
export const Demand = model(
  "Demand",
  {
    invoice: ref("Invoice"),
    student: ref("User"),
    recipient: line(120),
    edition: { type: Number, required: true },
    status: {
      type: String,
      enum: ["Requested", "Prepared", "Returned", "Rejected", "Approved"],
      default: "Requested",
    },
    snapshot: Schema.Types.Mixed,
    preparedBy: ref("User", false),
    reviewedBy: ref("User", false),
    signatory: String,
    reason: String,
    issuedAt: Date,
    reference: String,
  },
  { invoice: 1, edition: 1 },
);
export const initOperations = () =>
  Promise.all(
    [
      Demand,
      FeePlan,
      Assignment,
      Submission,
      Notice,
      Invoice,
      Audit,
      Family,
      Subscription,
      InboxRead,
    ].map((m) => m.init()),
  );
