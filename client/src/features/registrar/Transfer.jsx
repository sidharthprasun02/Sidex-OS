import { useState } from "react";
import { api, message } from "../../api/http";
import { Button, Modal } from "../../components/ui";
import { today } from "../teaching/data";

export default function Transfer({ row, done }) {
  const [open, toggle] = useState(false),
    [preview, set] = useState(),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  const move = row.transfer;
  const pending = move?.status === "Scheduled";
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    const form = Object.fromEntries(new FormData(e.currentTarget));
    if (!form.programCode) delete form.programCode;
    wait(true);
    fail("");
    try {
      if (pending) {
        await api.post("/university/cancel-transfer", { move: move._id, reason: form.reason });
        toggle(false);
        done("Scheduled transfer cancelled.");
        return;
      }
      const { data } = await api.post("/university/transfer", {
        enrollment: row._id,
        ...form,
        confirm: preview?.digest,
      });
      if (preview) {
        toggle(false);
        done(
          data.data.review
            ? "Sent for registrar review"
            : data.data.scheduled
              ? "Transfer scheduled for " + data.data.effective
              : "Section transferred.",
        );
      } else set(data.data);
    } catch (err) {
      fail(message(err));
      set(null);
    } finally {
      wait(false);
    }
  }
  return (
    <>
      {move && (
        <small>
          {move.status} · {move.section} · {move.effective}{" "}
          {move.status === "Blocked" && move.decision}
        </small>
      )}
      {move?.status !== "Review" && (
        <button
          onClick={() => {
            toggle(true);
            fail("");
            set(null);
          }}
        >
          {pending ? "Cancel transfer" : "Transfer section"}
        </button>
      )}
      {open && (
        <Modal
          title={"Transfer · " + row.rollNumber}
          onClose={() => {
            if (!busy) toggle(false);
          }}
        >
          <form className="record-form" onSubmit={submit} onChange={() => set(null)}>
            {pending ? (
              <p>
                Release the reserved seat in {move.section} for {move.effective}?
              </p>
            ) : (
              <>
                <p>
                  Current section {row.section}. Choose today before attendance starts or reserve a
                  seat for a future date.
                </p>
                <label>
                  Destination programme code (cross-department only)
                  <input name="programCode" maxLength={20} />
                </label>
                <small>
                  Initial placement or verified promotion before teaching begins. Registrar approval
                  is required today. Existing invoices stay unchanged.
                </small>
                <label>
                  Destination section
                  <input name="section" required maxLength={20} />
                </label>
                <label>
                  Effective date (IST)
                  <input
                    type="date"
                    name="effective"
                    defaultValue={today()}
                    min={today()}
                    required
                  />
                </label>
              </>
            )}
            <label>
              Reason
              <input name="reason" required minLength={8} maxLength={300} />
            </label>
            {preview && (
              <div>
                <strong>
                  {preview.from} → {preview.to} · {preview.used} of {preview.capacity} seats filled
                </strong>
                <p>
                  Courses ·{" "}
                  {preview.mapping
                    .map((m) =>
                      m.elective
                        ? m.code +
                          " (elective, " +
                          m.credits +
                          " credits, " +
                          m.available +
                          " seats available)"
                        : m.code,
                    )
                    .join(", ")}
                </p>
                {Object.entries(preview.impact).map(([key, value]) => (
                  <p key={key}>
                    {key} · {value}
                  </p>
                ))}
                {preview.blockers.map((b) => (
                  <p role="alert" key={b}>
                    {b}
                  </p>
                ))}
              </div>
            )}
            {error && <p role="alert">{error}</p>}
            <Button busy={busy} disabled={!!preview?.blockers.length}>
              {pending
                ? "Confirm cancellation"
                : preview
                  ? preview.exception
                    ? "Send to registrar"
                    : "Confirm transfer"
                  : "Preview impact"}
            </Button>
          </form>
        </Modal>
      )}
    </>
  );
}
