import { useState, useEffect } from "react";
import Appointments from "./Appointments";
import { Link } from "react-router-dom";
import { Card, Button, Badge } from "../../components/ui";
import { useAuth } from "../../hooks/useAuth";
import { api, message } from "../../api/http";
import { Tools, Records } from "../teaching/Controls";
import { useList, today, days } from "../teaching/data";
import { download } from "../exams/files";
import { csvFile } from "../desk/report";
import "../desk/desk.css";
import "./support.css";

export default function Support() {
  const { can, user } = useAuth();
  const [reviewer, allowReview] = useState(false);
  useEffect(() => {
    if (user.role !== "admin") return;
    const c = new AbortController();
    api
      .get("/support/releases?size=1", { signal: c.signal })
      .then(() => allowReview(true))
      .catch(() => allowReview(false));
    return () => c.abort();
  }, [user.role]);
  const allow = (a) => can(a, "support");
  const tabs = {
    ...(allow("summary") ? { summary: "Overview" } : {}),
    ...(allow("report") ? { attendance: "Attendance" } : {}),
    ...(allow("submit") || allow("resolve") ? { cases: "Grievances" } : {}),
    feedback: "Faculty feedback",
    ...(["student", "faculty"].includes(user.role) ? { appointments: "Appointments" } : {}),
    ...(reviewer ? { placements: "Programme transfers" } : {}),
    ...(allow("plan") || reviewer
      ? { releases: reviewer ? "Registrar review" : "Release history" }
      : {}),
    ...(allow("plan") ? { plan: "Timetable builder" } : {}),
  };
  const [tab, select] = useState(Object.keys(tabs)[0]);
  return (
    <div className="academic-desk support">
      <h1>Student support</h1>
      <nav className="desk-tabs" aria-label="Support sections">
        {Object.entries(tabs).map(([k, v]) => (
          <button key={k} aria-pressed={tab === k} onClick={() => select(k)}>
            {v}
          </button>
        ))}
      </nav>
      {tab === "appointments" ? (
        <Appointments />
      ) : tab === "summary" ? (
        <Overview select={select} />
      ) : tab === "plan" ? (
        <Planner />
      ) : tab === "placements" ? (
        <Placements />
      ) : tab === "releases" ? (
        <Releases reviewer={reviewer} />
      ) : (
        <Collection key={tab} view={tab} title={tabs[tab]} student={allow("submit")} />
      )}
    </div>
  );
}
function Overview({ select }) {
  const [data, set] = useState(null),
    [error, fail] = useState(""),
    [retry, again] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    api
      .get("/support/summary", { signal: c.signal })
      .then((r) => set(r.data.data))
      .catch((e) => {
        if (!c.signal.aborted) fail(message(e));
      });
    return () => c.abort();
  }, [retry]);
  if (error)
    return (
      <p role="alert">
        {error}{" "}
        <button
          onClick={() => {
            fail("");
            again(retry + 1);
          }}
        >
          Retry
        </button>
      </p>
    );
  if (!data) return <p role="status">Preparing overview…</p>;
  const s = data.cases;
  return (
    <>
      <div className="support-metrics">
        {[
          ["Attendance", data.attendance == null ? "—" : data.attendance + "%", "attendance"],
          ["Students below " + data.minimum + "%", data.students, "attendance"],
          ["Courses with ratings", data.evaluated, "feedback"],
          ...(s ? [["Active grievances", (s.Open || 0) + (s.Reviewing || 0), "cases"]] : []),
        ].map(([label, n, key]) => (
          <button key={label} onClick={() => select(key)}>
            {label}
            <strong>{n}</strong>
          </button>
        ))}
      </div>
      <Card>
        <h2>Across {data.courses} courses</h2>
        <p>
          Attendance combines recorded classes for current enrollments. Excused sessions are
          excluded.
        </p>
        {[
          ["Student-course records below target", data.low, data.records],
          ["Courses with publishable feedback", data.evaluated, data.evaluated + data.waiting],
          ...(s
            ? [
                [
                  "Grievances resolved",
                  s.Resolved || 0,
                  Object.values(s).reduce((a, b) => a + b, 0),
                ],
              ]
            : []),
        ].map(([label, n, total]) => (
          <label className="support-bar" key={label}>
            {label} · {n} of {total}
            <progress value={n} max={total || 1} />
          </label>
        ))}
      </Card>
    </>
  );
}
function useAction() {
  const { announce } = useAuth();
  const [busy, set] = useState(false),
    [error, fail] = useState("");
  async function run(work, success) {
    if (busy) return;
    set(true);
    fail("");
    try {
      if ((await work()) !== false) announce(success);
    } catch (e) {
      fail(message(e));
    } finally {
      set(false);
    }
  }
  return { busy, run, alert: error && <p role="alert">{error}</p> };
}
const initialPlan = {
  rooms: [{ name: "", capacity: 40, closed: [] }],
  periods: 2,
  dailyLimit: 6,
  days: [1, 2, 3, 4, 5],
  windows: [9, 10, 11, 13, 14, 15].map((h) => ({
    start: String(h).padStart(2, "0") + ":00",
    end: String(h + 1).padStart(2, "0") + ":00",
  })),
};
function Weekdays({ label, value, onChange }) {
  return (
    <div className="planner-days" role="group" aria-label={label}>
      <strong>{label}</strong>
      {days.map((day, i) => (
        <button
          type="button"
          key={day}
          aria-pressed={value.includes(i + 1)}
          onClick={() =>
            onChange(
              value.includes(i + 1) ? value.filter((v) => v !== i + 1) : [...value, i + 1].sort(),
            )
          }
        >
          {day.slice(0, 3)}
        </button>
      ))}
    </div>
  );
}
function Planner() {
  const { announce } = useAuth();
  const [effective, setEffective] = useState("");
  const [options, setOptions] = useState(initialPlan);
  const [version, remember] = useState(null);
  function loadTemplate() {
    run(async () => {
      const { data } = await api.get("/support/plan/template");
      if (!data.data) {
        announce("No saved template yet.");
        return false;
      }
      setOptions(data.data.settings);
      remember(data.data.version);
      show(null);
      go(0);
    }, "Template checked");
  }
  function saveTemplate() {
    run(async () => {
      const { data } = await api.post("/support/plan/template", { ...options, version });
      remember(data.data.version);
    }, "Template saved");
  }
  function change(patch) {
    show(null);
    setOptions({ ...options, ...patch });
  }
  function update(key, i, patch) {
    change({ [key]: options[key].map((r, index) => (index === i ? { ...r, ...patch } : r)) });
  }
  function remove(key, i) {
    change({ [key]: options[key].filter((_, index) => index !== i) });
  }
  const { busy, run, alert } = useAction();
  const [draft, show] = useState(null);
  const [page, go] = useState(0);
  function preview(e) {
    e.preventDefault();
    const payload = effective ? { ...options, effective } : options;
    show(null);
    go(0);
    run(async () => {
      const r = await api.post("/support/plan", payload);
      show({ ...r.data.data, payload });
    }, "Preview ready");
  }
  function publish(saveDraft = false) {
    run(
      async () => {
        await api.post("/support/plan", {
          ...draft.payload,
          draft: saveDraft,
          confirm: draft.digest,
        });
        show(null);
      },
      saveDraft
        ? "Draft saved in Release history"
        : draft.payload.effective > today()
          ? "Publication scheduled"
          : "Timetable updated",
    );
  }
  return (
    <Card>
      <h2>Build a weekly timetable</h2>
      <p>
        Keep existing classes and fill open periods. Seat counts include scheduled transfers. Weekly
        teaching limits come from the workload desk.
      </p>
      <form onSubmit={preview} className="planner">
        <fieldset disabled={busy}>
          <div className="planner-days">
            <button type="button" onClick={loadTemplate}>
              Load my template
            </button>
            <button type="button" onClick={saveTemplate}>
              {version === null ? "Save template" : "Update template"}
            </button>
          </div>
          <label>
            Target periods per course
            <input
              required
              type="number"
              min="1"
              max="5"
              value={options.periods || ""}
              onChange={(e) => change({ periods: Number(e.target.value) })}
            />
          </label>
          <label>
            Daily periods per teacher
            <input
              required
              type="number"
              min="1"
              max="12"
              value={options.dailyLimit || ""}
              onChange={(e) => change({ dailyLimit: Number(e.target.value) })}
            />
          </label>
          <Weekdays
            label="Teaching days"
            value={options.days}
            onChange={(days) => change({ days })}
          />
          <section className="planner-block">
            <h3>Rooms</h3>
            {options.rooms.map((room, i) => (
              <div className="planner-room" key={i}>
                <label>
                  Room {i + 1}
                  <input
                    required
                    maxLength={48}
                    placeholder="A101"
                    value={room.name}
                    onChange={(e) => update("rooms", i, { name: e.target.value })}
                  />
                </label>
                <label>
                  Seats
                  <input
                    required
                    type="number"
                    min="1"
                    max="5000"
                    value={room.capacity || ""}
                    onChange={(e) => update("rooms", i, { capacity: Number(e.target.value) })}
                  />
                </label>
                {options.rooms.length > 1 && (
                  <button type="button" onClick={() => remove("rooms", i)}>
                    Remove room {i + 1}
                  </button>
                )}
                <Weekdays
                  label={"Room " + (i + 1) + " closed on"}
                  value={room.closed}
                  onChange={(closed) => update("rooms", i, { closed })}
                />
              </div>
            ))}
            <button
              type="button"
              disabled={options.rooms.length >= 12}
              onClick={() =>
                change({ rooms: [...options.rooms, { name: "", capacity: 40, closed: [] }] })
              }
            >
              Add room
            </button>
          </section>
          <section className="planner-block">
            <h3>Periods · IST</h3>
            <p>Leave gaps for breaks. Enter periods in time order.</p>
            {options.windows.map((w, i) => (
              <div key={i} className="planner-window">
                {["start", "end"].map((k) => (
                  <label key={k}>
                    Period {i + 1} {k}
                    <input
                      required
                      type="time"
                      value={w[k]}
                      onChange={(e) => update("windows", i, { [k]: e.target.value })}
                    />
                  </label>
                ))}
                {options.windows.length > 1 && (
                  <button type="button" onClick={() => remove("windows", i)}>
                    Remove period {i + 1}
                  </button>
                )}
              </div>
            ))}
            <button
              type="button"
              disabled={options.windows.length >= 12}
              onClick={() => change({ windows: [...options.windows, { start: "", end: "" }] })}
            >
              Add period
            </button>
          </section>
          <label>
            Publish on (IST, blank for now)
            <input
              type="date"
              min={today()}
              value={effective}
              onChange={(e) => {
                setEffective(e.target.value);
                show(null);
              }}
            />
          </label>
          {effective > today() && (
            <p>
              Rechecked on the first portal visit on or after this date. A changed preview will
              block publication.
            </p>
          )}
          {!options.days.length && <p role="alert">Choose at least one teaching day.</p>}
          <Button disabled={!options.days.length} busy={busy}>
            Preview
          </Button>
        </fieldset>
      </form>
      {alert}
      {draft && (
        <>
          <h3>{draft.items.length} proposed periods</h3>
          {draft.unplaced.length > 0 && (
            <p role="alert">
              {draft.unplaced.length} periods could not be placed. Add rooms or reduce the target.{" "}
              {draft.unplaced.slice(0, 5).join(", ")}
            </p>
          )}
          {draft.items.slice(page * 10, page * 10 + 10).map((r) => (
            <p key={r.course + r.day}>
              <strong>{r.label}</strong> · {days[r.day - 1]} {r.start}–{r.end} · {r.room} · {r.size}{" "}
              seats needed
            </p>
          ))}
          {draft.items.length > 10 && (
            <div className="directory-pages">
              <button disabled={!page} onClick={() => go(page - 1)}>
                Previous
              </button>{" "}
              {page + 1} / {Math.ceil(draft.items.length / 10)}{" "}
              <button disabled={(page + 1) * 10 >= draft.items.length} onClick={() => go(page + 1)}>
                Next
              </button>
            </div>
          )}
          {draft.items.length > 0 && !draft.unplaced.length && (
            <div className="flex flex-wrap gap-3">
              <Button disabled={busy} onClick={() => publish(true)}>
                Save draft
              </Button>
              {draft.reviewRequired ? (
                <p>Submit your saved draft in Release history for registrar approval.</p>
              ) : (
                <Button disabled={busy} onClick={() => publish()}>
                  {effective > today() ? "Schedule" : "Publish"} all {draft.items.length} periods
                </Button>
              )}
            </div>
          )}
          {!draft.items.length && !draft.unplaced.length && <p>No periods to add.</p>}
        </>
      )}
      <p>
        <Link to="/timetable">View timetable</Link>
      </p>
    </Card>
  );
}
function Collection({ view, title, student }) {
  const attendance = view === "attendance",
    cases = view === "cases";
  const { busy, run, alert } = useAction();
  const list = useList("/support", {
    view,
    size: 10,
    sort: cases ? "createdAt" : attendance ? "percent" : "code",
    order: cases ? "desc" : "asc",
  });
  function send(e, row) {
    e.preventDefault();
    const form = e.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    run(async () => {
      if (!cases)
        await api.post("/support/feedback", {
          course: row._id,
          faculty: row.faculty,
          clarity: Number(fields.clarity),
          support: Number(fields.support),
        });
      else if (row)
        await api.patch("/support/cases/" + row._id + "/review", {
          ...fields,
          version: row.__v,
          stage: row.stage === "Open" ? "Reviewing" : "Resolved",
        });
      else await api.post("/support/cases", fields);
      form.reset();
      list.reload();
    }, "Saved");
  }
  function exportCSV() {
    run(async () => {
      const { data } = await api.get("/support", { params: { ...list.params, report: "all" } });
      const rows = data.data.items.map((r) => [
        r.name,
        r.roll,
        r.code,
        r.section,
        r.present,
        r.held,
        r.percent,
        r.needed ?? "Unreachable",
      ]);
      download(
        csvFile([
          [
            "Student",
            "Roll",
            "Course",
            "Section",
            "Present",
            "Held",
            "Attendance %",
            "Consecutive classes needed",
          ],
          ...rows,
        ]),
        "attendance-support-" + today() + ".csv",
      );
    }, "Attendance report downloaded");
  }
  const columns = attendance
    ? {
        Student: (r) => (
          <>
            {r.name}
            <p>{r.roll}</p>
          </>
        ),
        Course: (r) => r.code + " · " + r.section,
        Attendance: (r) => (
          <>
            {r.percent}% · {r.present}/{r.held}
          </>
        ),
        "Classes needed": (r) => r.needed ?? "Unreachable",
        "Follow-up": (r) => (
          <details>
            <summary>
              {r.stage}{" "}
              {r.due && (
                <span>
                  {r.due < today() ? "Overdue · " : ""}
                  {r.due}
                </span>
              )}
            </summary>
            <p>
              {r.action} · Baseline {r.baseline}% · Change{" "}
              {Number((r.percent - r.baseline).toFixed(1))} pp
            </p>
            <form
              className="grid gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const fields = Object.fromEntries(new FormData(e.currentTarget));
                if (!fields.due) delete fields.due;
                run(async () => {
                  await api.post("/support/follow-up", {
                    ...fields,
                    student: r.student,
                    course: r.course,
                    revision: r.revision,
                  });
                  list.reload();
                }, "Follow-up recorded");
              }}
            >
              <label>
                Action
                <select name="action">
                  {["Reminder", "Meeting", "Recovery plan", "Review"].map((a) => (
                    <option key={a}>{a}</option>
                  ))}
                </select>
              </label>
              <label>
                Status
                <select name="stage">
                  <option>Contacted</option>
                  <option>Monitoring</option>
                  {!!r.revision && r.stage !== "Closed" && <option>Closed</option>}
                </select>
              </label>
              <label>
                Next review (unless closed)
                <input type="date" name="due" min={today()} />
              </label>
              <Button busy={busy}>Record follow-up</Button>
            </form>
          </details>
        ),
      }
    : cases
      ? {
          Request: (r) => (
            <>
              <strong>{r.subject}</strong>
              <p>
                {r.name} · {r.category} · {r.createdAt.slice(0, 10)}
              </p>
              <p>{r.detail}</p>
            </>
          ),
          Response: (r) => (
            <>
              <Badge>{r.stage}</Badge>
              <p>{r.reply}</p>
              {!student && r.stage !== "Resolved" && (
                <form onSubmit={(e) => send(e, r)}>
                  <label>
                    Student-facing reply
                    <textarea name="reply" required minLength={5} maxLength={600} />
                  </label>
                  <Button disabled={busy}>{r.stage === "Open" ? "Start review" : "Resolve"}</Button>
                </form>
              )}
            </>
          ),
        }
      : {
          Course: (r) => (
            <>
              <strong>
                {r.code} · {r.section}
              </strong>
              <p>
                {r.subject} · {r.name}
              </p>
            </>
          ),
          Evaluation: (r) =>
            student && r.stage === "Pending" ? (
              <form onSubmit={(e) => send(e, r)}>
                {["clarity", "support"].map((k) => (
                  <label key={k}>
                    {k === "clarity" ? "Clarity" : "Support"}
                    <select name={k} required defaultValue="">
                      <option value="">Rate</option>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <option key={n}>{n}</option>
                      ))}
                    </select>
                  </label>
                ))}
                <Button disabled={busy}>Submit</Button>
              </form>
            ) : r.stage === "Available" ? (
              <>
                Clarity {r.clarity}/5 · Support {r.support}/5<p>{r.count} responses</p>
              </>
            ) : (
              <Badge>{r.stage}</Badge>
            ),
        };
  const stats = list.data?.stats;
  return (
    <Card>
      <h2>{title}</h2>
      {attendance ? (
        <>
          <p>
            {stats ? "Students below " + stats.minimum + "% attendance." : "Attendance shortfalls."}{" "}
            Recovery counts assume attendance at every upcoming class.
          </p>
          <Button busy={busy} disabled={!list.data?.total} onClick={exportCSV}>
            Export matching CSV
          </Button>
        </>
      ) : cases ? (
        student ? (
          <>
            <p>
              Only you and office administrators can access your case. Leave out passwords and
              confidential documents.
            </p>
            <form onSubmit={(e) => send(e)}>
              <label>
                Category
                <select name="category">
                  {["Academic", "Facilities", "Fees", "Other"].map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </label>
              <label>
                Subject
                <input required minLength={4} maxLength={100} name="subject" />
              </label>
              <label>
                Details
                <textarea required name="detail" minLength={10} maxLength={1200} />
              </label>
              <Button busy={busy}>Submit grievance</Button>
            </form>
          </>
        ) : (
          <p>Start a review before resolving a case. The latest reply is visible to the student.</p>
        )
      ) : (
        <p>
          {student
            ? "Rate once per instructor and course, from 1 (poor) to 5 (excellent). Responses are linked to your account to prevent duplicate submissions. "
            : ""}
          Averages appear after three responses. Individual ratings are hidden from instructors.
        </p>
      )}
      {alert}
      <Tools
        list={list}
        disabled={busy}
        filters={
          attendance
            ? [
                "Below 50%",
                "50% and above",
                "Unassigned",
                "Contacted",
                "Monitoring",
                "Overdue",
                "Closed",
              ]
            : cases
              ? ["Open", "Reviewing", "Resolved"]
              : student
                ? ["Pending", "Submitted"]
                : ["Waiting", "Available"]
        }
        sorts={{
          name: attendance || cases ? "Student" : "Instructor",
          ...(attendance
            ? { percent: "Attendance", needed: "Classes needed", code: "Course" }
            : cases
              ? { createdAt: "Date", stage: "Status" }
              : { code: "Course", stage: "Status" }),
        }}
      />
      {list.data && <p>{list.data.total} matching records</p>}
      <Records list={list} disabled={busy} columns={columns} caption={title} />
    </Card>
  );
}

