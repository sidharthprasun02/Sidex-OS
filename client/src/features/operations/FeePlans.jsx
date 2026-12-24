import { useState } from "react";
import { api, message } from "../../api/http";
import { Button, Input, Modal } from "../../components/ui";
import { useAuth } from "../../hooks/useAuth";
import { useList } from "../teaching/data";
import { money } from "./menu";

const categories = [
  "Tuition",
  "Hostel",
  "Transport",
  "Examination",
  "Library fine",
  "Security deposit",
];
function paise(value) {
  if (!value) return 0;
  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(value)) return NaN;
  const [rupees, paisa = ""] = value.split(".");
  return Number(rupees) * 100 + Number(paisa.padEnd(2, "0"));
}
const currency = { type: "number", min: 0, max: 10000000, step: "0.01", placeholder: "0.00" };
export function LateFee({ row, done }) {
  const [busy, wait] = useState(false),
    [error, fail] = useState("");
  const { announce } = useAuth();
  async function apply() {
    wait(true);
    try {
      await api.post("/fees/" + row._id + "/late-fee", {});
      announce("Late fee applied");
      done();
    } catch (e) {
      fail(message(e));
      wait(false);
    }
  }
  return (
    <div className="finance">
      <p>
        {row.student.name} · {row.title}
      </p>
      <p>
        Add a one-time charge of {money(row.lateFee)} to this overdue invoice? The new balance will
        be {money(row.amount - row.paid - row.aid + row.lateFee)}.
      </p>
      {error && <p role="alert">{error}</p>}
      <Button busy={busy} onClick={apply}>
        Confirm late fee
      </Button>
    </div>
  );
}
export default function FeePlans({ reload }) {
  const [open, toggle] = useState(false);
  return (
    <>
      <Button onClick={() => toggle(true)}>Fee structures</Button>
      {open && <Panel close={() => toggle(false)} reload={reload} />}
    </>
  );
}
function Panel({ close, reload }) {
  const { announce } = useAuth();
  const [mode, set] = useState("list"),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [count, number] = useState(1);
  const [plan, select] = useState(null),
    [section, limit] = useState(""),
    [preview, show] = useState(null),
    [credits, edit] = useState({});
  const list = useList("/fees/plans", { order: "desc", size: 10 });
  function navigate(next) {
    fail("");
    set(next);
    show(null);
    edit({});
    limit("");
    number(1);
  }
  async function run(path, data, success) {
    if (busy) return;
    wait(true);
    fail("");
    try {
      success((await api.post("/fees/plans" + path, data)).data.data);
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
    }
  }
  function create(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const lines = categories
      .map((label) => ({ label, amount: paise(form.get(label)) }))
      .filter((l) => l.amount !== 0);
    const dates = form.getAll("date");
    if (!lines.length || lines.some((l) => !Number.isInteger(l.amount) || l.amount < count))
      return fail("Add a fee of at least one paisa per instalment.");
    if (dates.some((d, i) => i > 0 && d <= dates[i - 1]))
      return fail("Enter the due dates in strictly increasing order.");
    run(
      "",
      {
        title: form.get("title"),
        program: form.get("program"),
        batch: Number(form.get("batch")),
        semester: Number(form.get("semester")),
        lines,
        dates,
        lateFee: paise(form.get("lateFee")),
      },
      () => {
        announce("Fee structure saved");
        list.change({ page: 1, q: "", semester: undefined, order: "desc" });
        list.reload();
        navigate("list");
      },
    );
  }
  const selected = Object.entries(credits).map(([student, r]) => ({
    student,
    concession: paise(r.concession),
    scholarship: paise(r.scholarship),
    note: r.note || "",
  }));
  const per = preview?.parts.reduce((sum, p) => sum + p.amount, 0) || 0;
  const total = selected.reduce((n, r) => n + per - r.concession - r.scholarship, 0);
  const invalid = selected.some(
    (r) =>
      !Number.isSafeInteger(r.concession + r.scholarship) ||
      r.concession + r.scholarship > per ||
      ((r.concession || r.scholarship) && !r.note.trim()),
  );
  const scope = { plan: plan?._id, section };
  const invoices = selected.length * (preview?.parts.length || 0);
  function issue(event) {
    event.preventDefault();
    if (
      !selected.length ||
      invalid ||
      !window.confirm(
        "Issue " +
          invoices +
          " invoices for " +
          selected.length +
          " students with " +
          money(total) +
          " outstanding? Issued instalments cannot be deleted.",
      )
    )
      return;
    run("/issue", { ...scope, revision: preview.revision, students: selected }, (r) => {
      announce(r.saved + " invoices issued");
      reload();
      close();
    });
  }
  function update(student, patch) {
    edit((old) => ({ ...old, [student]: { ...old[student], ...patch } }));
  }
  return (
    <Modal title="Fee structures" onClose={() => !busy && close()}>
      <div className="finance">
        {mode !== "list" && (
          <button className="op-link" disabled={busy} onClick={() => navigate("list")}>
            ← All fee structures
          </button>
        )}
        {mode === "list" && (
          <>
            <Button onClick={() => navigate("new")}>New structure</Button>
            <Input
              label="Search title or program code"
              type="search"
              maxLength={84}
              value={list.params.q}
              onChange={(e) => list.change({ q: e.target.value })}
            />
            <div className="grid grid-cols-2 gap-2">
              <label className="field">
                Semester
                <select
                  value={list.params.semester || ""}
                  onChange={(e) => list.change({ semester: e.target.value || undefined })}
                >
                  <option value="">All semesters</option>
                  {Array.from({ length: 16 }, (_, i) => (
                    <option key={i}>{i + 1}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                Order
                <select
                  value={list.params.order}
                  onChange={(e) => list.change({ order: e.target.value })}
                >
                  <option value="desc">Newest first</option>
                  <option value="asc">Oldest first</option>
                </select>
              </label>
            </div>
            {list.error ? (
              <button onClick={list.reload}>{list.error} · Retry</button>
            ) : !list.data ? (
              <p role="status">Loading structures…</p>
            ) : !list.data.total ? (
              <p>No matching structures.</p>
            ) : (
              <>
                {list.data.items.map((p) => (
                  <article key={p._id}>
                    <strong>{p.title}</strong>
                    <p>
                      {p.program?.code} · Batch {p.batch} · Semester {p.semester}
                    </p>
                    <p>
                      {money(p.lines.reduce((n, l) => n + l.amount, 0))} per student ·{" "}
                      {p.dates.length} instalment(s)
                    </p>
                    <button
                      className="op-link"
                      onClick={() => {
                        select(p);
                        navigate("preview");
                      }}
                    >
                      Review and issue
                    </button>
                  </article>
                ))}
                <div className="flex justify-between">
                  {[-1, 1].map((n) => (
                    <button
                      key={n}
                      disabled={
                        n < 0 ? list.data.page === 1 : list.data.page * 10 >= list.data.total
                      }
                      onClick={() => list.change({ page: list.data.page + n })}
                    >
                      {n < 0 ? "Previous" : "Next"}
                    </button>
                  ))}
                </div>
              </>
            )}
          </>
        )}
        {mode === "new" && (
          <form onSubmit={create}>
            <fieldset disabled={busy}>
              <Input label="Structure title" name="title" required minLength={2} maxLength={84} />
              <Input label="Program code" name="program" required maxLength={20} />
              <div className="grid grid-cols-2 gap-3">
                <Input
                  label="Batch year"
                  name="batch"
                  type="number"
                  required
                  min={1900}
                  max={2200}
                />
                <Input label="Semester" name="semester" type="number" required min={1} max={16} />
              </div>
              <p>Enter full amounts per student in INR. Leave unused fees blank.</p>
              <div className="grid grid-cols-2 gap-3">
                {categories.map((label) => (
                  <Input key={label} name={label} label={label} {...currency} />
                ))}
              </div>
              <Input
                label="Optional late fee per overdue instalment (₹)"
                name="lateFee"
                {...currency}
              />
              <label className="field">
                Equal instalments
                <select value={count} onChange={(e) => number(Number(e.target.value))}>
                  {Array.from({ length: 12 }, (_, i) => (
                    <option key={i}>{i + 1}</option>
                  ))}
                </select>
              </label>
              {Array.from({ length: count }, (_, i) => (
                <Input key={i} label={"Due date " + (i + 1)} name="date" required type="date" />
              ))}
              <small>Remainder paise go to earlier dates. Saving creates a structure only.</small>
              <Button busy={busy}>Save structure</Button>
            </fieldset>
          </form>
        )}
        {mode === "preview" && (
          <>
            <strong>
              {plan.title} · {plan.program?.code} · {plan.batch} · S{plan.semester}
            </strong>
            {plan.lines.map((l) => (
              <div key={l.label} className="flex justify-between">
                <span>{l.label}</span>
                <b>{money(l.amount)}</b>
              </div>
            ))}
            <p>Manual late fee per overdue instalment · {money(plan.lateFee)}</p>
            <Input
              label="Section (optional)"
              value={section}
              disabled={busy}
              maxLength={20}
              onChange={(e) => {
                limit(e.target.value);
                show(null);
                edit({});
              }}
            />
            <Button
              busy={busy}
              onClick={() =>
                run("/preview", scope, (data) => {
                  show(data);
                  edit({});
                })
              }
            >
              Preview roster
            </Button>
            {preview && (
              <form onSubmit={issue}>
                <fieldset disabled={busy}>
                  {preview.parts.map((p) => (
                    <div className="flex justify-between" key={p.due}>
                      <span>Due {p.due}</span>
                      <strong>{money(p.amount)}</strong>
                    </div>
                  ))}
                  <small>
                    Concessions reduce billing. Scholarship credits reduce the balance. Both apply
                    to the earliest instalments first. Select only eligible students.
                  </small>
                  {!preview.students.length ? (
                    <p>No active students found.</p>
                  ) : (
                    <div className="flex justify-between">
                      <button
                        type="button"
                        className="op-link"
                        onClick={() =>
                          edit(
                            Object.fromEntries(
                              preview.students
                                .filter((r) => !r.issued)
                                .map((r) => [r.student, credits[r.student] || {}]),
                            ),
                          )
                        }
                      >
                        Select all unbilled
                      </button>
                      <button type="button" onClick={() => edit({})}>
                        Clear selection
                      </button>
                    </div>
                  )}
                  <div className="max-h-80 overflow-auto">
                    {preview.students.map(({ student, name, section, roll, issued }) => (
                      <article key={student}>
                        <label>
                          <input
                            type="checkbox"
                            style={{ width: "auto" }}
                            disabled={issued}
                            checked={!!credits[student]}
                            onChange={(e) => {
                              if (e.target.checked) update(student, {});
                              else {
                                const next = { ...credits };
                                delete next[student];
                                edit(next);
                              }
                            }}
                          />{" "}
                          {roll} · {name} · {section} {issued && "· Already billed"}
                        </label>
                        {credits[student] && (
                          <details>
                            <summary className="cursor-pointer">Concession or scholarship</summary>
                            {["concession", "scholarship", "note"].map((k) => (
                              <Input
                                key={k}
                                label={
                                  k === "note"
                                    ? "Credit reason"
                                    : k === "concession"
                                      ? "Concession (₹)"
                                      : "Scholarship (₹)"
                                }
                                {...(k === "note" ? { maxLength: 120 } : currency)}
                                value={credits[student][k] || ""}
                                onChange={(e) => update(student, { [k]: e.target.value })}
                              />
                            ))}
                          </details>
                        )}
                      </article>
                    ))}
                  </div>
                  {invalid ? (
                    <p role="alert">
                      Check credit amounts and provide a reason. Credits cannot exceed the fee.
                    </p>
                  ) : (
                    <strong>
                      {selected.length} students · {money(total)} outstanding
                    </strong>
                  )}
                  <Button disabled={invalid || !invoices} busy={busy}>
                    Issue {invoices} invoices
                  </Button>
                </fieldset>
              </form>
            )}
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    </Modal>
  );
}
