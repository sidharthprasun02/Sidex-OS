import { Router } from "express";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { Setup } from "./setup.js";
import { Enrollment } from "../models/Academic.js";
import { Invoice, Demand } from "../models/Operations.js";
import { id } from "../config/academicValidation.js";
import { checkPermission } from "../middleware/auth.js";
import { mutate } from "../services/registrar.js";
import { ok, fail, validate } from "../utils/http.js";
export const demands = Router();
const path = "/fees/:invoice/letter";
const reason = z.string().trim().min(5).max(300);
const form = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("request"), recipient: z.string().trim().min(2).max(120) }),
  ...["prepare", "approve", "return", "reject"].map((action) =>
    z.strictObject({
      action: z.literal(action),
      reason,
      letter: id,
      version: z.number().int().nonnegative(),
    }),
  ),
]);
async function load(req) {
  if (!id.safeParse(req.params.invoice).success) fail(400, "Invalid invoice.");
  const invoice = await Invoice.findOne({
    _id: req.params.invoice,
    ...(req.user.role === "student" ? { student: req.user._id } : {}),
  })
    .populate("student", "name")
    .lean();
  if (!invoice?.student) fail(404, "Invoice unavailable.");
  const enrollment = await Enrollment.findOne({ student: invoice.student._id })
    .populate("program", "name")
    .lean();
  if (!enrollment) fail(409, "Enrollment required.");
  const setup = await Setup.findById("institution").select("name").lean();
  const snapshot = {
    institution: setup?.name || "Sidex OS",
    name: invoice.student.name,
    erp: enrollment.erpNumber,
    program: enrollment.program?.name,
    semester: enrollment.semester,
    title: invoice.title,
    lines: invoice.lines,
    due: invoice.due,
    amount: invoice.amount,
    concession: invoice.concession || 0,
    paid: invoice.paid,
    aid: invoice.aid || 0,
    balance: invoice.amount - invoice.paid - (invoice.aid || 0),
  };
  const row = await Demand.findOne({ invoice: invoice._id }).sort({ edition: -1 });
  return {
    row,
    snapshot,
    student: invoice.student._id,
    changed: !!row && JSON.stringify(snapshot) !== JSON.stringify(row.snapshot),
  };
}
demands.get(path, checkPermission("fees", "read"), async (req, res) => {
  const { row, snapshot, changed } = await load(req);
  ok(res, {
    row: row
      ? {
          ...row.toObject(),
          snapshot: row.status === "Approved" && !changed ? row.snapshot : undefined,
        }
      : null,
    changed,
    balance: snapshot.balance,
  });
});
demands.post(
  path,
  validate(form),
  (req, res, next) =>
    checkPermission(
      "fees",
      { request: "request", prepare: "review" }[req.body.action] || "approveLetter",
    )(req, res, next),
  async (req, res) => {
    const { action, recipient, reason, letter, version } = req.body;
    ok(
      res,
      await mutate(async () => {
        const { row, snapshot, student, changed } = await load(req);
        if (action === "request") {
          if (snapshot.balance <= 0 || (row && !changed && row.status !== "Rejected"))
            fail(409, "An outstanding balance and no current request are required.");
          const result = await Demand.create({
            invoice: req.params.invoice,
            student,
            snapshot,
            recipient,
            edition: (row?.edition || 0) + 1,
          });
          return { id: result.id };
        }
        if (!row || row.id !== letter || row.__v !== version || changed)
          fail(409, "Invoice or letter changed. Refresh and request a new edition if needed.");
        if (action === "prepare") {
          if (!["Requested", "Returned"].includes(row.status))
            fail(409, "Preparation unavailable.");
          row.preparedBy = req.user._id;
          row.status = "Prepared";
        } else {
          if (row.status !== "Prepared") fail(409, "Prepare the request before review.");
          if (row.preparedBy.equals(req.user._id))
            fail(403, "An independent finance reviewer is required.");
          row.reviewedBy = req.user._id;
          row.status = { approve: "Approved", reject: "Rejected", return: "Returned" }[action];
          if (action === "approve") {
            row.signatory = req.user.name;
            row.issuedAt = new Date();
            row.reference = "DL-" + randomUUID().toUpperCase();
          }
        }
        row.reason = reason;
        row.increment();
        await row.save();
        return { id: row.id };
      }),
    );
  },
);
