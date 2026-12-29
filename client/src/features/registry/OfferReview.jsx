import { useState } from "react";
import { api, message } from "../../api/http";
import { useAuth } from "../../hooks/useAuth";
import { Button } from "../../components/ui";
import { today } from "../teaching/data";

export default function OfferReview({ row, refresh }) {
  const [data, set] = useState(),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  const { announce } = useAuth();
  const path = "/registry/admissions/" + row._id;
  async function run(event) {
    event?.preventDefault();
    if (busy) return;
    wait(true);
    fail("");
    try {
      if (!event) set((await api.get(path + "/options")).data.data);
      else {
        const fields = Object.fromEntries(new FormData(event.currentTarget));
        await api.post(path + "/offer", { ...fields, version: row.__v });
        announce("Seat reserved. The applicant can respond through tracking.");
        refresh();
      }
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
    }
  }
  const expired = row.offer && new Date(row.offer.expires) <= new Date();
  const bookable =
    row.status === "Offered" && (!row.offer || expired || row.offer.state === "Released");
  return (
    <div>
      {row.offer && (
        <p>
          {expired && row.offer.state !== "Released" ? "Expired" : row.offer.state} · Section{" "}
          {row.offer.section} ·{" "}
          {new Date(row.offer.expires).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}{" "}
          IST
        </p>
      )}
      <button className="student-link" disabled={busy} onClick={() => run()}>
        {busy ? "Checking…" : bookable ? "Review and reserve seat" : "Check possible duplicates"}
      </button>
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          <p>
            Possible matches by email or name tokens. Up to ten per category. Verify identity before
            issuing an offer.
          </p>
          {!data.candidates.length && !data.accounts.length && <p>No matching records found.</p>}
          {[...data.candidates, ...data.accounts].map((c) => (
            <p key={c._id}>
              {c.name} · {c.email} · {c.status || "Student account"} {c.subject}
            </p>
          ))}
          {bookable &&
            (data.intakes.length ? (
              <form className="registry-editor" onSubmit={run}>
                <label>
                  First semester intake
                  <select required name="intake" defaultValue="">
                    <option value="">Choose intake</option>
                    {data.intakes.map((i) => (
                      <option key={i._id} value={i._id}>
                        {i.plan.batch} · {i.section} · {i.plan.title}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Hold through (IST)
                  <input type="date" required name="through" min={today()} />
                </label>
                <label>
                  Identity review reference (internal)
                  <input required name="review" minLength={8} maxLength={300} />
                </label>
                <label>
                  Letter terms for applicant
                  <textarea required name="terms" minLength={10} maxLength={800} />
                </label>
                <Button busy={busy}>Reserve and issue letter</Button>
              </form>
            ) : (
              <p>No eligible intake configured.</p>
            ))}
        </>
      )}
    </div>
  );
}
