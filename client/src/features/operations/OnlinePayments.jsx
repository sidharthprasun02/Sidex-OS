import { useState } from "react";
import { api, message } from "../../api/http";
import { Button, Badge } from "../../components/ui";
import { useAuth } from "../../hooks/useAuth";
import { money } from "./menu";
import { balance } from "./finance";

let loading;
function checkout() {
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  if (!loading)
    loading = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.async = true;
      script.onload = () => (window.Razorpay ? resolve(window.Razorpay) : reject(new Error()));
      script.onerror = () => reject(new Error());
      document.head.appendChild(script);
    }).catch((err) => {
      loading = null;
      throw err;
    });
  return loading;
}
export default function OnlinePayments({ row, done }) {
  const { user, announce } = useAuth();
  const [busy, wait] = useState(false),
    [error, fail] = useState("");
  const student = user.role === "student";
  const history = row.onlineOrders || [];
  async function sync(order, callback) {
    wait(true);
    fail("");
    try {
      const path = callback ? "confirm" : "reconcile";
      const { data } = await api.post(
        "/fees/online/" + path,
        callback
          ? { order, payment: callback.razorpay_payment_id, signature: callback.razorpay_signature }
          : { order },
      );
      announce("Sandbox payment · " + data.data.state);
      done();
    } catch (e) {
      fail(message(e) + " Check the order status before retrying checkout.");
      wait(false);
    }
  }
  async function pay(event) {
    const dialog = event.currentTarget.closest("dialog");
    wait(true);
    fail("");
    try {
      const Razorpay = await checkout();
      const {
        data: { data: o },
      } = await api.post("/fees/" + row._id + "/order", {});
      if (!o.key?.startsWith("rzp_test_") || o.amount !== balance(row) || o.currency !== "INR") {
        fail("Checkout details changed. Reload the invoice.");
        wait(false);
        return;
      }
      let confirming = false;
      function finish(result) {
        if (confirming) return;
        confirming = true;
        if (dialog?.isConnected && !dialog.open) dialog.showModal();
        sync(o.order, result);
      }
      const widget = new Razorpay({
        key: o.key,
        amount: o.amount,
        currency: o.currency,
        order_id: o.order,
        name: "Sidex OS · Test mode",
        description: "Sandbox fee payment",
        handler: finish,
        modal: { ondismiss: () => finish() },
        retry: { enabled: false },
      });
      // The native dialog would otherwise sit above the provider iframe.
      if (!dialog?.isConnected) return;
      dialog.close();
      widget.open();
    } catch (e) {
      if (dialog?.isConnected && !dialog.open) dialog.showModal();
      fail(
        e.response ? message(e) : "Could not open test checkout. Check your connection and retry.",
      );
      wait(false);
    }
  }
  return (
    <div className="finance">
      <Badge>Razorpay · Test mode</Badge>
      <strong>
        {row.title} · {money(balance(row))} outstanding
      </strong>
      <p>
        Use test details only. UPI, cards and net banking depend on the methods enabled in the test
        account.
      </p>
      {student && balance(row) >= 100 && (
        <Button busy={busy} onClick={pay}>
          Open test checkout
        </Button>
      )}
      {student && balance(row) > 0 && balance(row) < 100 && (
        <p>Online checkout requires a balance of ₹1 or more.</p>
      )}
      {error && <p role="alert">{error}</p>}
      {!history.length && <p>No online orders yet.</p>}
      {[...history].reverse().map((o) => (
        <article key={o._id}>
          <strong>
            {money(o.amount)} · {o.state}
          </strong>
          <small>
            {o.remote || "No provider order"} · {new Date(o.started).toLocaleString("en-IN")}
          </small>
          {o.state === "Review" && (
            <p>Balance changed. Contact accounts before attempting another payment.</p>
          )}
          {o.attempts?.map((p) => (
            <p key={p.payment}>
              {p.payment} · {p.method} · {p.status}
            </p>
          ))}
          {o.refunds?.map((r) => (
            <p key={r.reference}>
              Refund {money(r.amount)} · {r.status} · {r.reference}
            </p>
          ))}
          {o.remote && (
            <Button disabled={busy} onClick={() => sync(o.remote)}>
              {student ? "Check status" : "Reconcile order"}
            </Button>
          )}
        </article>
      ))}
    </div>
  );
}
