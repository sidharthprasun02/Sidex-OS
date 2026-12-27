import { useState } from "react";
import { api, message } from "../../api/http";
import { Button, Modal } from "../../components/ui";
import { today } from "../teaching/data";

export default function Transfer({ row, done }) {
  const [open, toggle] = useState(false),
    [preview, set] = useState(),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    const form = Object.fromEntries(new FormData(e.currentTarget));
    wait(true);
    fail("");
    try {
      const { data } = await api.post("/university/transfer", {
        enrollment: row._id,
        ...form,
        confirm: preview?.digest,
      });
      if (preview) {
        toggle(false);
        done();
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
      <button
        onClick={() => {
          toggle(true);
          fail("");
          set(null);
        }}
      >
        Transfer section
      </button>
      {open && (
        <Modal
          title={"Transfer · " + row.rollNumber}
          onClose={() => {
            if (!busy) toggle(false);
          }}
        >
          <form className="record-form" onSubmit={submit} onChange={() => set(null)}>
            <p>
              Current section {row.section}. Transfers take effect today before attendance starts.
            </p>
            <label>
              Destination section
              <input name="section" required maxLength={20} />
            </label>
            <label>
              Effective date (IST)
              <input type="date" name="effective" value={today()} readOnly />
            </label>
            <label>
              Reason
              <input name="reason" required minLength={8} maxLength={300} />
            </label>
            {preview && (
              <div>
                <strong>
                  {preview.from} → {preview.to} · {preview.used} of {preview.capacity} seats filled
                </strong>
                <p>Courses · {preview.mapping.map((m) => m.code).join(", ")}</p>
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
              {preview ? "Confirm transfer" : "Preview impact"}
            </Button>
          </form>
        </Modal>
      )}
    </>
  );
}
