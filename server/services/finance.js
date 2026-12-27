import { Invoice } from "../models/Operations.js";
import { Scheme } from "../models/Registry.js";
import { fail } from "../utils/http.js";
import { today } from "./operations.js";

function checkBalance(invoice, amount) {
  if (amount > invoice.amount - invoice.paid - (invoice.aid || 0))
    fail(409, "Amount exceeds the outstanding balance. Refresh the invoice.");
}
export function recordPayment(invoice, { amount, reference, method = "Unspecified" }, actor) {
  checkBalance(invoice, amount);
  if (invoice.payments.some((p) => p.reference === reference))
    fail(409, "Payment already recorded.");
  invoice.payments.push({ amount, reference, method, receivedBy: actor._id });
  invoice.paid += amount;
}
export async function requestCredit(user, { kind, amount, detail, scheme }, key) {
  const invoice = await Invoice.findOne({ _id: key, student: user._id });
  if (!invoice) fail(404, "Invoice unavailable.");
  checkBalance(invoice, amount);
  if (scheme && kind !== "Scholarship") fail(400, "Select a scholarship request.");
  if (kind === "Scholarship") {
    const program = await Scheme.findOne(scheme ? { _id: scheme } : { subject: detail }).collation({
      locale: "en",
      strength: 2,
    });
    if (scheme && !program) fail(404, "Scholarship unavailable.");
    if (program) {
      if (program.closed || program.deadline < today()) fail(409, "Applications are closed.");
      detail = program.subject;
      const awarded = invoice.requests
        .filter((r) => r.kind === kind && r.status === "Approved" && r.detail === detail)
        .reduce((sum, r) => sum + r.amount, 0);
      if (awarded + amount > program.amount)
        fail(400, "Request exceeds the scholarship limit for this invoice.");
    }
  }
  if (invoice.requests.some((r) => r.kind === kind && r.status === "Pending"))
    fail(409, "An application of this type is already pending.");
  if (invoice.requests.length >= 50)
    fail(409, "Contact the accounts office for further adjustments.");
  if (kind === "Transfer") {
    if (!/^[a-zA-Z0-9_-]{3,64}$/.test(detail))
      fail(400, "Use 3–64 letters, numbers, underscores or hyphens for the bank reference.");
    detail = detail.toUpperCase();
    if (invoice.payments.some((p) => p.reference === detail))
      fail(409, "Payment already recorded.");
  }
  invoice.requests.push({ kind, amount, detail });
  return invoice.save();
}
export async function reviewCredit(user, { request, approve, decision }, key) {
  const invoice = await Invoice.findById(key);
  const item = invoice?.requests.id(request);
  if (!item) fail(404, "Application unavailable.");
  if (item.status !== "Pending") fail(409, "This application has already been reviewed.");
  if (approve) {
    checkBalance(invoice, item.amount);
    if (item.kind === "Transfer")
      recordPayment(
        invoice,
        { amount: item.amount, reference: item.detail, method: "Bank transfer" },
        user,
      );
    else invoice.aid = (invoice.aid || 0) + item.amount;
  }
  Object.assign(item, {
    status: approve ? "Approved" : "Rejected",
    decision,
    reviewed: new Date(),
    reviewer: user._id,
  });
  return invoice.save();
}