function Releases({ reviewer }) {
  const list = useList("/support/releases", { size: 10, sort: "createdAt", order: "desc" });
  const { run, busy, alert } = useAction();
  const [confirmed, confirm] = useState("");
  function send(event, row) {
    event.preventDefault();
    const action = reviewer
      ? event.nativeEvent.submitter.value
      : row.status === "Draft"
        ? event.nativeEvent.submitter.value
        : row.status === "Scheduled"
          ? "cancel"
          : "request";
    const reason = new FormData(event.currentTarget).get("reason");
    run(
      async () => {
        await api.post("/support/releases", { release: row._id, action, reason });
        list.reload();
      },
      action === "request" ? "Sent to registrar" : "Decision recorded",
    );
  }
  return (
    <Card>
      <h2>{reviewer ? "Pending timetable decisions" : "Timetable releases"}</h2>
      <p>
        Each release lists the weekly periods added together. Reversal removes only those periods
        after independent registrar approval. Changed periods and lecture records block removal.
      </p>
      <Tools
        list={list}
        disabled={busy}
        sorts={{ createdAt: "Published" }}
        filters={
          reviewer
            ? []
            : [
                "Draft",
                "Active",
                "Pending",
                "Rejected",
                "Reversed",
                "Recorded",
                "Scheduled",
                "Blocked",
                "Cancelled",
              ]
        }
        placeholder="Course or section"
      />
      {alert}
      <Records
        list={list}
        caption="Timetable release history"
        disabled={busy}
        empty="No matching timetable releases."
        columns={{
          Release: (r) => (
            <>
              <strong>
                {r.kind} · {r._id.slice(-6)}
              </strong>
              <p>
                {r.author?.name} ·{" "}
                {new Date(r.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST
              </p>
              {r.original && <p>Linked release {r.original.slice(-6)}</p>}
              <Badge>{r.status}</Badge>
              {r.effective && <p>Effective {r.effective}</p>}
            </>
          ),
          Periods: (r) => (
            <details>
              <summary>{r.entries.length} periods</summary>
              {r.entries.map((e, i) => (
                <p key={i}>
                  {r.kind === "Edited" ? (i ? "After · " : "Before · ") : ""}
                  {e.label} · {days[e.day - 1]} {e.start}–{e.end} · {e.room}
                </p>
              ))}
            </details>
          ),
          Review: (r) => (
            <>
              {r.reason && (
                <p>
                  {r.requester?.name} · {r.reason}
                </p>
              )}
              {r.decision && (
                <p>
                  {r.reviewer?.name} · {r.decision}
                </p>
              )}
              {(reviewer
                ? r.status === "Pending"
                : ["Draft", "Active", "Scheduled"].includes(r.status)) && (
                <form className="grid gap-2" onSubmit={(e) => send(e, r)}>
                  <label>
                    Reason
                    <input name="reason" required minLength={8} maxLength={300} disabled={busy} />
                  </label>
                  {reviewer ? (
                    <>
                      <button type="submit" className="student-link" value="reject" disabled={busy}>
                        Reject request
                      </button>
                      <label>
                        <input
                          type="checkbox"
                          name="confirm"
                          checked={confirmed === r._id}
                          onChange={(e) => confirm(e.target.checked ? r._id : "")}
                        />{" "}
                        {r.kind === "Draft"
                          ? "Confirm publication of listed periods"
                          : "Confirm removal of listed periods"}
                      </label>
                      <button
                        name="approve"
                        type="submit"
                        className="student-link"
                        value="approve"
                        disabled={busy || confirmed !== r._id}
                      >
                        {r.kind === "Draft" ? "Approve publication" : "Approve reversal"}
                      </button>
                    </>
                  ) : r.status === "Draft" ? (
                    <>
                      <button type="submit" value="submit" disabled={busy}>
                        Submit for approval
                      </button>
                      <button type="submit" value="cancel" disabled={busy}>
                        Discard draft
                      </button>
                    </>
                  ) : (
                    <Button type="submit" value="request" disabled={busy}>
                      {r.status === "Scheduled" ? "Cancel publication" : "Request reversal"}
                    </Button>
                  )}
                </form>
              )}
            </>
          ),
        }}
      />
    </Card>
  );
}

function Placements() {
  const list = useList("/university/placements", { sort: "effective", size: 10 });
  const { busy, alert, run } = useAction();
  function send(e, r) {
    e.preventDefault();
    const reason = new FormData(e.currentTarget).get("reason");
    const approve = e.nativeEvent.submitter.value === "approve";
    run(async () => {
      await api.post("/university/placements", { move: r._id, reason, approve });
      list.reload();
    }, "Decision recorded");
  }
  return (
    <Card>
      <h2>Programme transfers</h2>
      <p>
        Only today’s requests can be approved. Check fee arrangements before approving. Existing
        invoices remain unchanged. Reject expired requests so the HOD can resubmit.
      </p>
      <Tools
        list={list}
        sorts={{ effective: "Effective date" }}
        placeholder="Destination code"
        disabled={busy}
      />
      {alert}
      <Records
        list={list}
        disabled={busy}
        caption="Registrar placement decisions"
        columns={{
          Student: (r) => (
            <>
              {r.student?.name}
              <p>
                {r.program?.code} · {r.from} → {r.programCode} · {r.section}
              </p>
              {r.effective}
            </>
          ),
          Request: (r) => (
            <>
              {r.author?.name} · {r.reason}
              <p>
                {r.invoiceCount} invoices ·{" "}
                {JSON.parse(r.mapping)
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
            </>
          ),
          Decision: (r) => (
            <form className="grid gap-2" onSubmit={(e) => send(e, r)}>
              <label>
                Decision reason
                <input required name="reason" minLength={8} maxLength={300} />
              </label>
              <button disabled={busy} value="reject">
                Reject
              </button>
              <button
                className="student-link"
                value="approve"
                disabled={busy || r.effective !== today()}
              >
                Approve placement
              </button>
            </form>
          ),
        }}
      />
    </Card>
  );
}
