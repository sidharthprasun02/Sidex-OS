import { useState } from "react";
import { api, message } from "../../api/http";
import { useAuth } from "../../hooks/useAuth";
import { Button } from "../../components/ui";
const label = (d) =>
  d
    ? [d.holder?.name, d.duty.replaceAll("_", " "), d.department?.name].join(" · ")
    : "Unavailable duty";
export default function Withdrawals({ grant }) {
  const { announce } = useAuth();
  const [data, set] = useState(),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  async function load(event, request) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    wait(true);
    fail("");
    try {
      const mandate = grant.id;
      if (form.tagName === "FORM") {
        const values = Object.fromEntries(new FormData(form));
        const action = request ? "resolve-withdrawal" : "withdraw";
        const payload = request
          ? { request, approve: values.result === "approve", reason: values.reason }
          : values;
        await api.post("/university/" + action, { mandate, ...payload });
        form.reset();
        set(null);
        announce(request ? "Decision recorded." : "Sent for independent review.");
      }
      set((await api.post("/university/withdrawals", { mandate })).data.data);
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
    }
  }
  const reason = (
    <label>
      Reason
      <input name="reason" minLength={8} maxLength={300} required />
    </label>
  );
  return (
    <section className="my-4">
      <h3>Academic duty withdrawals</h3>
      <p>
        A registrar can request the withdrawal of a dean or acting HOD duty. Approval by an
        independent final authority ends the duty immediately.
      </p>
      <button type="button" className="student-link" onClick={(e) => load(e)} disabled={busy}>
        {busy ? "Loading…" : data ? "Refresh requests" : "View requests"}
      </button>
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          {data.active.length > 0 && (
            <form className="record-form my-4" onSubmit={(e) => load(e)}>
              <label>
                Active duty
                <select name="grant" required defaultValue="">
                  <option disabled value="">
                    Choose a duty
                  </option>
                  {data.active.map((d) => (
                    <option value={d._id} key={d._id}>
                      {label(d)}
                    </option>
                  ))}
                </select>
              </label>
              {reason}
              <Button busy={busy}>Request withdrawal</Button>
            </form>
          )}
          {!data.rows.length && <p>No requests.</p>}
          {data.rows.map((r) => (
            <article key={r._id} className="my-4">
              <strong>
                {label(r.grant)} · {r.inactive && r.status === "Pending" ? "Duty ended" : r.status}
              </strong>
              <p>
                {new Date(r.createdAt).toLocaleDateString()} · {r.reason}
              </p>
              {r.decision && <p>Decision · {r.decision}</p>}
              {r.canReview && !r.inactive && (
                <form className="record-form" onSubmit={(e) => load(e, r._id)}>
                  <label>
                    Decision
                    <select name="result" defaultValue="" required>
                      <option value="" disabled>
                        Choose a decision
                      </option>
                      <option value="reject">Reject request</option>
                      <option value="approve">Approve and revoke duty</option>
                    </select>
                  </label>
                  {reason}
                  <Button busy={busy}>Record decision</Button>
                </form>
              )}
            </article>
          ))}
        </>
      )}
    </section>
  );
}
