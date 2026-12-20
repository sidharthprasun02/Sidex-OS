import { useState, useEffect } from "react";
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
  const { can } = useAuth();
  const allow = (a) => can(a, "support");
  const tabs = {
    ...(allow("summary") ? { summary: "Overview" } : {}),
    ...(allow("report") ? { attendance: "Attendance" } : {}),
    ...(allow("submit") || allow("resolve") ? { cases: "Grievances" } : {}),
    feedback: "Faculty feedback",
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
      {tab === "summary" ? (
        <Overview select={select} />
      ) : tab === "plan" ? (
        <Planner />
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
      await work();
      announce(success);
    } catch (e) {
      fail(message(e));
    } finally {
      set(false);
    }
  }
  return { busy, run, alert: error && <p role="alert">{error}</p> };
}
function Planner() {
  const { busy, run, alert } = useAction();
  const [draft, show] = useState(null);
  const [page, go] = useState(0);
  function preview(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const payload = {
      rooms: form
        .get("rooms")
        .split(",")
        .map((v) => v.trim()),
      periods: Number(form.get("periods")),
    };
    show(null);
    go(0);
    run(async () => {
      const r = await api.post("/support/plan", payload);
      show({ ...r.data.data, payload });
    }, "Preview ready");
  }
  function publish() {
    run(async () => {
      await api.post("/support/plan", { ...draft.payload, confirm: draft.digest });
      show(null);
    }, "Timetable updated");
  }
  return (
    <Card>
      <h2>Build a weekly timetable</h2>
      <p>
        Fill missing one-hour periods for all courses in your scope. Existing bookings stay in
        place. Monday to Friday, 09:00–16:00 IST, with lunch from 12:00 to 13:00.
      </p>
      <form onSubmit={preview} onChange={() => show(null)}>
        <fieldset disabled={busy}>
          <label>
            Rooms, separated by commas
            <input required name="rooms" placeholder="A101, A102" maxLength={580} />
          </label>
          <label>
            Target periods per course
            <input required type="number" min="1" max="5" defaultValue="2" name="periods" />
          </label>
          <Button busy={busy}>Preview</Button>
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
              <strong>{r.label}</strong> · {days[r.day - 1]} {r.start}–{r.end} · {r.room}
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
            <Button disabled={busy} onClick={publish}>
              Publish all {draft.items.length} periods
            </Button>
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
            ? ["Below 50%", "50% and above"]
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
