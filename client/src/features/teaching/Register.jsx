import Corrections from "./Corrections";
import { useEffect, useState, useRef } from "react";
import { Link, useLocation } from "react-router-dom";
import { Card, Button, Modal } from "../../components/ui";
import { api, message, saveRegister } from "../../api/http";
import { useAuth } from "../../hooks/useAuth";
import { useList, today } from "./data";
import { CoursePicker, Tools, Records, History, percent, statuses } from "./Controls";

export default function Register({ kind }) {
  const { state } = useLocation();
  const [id, pick] = useState(kind === "attendance" ? state?.course || "" : "");
  const [locked, lock] = useState(false);
  return (
    <>
      {state?.cover && kind === "attendance" ? (
        <p>
          Substitute register · {state.date} · Period {state.period}
        </p>
      ) : (
        <CoursePicker value={id} onChange={pick} disabled={locked} />
      )}
      {id && <Sheet key={id} course={id} kind={kind} lock={lock} />}
    </>
  );
}

function Sheet({ course, kind, lock }) {
  const { state } = useLocation();
  const session = state?.course === course ? state : null;
  const { can, announce } = useAuth();
  const pendingSave = useRef(null);
  useEffect(() => () => pendingSave.current?.abort(), []);
  const attendance = kind === "attendance";
  const list = useList("/" + kind, {
    course,
    sort: "rollNumber",
    ...(attendance ? { date: session?.date || today(), period: session?.period || 1 } : {}),
  });
  const { params, change, data, reload } = list;
  const [reason, setReason] = useState("");
  const [master, elevate] = useState(false);
  const [remaining, tick] = useState(null);
  const clock = data?.clock;
  useEffect(() => {
    setReason("");
    elevate(false);
    if (!clock?.lockedAt) {
      tick(null);
      return;
    }
    const end = performance.now() + Date.parse(clock.lockedAt) - Date.parse(clock.serverNow);
    const update = () => tick(Math.max(0, Math.ceil((end - performance.now()) / 1000)));
    update();
    const interval = setInterval(update, 1000);
    return () => clearInterval(interval);
  }, [clock]);
  const expired = clock?.locked || remaining === 0;
  const edit = (master || (can("update", kind) && !expired)) && !data?.exam;
  const [draft, setDraft] = useState({});
  const [history, open] = useState(false);
  const [busy, wait] = useState(false);
  const [problem, fail] = useState("");
  const [fill, setFill] = useState("");
  async function applyFill() {
    wait(true);
    fail("");
    try {
      const result = await api.post("/attendance/fill", {
        course,
        status: fill,
        date: params.date,
        period: Number(params.period),
      });
      announce(result.data.data.saved + " attendance records saved.");
      reload();
    } catch (err) {
      fail(message(err));
    } finally {
      setFill("");
      wait(false);
    }
  }
  const count = Object.keys(draft).length;
  const dirty = count > 0;
  const current = (r) => draft[r._id] || r;
  function update(rows, patch) {
    const next = { ...draft };
    for (const r of rows) next[r._id] = { ...current(r), ...patch };
    setDraft(next);
    lock(true);
    fail("");
  }
  function discard() {
    setDraft({});
    lock(false);
    fail("");
    reload();
  }
  const input = (row, field) => {
    const value = current(row)[field] ?? "";
    return edit ? (
      <input
        className="score"
        type="number"
        min={0}
        max={data.policy[field]}
        step={1}
        aria-label={field + " for " + row.name}
        value={value}
        onChange={(e) =>
          update([row], { [field]: e.target.value === "" ? null : Number(e.target.value) })
        }
      />
    ) : value === "" ? (
      "—"
    ) : (
      value
    );
  };
  const columns = {
    "Roll number": (r) => r.rollNumber,
    Student: (r) => (
      <>
        {r.name}
        <small className="block">{r.erpNumber}</small>
      </>
    ),
    ...(attendance
      ? {
          Status: (r) =>
            edit ? (
              <div className="status-picker">
                {statuses.map((v) => (
                  <button
                    type="button"
                    key={v}
                    aria-label={r.name + " " + v}
                    aria-pressed={current(r).status === v}
                    onClick={() => update([r], { status: v })}
                  >
                    {v}
                  </button>
                ))}
              </div>
            ) : (
              <>
                {r.status}
                {expired && can("request", kind) && (
                  <Corrections
                    row={r}
                    lecture={{ course, date: params.date, period: Number(params.period) }}
                  />
                )}
              </>
            ),
          "Saved attendance": (r) => percent(r, data.policy.attendanceMinimum),
        }
      : {
          ["Internal / " + data?.policy.internal]: (r) => input(r, "internal"),
          ["External / " + data?.policy.external]: (r) => input(r, "external"),
          Total: (r) => {
            const { internal, external } = current(r);
            return internal === null || external === null ? "—" : internal + external;
          },
          "Saved grade": (r) => r.letter,
        }),
  };
  async function submit(e) {
    e.preventDefault();
    if (!dirty || busy || !edit) return;
    const rows = Object.values(draft).map((r) => ({
      student: r._id,
      version: r.version,
      ...(attendance ? { status: r.status } : { internal: r.internal, external: r.external }),
    }));
    wait(true);
    try {
      const payload = {
        course,
        rows,
        ...(attendance ? { date: params.date, period: Number(params.period) } : {}),
      };
      pendingSave.current = new AbortController();
      await saveRegister(
        master ? "/attendance/override" : "/" + kind,
        master ? { ...payload, reason } : payload,
        pendingSave.current.signal,
      );
      discard();
      announce(count + " " + (count === 1 ? "record" : "records") + " saved.");
    } catch (err) {
      fail(message(err));
    } finally {
      wait(false);
    }
  }
  return (
    <>
      {data?.exam && (
        <p className="teaching-note">
          {data.exam.title} · {data.exam.phase}. This register is read-only.{" "}
          <Link to="/exams" className="student-link">
            Open Examinations →
          </Link>
        </p>
      )}
      <Tools
        list={list}
        disabled={dirty}
        filters={attendance ? [...statuses, "Unmarked", "Low"] : ["Passed", "F", "Pending"]}
        sorts={{
          rollNumber: "Roll number",
          name: "Name",
          ...(attendance ? { percent: "Attendance" } : { total: "Total" }),
        }}
        placeholder="Name, ERP or roll number"
      >
        {attendance && !session?.cover && (
          <>
            <input
              aria-label="Class date"
              type="date"
              max={today()}
              value={params.date}
              onChange={(e) => {
                if (e.target.value) change({ date: e.target.value });
              }}
            />
            <select
              aria-label="Period"
              value={params.period}
              onChange={(e) => change({ period: e.target.value })}
            >
              {Array.from({ length: 16 }, (_, i) => (
                <option key={i} value={i + 1}>
                  Period {i + 1}
                </option>
              ))}
            </select>
            <button onClick={() => open(true)}>History</button>
            {(can("review", kind) || can("request", kind)) && (
              <Corrections onDone={reload} disabled={dirty} />
            )}
          </>
        )}
      </Tools>
      <Card>
        {attendance && data && (
          <div className="teaching-note">
            {clock?.lockedAt ? (
              <p>
                {expired ? "Locked" : Math.ceil(remaining / 60) + " min left"} · Faculty deadline{" "}
                {new Date(clock.lockedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST
              </p>
            ) : (
              <p>First save starts a 24-hour editing window.</p>
            )}
            {(can("override", kind) || data.actingHead) && (
              <>
                <button disabled={dirty} onClick={() => elevate(!master)}>
                  {master ? "Leave master attendance" : "Master attendance · HOD override"}
                </button>
                {master && (
                  <label>
                    Reason for this change
                    <input
                      value={reason}
                      maxLength={400}
                      onChange={(e) => setReason(e.target.value)}
                    />
                  </label>
                )}
              </>
            )}
          </div>
        )}
        {attendance &&
          edit &&
          !master &&
          !dirty &&
          data?.roster > 0 &&
          !params.q &&
          !params.filter && (
            <div className="bulk-class">
              <strong>All pages · unmarked only</strong>
              {statuses.map((v) => (
                <button key={v} disabled={busy} onClick={() => setFill(v)}>
                  {v}
                </button>
              ))}
            </div>
          )}
        {fill && (
          <Modal
            title="Fill all unmarked rows?"
            onClose={() => {
              if (!busy) setFill("");
            }}
          >
            <p>
              Set every unmarked student in this course to {fill} for {params.date}, period{" "}
              {params.period}. Saved statuses stay unchanged.
            </p>
            <div className="academic-actions">
              <Button busy={busy} onClick={applyFill}>
                Save across all pages
              </Button>
              <button disabled={busy} onClick={() => setFill("")}>
                Cancel
              </button>
            </div>
          </Modal>
        )}
        <form onSubmit={submit}>
          <fieldset disabled={busy}>
            {attendance && edit && !!data?.items.length && (
              <div className="bulk">
                <span>Set this page to</span>
                {statuses.map((v) => (
                  <button type="button" key={v} onClick={() => update(data.items, { status: v })}>
                    {v}
                  </button>
                ))}
              </div>
            )}
            {!attendance && edit && (
              <p className="mb-5">
                Use whole marks. Leave an assessment blank to keep the result pending. Saved scores
                are visible to students.
              </p>
            )}
            <Records
              list={list}
              disabled={dirty}
              columns={columns}
              caption={attendance ? "Class register" : "Gradebook"}
            />
            {dirty && (
              <div className="save-bar">
                <span>{count} unsaved</span>
                <button type="button" onClick={discard}>
                  Discard
                </button>
                {edit && (
                  <Button busy={busy} disabled={master && reason.trim().length < 8}>
                    {master ? "Save HOD override" : attendance ? "Save attendance" : "Save marks"}
                  </Button>
                )}
              </div>
            )}
            {problem && <p role="alert">{problem}</p>}
          </fieldset>
        </form>
      </Card>
      {history && (
        <History
          course={course}
          onClose={() => open(false)}
          onPick={(r) => {
            change({ date: r.date, period: r.period, q: "", filter: undefined });
            open(false);
          }}
        />
      )}
    </>
  );
}
