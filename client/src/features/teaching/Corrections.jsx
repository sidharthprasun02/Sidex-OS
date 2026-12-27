import { createPortal } from "react-dom";
import { useState } from "react";
import { Button, Modal } from "../../components/ui";
import { api, message } from "../../api/http";
import { useAuth } from "../../hooks/useAuth";
import { statuses } from "./Controls";

export default function Corrections({ row, lecture, onDone, disabled }) {
  const { can, announce } = useAuth();
  const [opened, open] = useState(false),
    [items, set] = useState([]),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  async function load() {
    open(true);
    fail("");
    if (row) return;
    wait(true);
    try {
      set((await api.get("/attendance/corrections")).data.data);
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
    }
  }
  async function submit(e, request) {
    e.preventDefault();
    e.stopPropagation();
    if (busy) return;
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    wait(true);
    fail("");
    try {
      if (row)
        await api.post("/attendance/corrections", {
          ...lecture,
          student: row._id,
          version: row.version,
          ...fields,
        });
      else
        await api.post("/attendance/decision", {
          request,
          approve: fields.result === "Approve",
          decision: fields.decision,
        });
      announce(row ? "Correction requested." : "Decision recorded.");
      open(false);
      onDone?.();
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <button type="button" className="student-link" disabled={disabled} onClick={load}>
        {row ? "Request correction" : "Attendance corrections"}
      </button>
      {opened &&
        createPortal(
          <Modal
            title={row ? row.name + " · " + row.status : "Attendance corrections"}
            onClose={() => {
              if (!busy) open(false);
            }}
          >
            {error && <p role="alert">{error}</p>}
            {row ? (
              <form className="record-form" onSubmit={(e) => submit(e)}>
                <label>
                  Correct status
                  <select name="proposed">
                    {statuses
                      .filter((s) => s !== row.status)
                      .map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                  </select>
                </label>
                <label>
                  Reason or reference
                  <input name="reason" required minLength={8} maxLength={400} />
                </label>
                <Button busy={busy}>Send for HOD review</Button>
              </form>
            ) : (
              <>
                {busy && <p>Working…</p>}
                {!items.length && !busy && !error && <p>No corrections.</p>}
                {items.map((r) => (
                  <section key={r._id} className="my-4">
                    <strong>
                      {r.course?.code} · {r.course?.section} · {r.date} · Period {r.period}
                    </strong>
                    <p>
                      {r.student?.name} {r.before} → {r.proposed} · {r.status}
                    </p>
                    {r.author && (
                      <p>
                        {r.author.name} · {r.reason}
                      </p>
                    )}
                    {r.decision && <p>Decision · {r.decision}</p>}
                    {r.status === "Pending" && can("review", "attendance") && (
                      <form className="record-form" onSubmit={(e) => submit(e, r._id)}>
                        <label>
                          Decision
                          <select name="result" required defaultValue="">
                            <option value="">Choose</option>
                            <option>Approve</option>
                            <option>Reject</option>
                          </select>
                        </label>
                        <label>
                          Reason
                          <input name="decision" required minLength={8} maxLength={400} />
                        </label>
                        <Button busy={busy}>Record decision</Button>
                      </form>
                    )}
                  </section>
                ))}
              </>
            )}
          </Modal>,
          document.body,
        )}
    </>
  );
}
