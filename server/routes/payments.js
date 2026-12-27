import express from "express";
import { z } from "zod";
import { Invoice } from "../models/Operations.js";
import { mutate } from "../services/registrar.js";
import { recordPayment } from "../services/finance.js";
import { razorpay } from "../services/razorpay.js";
import { id } from "../config/academicValidation.js";
import { authorize, checkPermission } from "../middleware/auth.js";
import { fail, ok, validate } from "../utils/http.js";

const balance = (row) => row.amount - row.paid - row.aid;
const active = ["Creating", "Open", "Failed", "Authorized", "Review"];
const summary = (o) => ({
  order: o.remote,
  state: o.state,
  amount: o.amount,
  refunded: o.refunded || 0,
});
export function paymentProvider(config) {
  if (config.PAYMENT_PROVIDER !== "razorpay_test") return null;
  if (config.production || config.MULTI_TENANT || config.disposableDemo)
    throw Error("Use a dedicated single-institution test environment.");
  return razorpay(config, config.paymentTransport);
}
async function start(provider, student, invoice) {
  // Reserve first. The external API must never run inside a retried Mongo transaction.
  const reservation = await mutate(async () => {
    const row = await Invoice.findOne({ _id: invoice, student });
    if (!row) fail(404, "Invoice unavailable.");
    const amount = balance(row);
    if (amount < 100) fail(409, "Online checkout requires at least ₹1 outstanding.");
    const old = row.onlineOrders.find((o) => active.includes(o.state));
    if (old?.state === "Creating") {
      if (Date.now() - old.started.getTime() < 30000)
        fail(409, "Order creation in progress. Refresh shortly.");
      old.state = "Unavailable";
    } else if (old) {
      if (old.amount !== amount || ["Review", "Authorized"].includes(old.state))
        fail(409, "Check the existing payment before continuing.");
      return { id: invoice, existing: summary(old) };
    }
    row.onlineOrders.push({
      provider: provider.name,
      started: new Date(),
      state: "Creating",
      amount,
    });
    await row.save();
    return { id: invoice, amount, attempt: row.onlineOrders.at(-1).id };
  });
  if (reservation.existing) return reservation.existing;
  const { amount, attempt } = reservation;
  let remote;
  try {
    remote = await provider.create(amount, attempt);
  } catch (error) {
    await Invoice.updateOne(
      { _id: invoice, onlineOrders: { $elemMatch: { _id: attempt, state: "Creating" } } },
      { $set: { "onlineOrders.$.state": "Unavailable" } },
    );
    throw error;
  }
  return mutate(async () => {
    const row = await Invoice.findById(invoice);
    const o = row.onlineOrders.id(attempt);
    if (o.state !== "Creating") fail(409, "Order reservation changed.");
    o.remote = remote;
    o.state = balance(row) === amount ? "Open" : "Unavailable";
    await row.save();
    return { id: invoice, ...summary(o) };
  });
}
async function reconcile(provider, remote, student, confirmation) {
  const where = { "onlineOrders.remote": remote, ...(student ? { student } : {}) };
  const invoice = await Invoice.findOne(where);
  if (!invoice) fail(404, "Payment order unavailable.");
  const current = invoice.onlineOrders.find((o) => o.remote === remote);
  if (confirmation) provider.verify(current.remote, confirmation.payment, confirmation.signature);
  const result = await provider.inspect(remote, current.amount);
  if (confirmation && result.payment && result.payment !== confirmation.payment)
    fail(409, "Payment does not match checkout.");
  return mutate(async () => {
    const row = await Invoice.findOne(where);
    if (!row) fail(404, "Order unavailable.");
    const o = row.onlineOrders.id(current._id);
    if (
      o.payment &&
      (!result.payment || o.payment !== result.payment || o.refunded > result.refunded)
    )
      return { id: row.id, ...summary(o) };
    if (result.payment) {
      const previous = o.refunds.filter((r) => r.status === "processed");
      if (
        previous.some(
          (old) =>
            !result.refunds.some(
              (r) =>
                r.status === "processed" &&
                r.reference === old.reference &&
                r.amount === old.amount,
            ),
        )
      )
        fail(409, "Provider history differs from posted refunds. Check the original receipt.");
      let receipt = row.payments.find((p) => p.reference === result.payment && p.online);
      if (!receipt) {
        if (balance(row) < o.amount) {
          o.state = "Review";
          o.checked = new Date();
          o.attempts = result.attempts;
          await row.save();
          return { id: row.id, ...summary(o) };
        }
        recordPayment(
          row,
          { amount: o.amount, method: result.method, reference: result.payment },
          { _id: row.student },
        );
        receipt = row.payments.at(-1);
        receipt.online = true;
      }
      for (const r of result.refunds) {
        if (
          r.status !== "processed" ||
          row.reversals.some((x) => x.refundReference === r.reference)
        )
          continue;
        if (row.paid < r.amount) fail(409, "Refund exceeds posted payments.");
        row.reversals.push({
          payment: receipt._id,
          amount: r.amount,
          kind: "Refund",
          refundReference: r.reference,
          reason: "Verified sandbox refund",
          status: "Approved",
          reviewedAt: new Date(),
          decision: "Provider confirmed",
        });
        row.paid -= r.amount;
      }
    }
    o.set({ ...result, checked: new Date() });
    await row.save();
    return { id: row.id, ...summary(o) };
  });
}
export function webhook(app, provider) {
  if (!provider) return;
  app.post(
    "/api/payments/razorpay/webhook",
    express.raw({ type: "application/json", limit: "128kb", inflate: false }),
    async (req, res) => {
      const remote = await provider.notification(req.body, req.get("X-Razorpay-Signature"));
      if (remote && (await Invoice.exists({ "onlineOrders.remote": remote })))
        await reconcile(provider, remote);
      ok(res, { received: true });
    },
  );
}
export function paymentRoutes(router, provider, limit) {
  if (!provider) return;
  router.use((req, res, next) => {
    res.locals.onlineCheckout = true;
    next();
  });
  const student = authorize("student");
  const order = z.string().regex(/^order_[a-zA-Z0-9]{1,60}$/);
  router.post(
    "/fees/:id/order",
    student,
    checkPermission("fees", "request"),
    limit(10),
    validate(z.strictObject({})),
    async (req, res) => {
      if (!id.safeParse(req.params.id).success) fail(400, "Invalid invoice.");
      const result = await start(provider, req.user._id, req.params.id);
      if (result.state === "Unavailable")
        fail(409, "Invoice balance changed. Refresh before paying.");
      ok(res, { ...result, key: provider.key, currency: "INR" }, 201);
    },
  );
  router.post(
    "/fees/online/confirm",
    student,
    checkPermission("fees", "request"),
    limit(20),
    validate(
      z.strictObject({ order, payment: z.string().max(64), signature: z.string().max(128) }),
    ),
    async (req, res) => ok(res, await reconcile(provider, req.body.order, req.user._id, req.body)),
  );
  router.post(
    "/fees/online/reconcile",
    checkPermission("fees", "read"),
    limit(30),
    validate(z.strictObject({ order })),
    async (req, res) => {
      ok(
        res,
        await reconcile(
          provider,
          req.body.order,
          req.user.role === "student" ? req.user._id : null,
        ),
      );
    },
  );
}
