import { useState } from "react";
import { api, message } from "../../api/http";
import { Button, Input, Badge } from "../../components/ui";
import { useAuth } from "../../hooks/useAuth";
import { date, money } from "./menu";
import { receiptBalance } from "./finance";

export default function Reversals({ row, done }) {
  const { can, announce } = useAuth();
  const [busy, wait] = useState(false),
    [error, fail] = useState("");
  async function save(event, payment, request) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = request
      ? {
          reversal: request._id,
          approve: form.get("decisionType") === "approve",
          decision: form.get("note"),
        }
      : {
          payment: payment._id,
          kind: form.get("kind"),
          amount: Math.round(Number(form.get("amount")) * 100),
          reason: form.get("note"),
        };
    wait(true);
    fail("");
    try {
      await api.post("/fees/" + row._id + (request ? "/reversal-review" : "/reversals"), payload);
      announce(request ? "Review recorded" : "Reversal submitted for approval");
      done();
    } catch (e) {
      fail(message(e));
      wait(false);
    }
  }
  return (
    <div className="finance">
      <strong>
        {row.student.name} · {row.title}
      </strong>
      <p>
        An approved reversal increases the outstanding balance. No funds are transferred. A
        different administrator must review each request.
      </p>
      {error && <p role="alert">{error}</p>}
      {row.payments.map((p) => {
        const entries = (row.reversals || []).filter((r) => r.payment === p._id);
        const remaining = receiptBalance(row, p);
        return (
          <article key={p._id}>
            <strong>
              {p.reference} · {p.method || "Unspecified"} · {date(p.date)}
            </strong>
            <p>
              Received {money(p.amount)} · Remaining {money(remaining)}
            </p>
            {entries.map((r) => (
              <div key={r._id} className="my-4">
                <Badge>{r.status}</Badge> {r.kind || "Correction"} · {money(r.amount)} ·{" "}
                {date(r.requestedAt)}
                <p>{r.reason}</p>
                {r.decision && (
                  <p>
                    {date(r.reviewedAt)} · {r.decision}
                  </p>
                )}
                {r.status === "Pending" && can("authorizeReversal", "fees") && !r.own && (
                  <form onSubmit={(e) => save(e, p, r)}>
                    <label className="field">
                      Decision
                      <select name="decisionType" required defaultValue="">
                        <option value="">Choose a decision</option>
                        <option value="reject">Reject</option>
                        <option value="approve">Approve reversal of {money(r.amount)}</option>
                      </select>
                    </label>
                    <Input label="Review note" name="note" required minLength={5} maxLength={240} />
                    <Button busy={busy}>Record decision</Button>
                  </form>
                )}
              </div>
            ))}
            {!p.online && remaining > 0 && !entries.some((r) => r.status === "Pending") && (
              <details>
                <summary className="cursor-pointer">Request reversal</summary>
                <form onSubmit={(e) => save(e, p)}>
                  <label className="field">
                    Adjustment type
                    <select name="kind" required>
                      <option value="Correction">Receipt correction</option>
                      <option value="Refund">Refund already paid externally</option>
                    </select>
                  </label>
                  <Input
                    label="Amount in INR"
                    type="number"
                    required
                    name="amount"
                    min="0.01"
                    step="0.01"
                    max={(remaining / 100).toFixed(2)}
                  />
                  <Input
                    label="Reason for correction"
                    required
                    name="note"
                    minLength={5}
                    maxLength={240}
                  />
                  <Button busy={busy}>Submit for approval</Button>
                </form>
              </details>
            )}
          </article>
        );
      })}
    </div>
  );
}
