import { createHmac, timingSafeEqual } from "node:crypto";
import { fail } from "../utils/http.js";

const valid = (secret, data, signature) =>
  typeof signature === "string" &&
  /^[a-f0-9]{64}$/i.test(signature) &&
  timingSafeEqual(
    createHmac("sha256", secret).update(data).digest(),
    Buffer.from(signature, "hex"),
  );
const paymentId = /^pay_[A-Za-z0-9]+$/;
const orderId = /^order_[A-Za-z0-9]+$/;
const methods = { upi: "UPI", netbanking: "Net banking", card: "Card" };
const channel = (m) => (Object.hasOwn(methods, m) ? methods[m] : "Other");
export function razorpay(config, request = fetch) {
  const {
    RAZORPAY_KEY_ID: key,
    RAZORPAY_KEY_SECRET: secret,
    RAZORPAY_WEBHOOK_SECRET: webhook,
  } = config;
  if (!/^rzp_test_[A-Za-z0-9]+$/.test(key) || !secret || !webhook || secret === webhook)
    throw Error("Sandbox credentials required");
  async function call(path, body) {
    try {
      const r = await request("https://api.razorpay.com/v1/" + path, {
        method: body ? "POST" : "GET",
        redirect: "error",
        signal: AbortSignal.timeout(8000),
        headers: {
          Authorization: "Basic " + Buffer.from(key + ":" + secret).toString("base64"),
          "Content-Type": "application/json",
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (!r.ok) throw Error();
      return await r.json();
    } catch {
      fail(502, "Payment provider unavailable. Retry the status check shortly.");
    }
  }
  return {
    name: "Razorpay Test",
    key,
    async create(amount, receipt) {
      const order = await call("orders", {
        amount,
        currency: "INR",
        receipt,
        partial_payment: false,
      });
      if (
        !orderId.test(order.id) ||
        order.amount !== amount ||
        order.currency !== "INR" ||
        order.receipt !== receipt ||
        order.status !== "created"
      )
        fail(502, "Invalid order response.");
      return order.id;
    },
    verify(order, payment, signature) {
      if (!paymentId.test(payment) || !valid(secret, order + "|" + payment, signature))
        fail(400, "Invalid checkout signature.");
    },
    async notification(raw, signature) {
      if (!Buffer.isBuffer(raw) || !valid(webhook, raw, signature))
        fail(400, "Invalid notification signature.");
      let event;
      try {
        event = JSON.parse(raw.toString("utf8"));
      } catch {
        fail(400, "Invalid notification.");
      }
      if (
        ![
          "payment.captured",
          "payment.authorized",
          "payment.failed",
          "order.paid",
          "refund.processed",
          "refund.failed",
          "refund.created",
        ].includes(event?.event)
      )
        return null;
      let order = event.payload?.payment?.entity?.order_id || event.payload?.order?.entity?.id;
      if (!order && event.event.startsWith("refund.")) {
        const payment = event.payload?.refund?.entity?.payment_id;
        if (!paymentId.test(payment)) fail(400, "Missing refund payment.");
        order = (await call("payments/" + payment)).order_id;
      }
      if (!orderId.test(order)) fail(400, "Missing notification order.");
      return order;
    },
    async inspect(order, amount) {
      if (!orderId.test(order)) fail(400, "Invalid order.");
      const { items } = await call("orders/" + order + "/payments");
      if (
        !Array.isArray(items) ||
        items.some(
          (p) =>
            p.order_id !== order ||
            !paymentId.test(p.id) ||
            p.amount !== amount ||
            p.currency !== "INR" ||
            !["created", "authorized", "failed", "captured", "refunded"].includes(p.status),
        )
      )
        fail(502, "Payment details do not match the order.");
      const attempts = items.map((p) => ({
        payment: p.id,
        status: p.status,
        method: channel(p.method),
      }));
      const settled = items.filter((p) => ["captured", "refunded"].includes(p.status));
      if (settled.length > 1 || settled.some((p) => p.captured !== true))
        fail(502, "Check provider capture status.");
      const payment = settled[0];
      if (!payment)
        return {
          attempts,
          state: items.some((p) => p.status === "authorized")
            ? "Authorized"
            : items.length && items.every((p) => p.status === "failed")
              ? "Failed"
              : "Open",
        };
      const refunds = [];
      // A new refund can still be pending while the captured amount is unchanged.
      {
        for (let skip = 0; skip < 1000; skip += 100) {
          const page = await call("payments/" + payment.id + "/refunds?count=100&skip=" + skip);
          if (!Array.isArray(page.items)) fail(502, "Invalid refund response.");
          for (const r of page.items) {
            if (
              r.payment_id !== payment.id ||
              !/^rfnd_[A-Za-z0-9]+$/.test(r.id) ||
              r.currency !== "INR" ||
              !Number.isSafeInteger(r.amount) ||
              r.amount <= 0 ||
              !["processed", "pending", "failed"].includes(r.status) ||
              refunds.some((x) => x.reference === r.id)
            )
              fail(502, "Invalid refund details.");
            refunds.push({ reference: r.id, amount: r.amount, status: r.status });
          }
          if (page.items.length < 100) break;
        }
      }
      const refunded = refunds
        .filter((r) => r.status === "processed")
        .reduce((n, r) => n + r.amount, 0);
      if (
        refunded > amount ||
        refunded !== (payment.amount_refunded ?? 0) ||
        (payment.status === "refunded" && refunded !== amount)
      )
        fail(502, "Refund details pending. Retry reconciliation.");
      return {
        attempts,
        payment: payment.id,
        method: channel(payment.method),
        refunds,
        refunded,
        state: refunded === amount ? "Refunded" : refunded ? "Partially refunded" : "Captured",
      };
    },
  };
}
