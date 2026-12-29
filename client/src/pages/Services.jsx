import Pass from "../features/desk/Pass";
import { useState } from "react";
import { api, message } from "../api/http";
import { Button, Modal } from "../components/ui";
import { useAuth } from "../hooks/useAuth";
import { useList, today } from "../features/teaching/data";
import { Tools, Records } from "../features/teaching/Controls";
import { money } from "../features/operations/menu";

const date = (v) =>
  new Date(v).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });
const states = [
  "Open",
  "Answered",
  "Closed",
  "Approved",
  "Denied",
  "Outside",
  "Returned",
  "Cancelled",
];
function exportCounts(rows) {
  const csv = [
    "Request type,Status,Count,Oldest update (UTC)",
    ...rows.map((r) => [r._id.kind, r._id.status, r.count, r.oldest].join(",")),
  ].join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  link.download = "sidex-service-summary-" + today() + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
export default function Services() {
  const list = useList("/services", { size: 10, sort: "updatedAt", order: "desc" });
  const { announce, can } = useAuth();
  const [dialog, set] = useState(null),
    [kind, choose] = useState("Attendance"),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  const student = can("request", "services");
  const open = (row) => {
    fail("");
    set(row);
  };
  async function submit(e) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    if (!data.code) delete data.code;
    wait(true);
    fail("");
    try {
      if (dialog._id)
        await api.post("/services/" + dialog._id + "/respond", { ...data, version: dialog.__v });
      else await api.post("/services", data);
      set(null);
      list.reload();
      announce("Request saved");
    } catch (err) {
      fail(message(err));
    } finally {
      wait(false);
    }
  }
  return (
    <section className="grid gap-5 min-w-0">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl tracking-tight font-semibold">Student requests</h1>
          <p>
            {student
              ? "Track private questions, leave and payment reviews."
              : "Showing only the requests assigned to your role or active duties."}
          </p>
        </div>
        {!student && !!list.data?.total && (
          <button className="student-link" onClick={() => exportCounts(list.data.breakdown)}>
            Download filtered counts · CSV
          </button>
        )}
        {student && list.data && <Button onClick={() => open({})}>New request</Button>}
      </header>
      <div className="flex flex-wrap gap-3" aria-live="polite">
        {list.data?.counts.map((c) => (
          <button
            key={c._id}
            className="rounded-2xl border p-4 text-left"
            onClick={() => list.change({ filter: c._id })}
          >
            <strong className="block text-xl">{c.count}</strong>
            {c._id}
          </button>
        ))}
      </div>
      <Tools
        list={list}
        sorts={{ updatedAt: "Latest activity", createdAt: "Submitted", kind: "Request type" }}
        filters={[...states, ...(list.data?.kinds || [])]}
        placeholder="ERP number or reference"
      >
        <button type="button" onClick={list.reload}>
          Refresh
        </button>
      </Tools>
      <Records
        list={list}
        caption="Requests"
        columns={{
          Request: (r) => (
            <>
              <strong>{r.kind}</strong>
              <p>{r.reference}</p>
              {r.start && (
                <small>
                  {r.start} → {r.end}
                </small>
              )}
            </>
          ),
          ...(!student
            ? {
                Student: (r) => (
                  <>
                    {r.name}
                    <p>{r.erp}</p>
                  </>
                ),
              }
            : {}),
          Status: (r) => (
            <>
              {r.status}
              {r.status === "Outside" && r.end < today() && " · Overdue"}
            </>
          ),
          Updated: (r) => date(r.updatedAt),
          History: (r) => (
            <button className="student-link" onClick={() => open(r)}>
              {r.actions.length ? "Review" : "View history"}
            </button>
          ),
        }}
      />
      {dialog && (
        <Modal title={dialog.kind || "New request"} onClose={() => !busy && set(null)}>
          <form onSubmit={submit} className="campus-form">
            {dialog._id ? (
              <>
                <strong>
                  {dialog.name} · {dialog.erp}
                </strong>
                <p>
                  {dialog.reference} · {dialog.status}
                </p>
                {dialog.start && (
                  <p>
                    {dialog.start} to {dialog.end} · Verify physical ID before recording movement.
                  </p>
                )}
                {dialog.receiptInfo && (
                  <p>
                    {money(dialog.receiptInfo.amount)} · {dialog.receiptInfo.method} ·{" "}
                    {date(dialog.receiptInfo.date)} · Reversed {money(dialog.receiptInfo.reversed)}
                  </p>
                )}
                <ol className="grid gap-3 max-h-60 overflow-auto">
                  {dialog.events.map((e, i) => (
                    <li key={i}>
                      <strong>{e.action}</strong> · {date(e.at)}
                      <p className="whitespace-pre-wrap break-words">{e.note}</p>
                    </li>
                  ))}
                </ol>
                {student &&
                  dialog.kind === "Hostel leave" &&
                  ["Approved", "Outside"].includes(dialog.status) && (
                    <Pass path={"/services/" + dialog._id} />
                  )}
                {dialog.actions.some((a) => ["Exit", "Return"].includes(a)) && (
                  <label>
                    Scan or paste the student code{" "}
                    {dialog.actions.includes("Return")
                      ? "(optional on return after physical ID verification)"
                      : ""}
                    <input
                      name="code"
                      required={dialog.actions.includes("Exit")}
                      autoComplete="off"
                    />
                  </label>
                )}
                {dialog.actions.length > 0 && (
                  <label>
                    Action
                    <select required name="action" defaultValue="">
                      <option disabled value="">
                        Choose action
                      </option>
                      {dialog.actions.map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </label>
                )}
              </>
            ) : (
              <>
                <label>
                  Request type
                  <select name="kind" value={kind} onChange={(e) => choose(e.target.value)}>
                    {list.data?.kinds.map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
                {kind === "Grievance appeal" ? (
                  <label>
                    Resolved grievance · sent to independent appeals officers
                    <select name="grievance" required defaultValue="">
                      <option value="" disabled>
                        Choose a recent resolved case
                      </option>
                      {list.data?.resolved.map((g) => (
                        <option value={g._id} key={g._id}>
                          {g.subject}
                        </option>
                      ))}
                    </select>
                    <small>
                      Describe the outcome and requested change. Your appeal is separate from the
                      original grievance.
                    </small>
                  </label>
                ) : kind === "Hostel leave" ? (
                  <>
                    <label>
                      Departure
                      <input type="date" name="start" min={today()} required />
                    </label>
                    <label>
                      Return
                      <input type="date" name="end" min={today()} required />
                    </label>
                  </>
                ) : ["Past paper", "Syllabus", "Receipt review"].includes(kind) ? (
                  <label>
                    {kind === "Receipt review" ? "Payment reference" : "Course and session"}
                    <input
                      name="reference"
                      required
                      maxLength={kind === "Receipt review" ? 64 : 120}
                    />
                  </label>
                ) : (
                  <label>
                    Course · sent to the assigned instructor
                    <select required name="course" defaultValue="">
                      <option disabled value="">
                        Select course
                      </option>
                      {list.data?.courses.map((c) => (
                        <option value={c._id} key={c._id}>
                          {c.code} · {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </>
            )}
            {(!dialog._id || dialog.actions.length > 0) && (
              <>
                <label>
                  Message
                  <textarea required name="note" minLength={3} maxLength={800} />
                </label>
                <small>
                  Visible to the student and designated reviewers. Omit passwords and bank details.
                </small>
                <Button busy={busy}>{dialog._id ? "Save response" : "Submit request"}</Button>
              </>
            )}
            {error && <p role="alert">{error}</p>}
          </form>
        </Modal>
      )}
    </section>
  );
}