function remaining(invoice, payment) {
  const p = invoice.payments.id(payment);
  if (!p) fail(404, "Receipt unavailable.");
  return (
    p.amount -
    invoice.reversals
      .filter((r) => r.status === "Approved" && r.payment.equals(payment))
      .reduce((sum, r) => sum + r.amount, 0)
  );
}
export async function requestReversal(actor, data, key) {
  const row = await Invoice.findById(key);
  if (!row) fail(404, "Invoice unavailable.");
  if (row.payments.id(data.payment)?.online)
    fail(409, "Reconcile gateway refunds from the original online order.");
  if (data.amount > remaining(row, data.payment))
    fail(409, "Amount exceeds the remaining receipt value.");
  if (row.reversals.some((r) => r.payment.equals(data.payment) && r.status === "Pending"))
    fail(409, "This receipt already has a pending reversal.");
  row.reversals.push({ ...data, requestedBy: actor._id });
  return row.save();
}
export async function decideReversal(actor, { reversal, approve, decision }, key) {
  const row = await Invoice.findById(key);
  const item = row?.reversals.id(reversal);
  if (!item) fail(404, "Reversal unavailable.");
  if (item.refundReference) fail(409, "Verified gateway refunds cannot be reviewed manually.");
  if (item.requestedBy.equals(actor._id))
    fail(403, "A different administrator must review this request.");
  if (item.status !== "Pending") fail(409, "Already reviewed.");
  if (approve) {
    if (item.amount > remaining(row, item.payment) || item.amount > row.paid)
      fail(409, "Receipt balance changed.");
    row.paid -= item.amount;
  }
  Object.assign(item, {
    status: approve ? "Approved" : "Rejected",
    decision,
    reviewedAt: new Date(),
    reviewedBy: actor._id,
  });
  return row.save();
}
export function collections(match = {}, limit, daily = false, breakdown = false) {
  const group = (key) => [
    {
      $group: {
        _id: key,
        count: { $sum: 1 },
        gross: { $sum: "$entries.gross" },
        reversed: { $sum: "$entries.reversed" },
        refunds: { $sum: "$entries.refund" },
      },
    },
    { $set: { collected: { $subtract: ["$gross", "$reversed"] } } },
    { $sort: { _id: -1 } },
    ...(limit ? [{ $limit: limit }] : []),
  ];
  const details = (date, method) =>
    breakdown
      ? {
          day: { $dateToString: { date, format: "%Y-%m-%d", timezone: "Asia/Kolkata" } },
          method: { $ifNull: [method, "Unspecified"] },
        }
      : {};
  const originalMethod = {
    $let: {
      vars: {
        receipt: {
          $arrayElemAt: [
            {
              $filter: {
                input: "$payments",
                as: "receipt",
                cond: { $eq: ["$$receipt._id", "$$r.payment"] },
              },
            },
            0,
          ],
        },
      },
      in: "$$receipt.method",
    },
  };

  const month = (date) => ({
    $dateToString: { date, format: daily ? "%Y-%m-%d" : "%Y-%m", timezone: "Asia/Kolkata" },
  });
  return Invoice.aggregate([
    { $match: match },
    {
      $project: {
        department: { $ifNull: ["$departmentName", "Unassigned"] },
        entries: {
          $concatArrays: [
            {
              $map: {
                input: "$payments",
                as: "p",
                in: {
                  ...details("$$p.date", "$$p.method"),
                  month: month("$$p.date"),
                  gross: "$$p.amount",
                  reversed: 0,
                },
              },
            },
            {
              $map: {
                input: {
                  $filter: {
                    input: { $ifNull: ["$reversals", []] },
                    as: "r",
                    cond: { $eq: ["$$r.status", "Approved"] },
                  },
                },
                as: "r",
                in: {
                  ...details("$$r.reviewedAt", originalMethod),
                  refund: { $cond: [{ $eq: ["$$r.kind", "Refund"] }, "$$r.amount", 0] },
                  month: month("$$r.reviewedAt"),
                  gross: 0,
                  reversed: "$$r.amount",
                },
              },
            },
          ],
        },
      },
    },
    { $unwind: "$entries" },
    ...(breakdown
      ? [
          {
            $facet: {
              receipts: group("$entries.month"),
              daily: group("$entries.day"),
              methods: group("$entries.method"),
              departments: group("$department"),
            },
          },
        ]
      : group("$entries.month")),
  ]);
}
// Invoice totals are grouped by due month. Cash receipts use their actual posting month.
export async function financialReport() {
  const balance = { $subtract: ["$amount", { $add: ["$paid", { $ifNull: ["$aid", 0] }] }] };
  const asOf = today();
  const [invoices, [ledger], aging] = await Promise.all([
    Invoice.aggregate([
      {
        $group: {
          _id: { $substrBytes: ["$due", 0, 7] },
          count: { $sum: 1 },
          billed: { $sum: "$amount" },
          scholarships: { $sum: "$aid" },
          paid: { $sum: "$paid" },
          outstanding: { $sum: balance },
          overdue: { $sum: { $cond: [{ $lt: ["$due", today()] }, balance, 0] } },
        },
      },
      { $sort: { _id: -1 } },
    ]),
    collections({}, null, false, true),
    Invoice.aggregate([
      {
        $project: {
          balance,
          days: { $divide: [{ $subtract: [new Date(asOf), { $toDate: "$due" }] }, 86400000] },
        },
      },
      { $match: { balance: { $gt: 0 } } },
      {
        $group: {
          _id: {
            $switch: {
              branches: [0, 30, 60, 90].map((n, i) => ({
                case: { $lte: ["$days", n] },
                then: ["Current", "1–30 days", "31–60 days", "61–90 days"][i],
              })),
              default: "91+ days",
            },
          },
          count: { $sum: 1 },
          outstanding: { $sum: "$balance" },
          first: { $min: "$days" },
        },
      },
      { $sort: { first: 1 } },
    ]),
  ]);
  const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
  const totals = Object.fromEntries(
    ["billed", "scholarships", "outstanding", "overdue"].map((k) => [k, sum(invoices, k)]),
  );
  totals.collected = sum(ledger.receipts, "collected");
  totals.refunds = sum(ledger.receipts, "refunds");
  totals.corrections = sum(ledger.receipts, "reversed") - totals.refunds;
  totals.today = ledger.daily.find((r) => r._id === asOf)?.collected ?? 0;
  totals.month = ledger.receipts.find((r) => r._id === asOf.slice(0, 7))?.collected ?? 0;
  return { invoices, ...ledger, totals, aging, asOf };
}
