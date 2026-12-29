import { useState } from "react";
import { Link } from "react-router-dom";
import { api, message } from "../../api/http";
import { useAuth } from "../../hooks/useAuth";
import { Card, Button, Input, Modal, Badge } from "../../components/ui";
import { Tools, Records } from "../teaching/Controls";
import { today, useList } from "../teaching/data";
import { download } from "../exams/files";
import { lectureCSV, departmentsCSV } from "./report";

export default function Lectures() {
  const { announce, can } = useAuth();
  const requested = new URLSearchParams(window.location.search).get("date");
  const date = /^20[0-9]{2}-[0-9]{2}-[0-9]{2}$/.test(requested) ? requested : today();
  const list = useList("/lectures", { date, sort: "when", size: 10 });
  const { data, params } = list;
  const [dialog, set] = useState(null),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  function open(row, action, title) {
    fail("");
    set({ row, action, title });
  }
  async function submit(event) {
    event.preventDefault();
    const { row, action } = dialog;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    wait(true);
    fail("");
    try {
      await api.post("/lectures/" + (action === "remove" ? "cover" : action), {
        slot: row._id,
        date: row.date,
        version: row.version,
        ...fields,
        ...(fields.period ? { period: Number(fields.period) } : {}),
        ...(action === "remove" ? { email: null } : {}),
      });
      announce(action === "complete" ? "Lecture recorded" : "Assignment updated");
      set(null);
      list.reload();
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
    }
  }
  async function exportWeek(grouped = false) {
    wait(true);
    fail("");
    try {
      const result = await api.get("/lectures", { params: { ...params, report: "all" } });
      download(
        (grouped ? departmentsCSV : lectureCSV)(result.data.data.report),
        (grouped ? "departments-" : "lectures-") + data.start + ".csv",
      );
      announce("Lecture report downloaded");
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
    }
  }
  const button = (r, key, title) => (
    <button
      type="button"
      className="student-link"
      disabled={busy}
      onClick={() => open(r, key, title)}
    >
      {title}
    </button>
  );
  return (
    <>
      <Card>
        <h2>Weekly lecture register</h2>
        <p>
          Choose any date in the week. Approved leave flags classes that need cover.{" "}
          <Link className="student-link" to="/institution">
            Staff leave
          </Link>
        </p>
        <div className="flex flex-wrap gap-4 items-end">
          <label>
            Week containing
            <input
              type="date"
              min="2000-01-01"
              max="2199-12-31"
              value={params.date}
              onChange={(e) => {
                if (e.target.value && e.target.validity.valid)
                  list.change({ date: e.target.value });
              }}
            />
          </label>
          <button className="student-link" onClick={() => list.change({ date: today() })}>
            This week
          </button>
          <Button disabled={busy || !data?.total} onClick={() => exportWeek()}>
            Export filtered CSV
          </Button>
          {can("cover", "desk") && (
            <button
              className="student-link"
              disabled={busy || !data?.total}
              onClick={() => exportWeek(true)}
            >
              Department totals CSV
            </button>
          )}
        </div>
        <Tools
          list={list}
          disabled={busy}
          placeholder="Department, course, faculty or topic"
          filters={["Uncovered", "Covered", "Scheduled", "Completed", "Unmarked"]}
          sorts={{
            when: "Date and time",
            department: "Department",
            instructor: "Instructor",
            code: "Course",
            status: "Status",
          }}
        />
        {data && (
          <div aria-live="polite">
            <p>
              {data.start} – {data.end} · IST
            </p>
            <dl className="grid grid-cols-2 md:grid-cols-4 gap-4 my-4">
              {Object.entries({
                "Matching periods": data.total,
                "Need cover": data.uncovered,
                Completed: data.completed,
                "Attendance not started": data.unmarked,
                "Completion rate": data.due
                  ? Math.round((data.completed / data.due) * 100) + "%"
                  : "—",
              }).map(([label, n]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd className="text-2xl font-semibold">{n}</dd>
                </div>
              ))}
            </dl>
            <small>
              Completion counts finished periods and any lecture already recorded.{" "}
              {can("cover", "desk")
                ? "Search a department code or instructor to narrow the report."
                : "Only your own classes and cover assignments appear here."}
            </small>
          </div>
        )}
        {error && !dialog && <p role="alert">{error}</p>}
        <Records
          list={list}
          caption="Weekly lectures"
          disabled={busy}
          empty="No matching lectures for this week."
          columns={{
            Period: (r) => (
              <>
                {r.date}
                <br />
                {r.start} – {r.end}
              </>
            ),
            Course: (r) => (
              <>
                <strong>
                  {r.code} · {r.section}
                </strong>
                <br />
                {r.department} · {r.room}
              </>
            ),
            Instructor: (r) => (
              <>
                {r.instructor}
                {r.substitute && <p>Covering {r.teacher}</p>}
              </>
            ),
            Status: (r) => (
              <>
                <Badge>{r.status}</Badge>
                {r.unmarked && <p>Attendance not started · Period {r.period}</p>}
                {r.topic && <p className="whitespace-normal max-w-xs">{r.topic}</p>}
              </>
            ),
            Actions: (r) => (
              <div className="grid gap-2">
                {r.assignable &&
                  button(r, "cover", r.substitute ? "Change substitute" : "Assign substitute")}
                {r.assignable && r.substitute && button(r, "remove", "Remove cover")}
                {r.canMark && (
                  <Link
                    className="student-link"
                    to="/attendance"
                    state={{ course: r.course, date: r.date, period: r.period, cover: true }}
                  >
                    Attendance · Period {r.period}
                  </Link>
                )}
                {r.canComplete && button(r, "complete", "Record lecture")}
              </div>
            ),
          }}
        />
      </Card>
      {dialog && (
        <Modal
          title={dialog.title}
          onClose={() => {
            if (!busy) {
              set(null);
              fail("");
            }
          }}
        >
          <form className="grid gap-4" onSubmit={submit}>
            <p>
              {dialog.row.code} · {dialog.row.date} · {dialog.row.start} IST
            </p>
            {dialog.action === "cover" && (
              <>
                <Input
                  label="Attendance period (1–16)"
                  type="number"
                  name="period"
                  min="1"
                  max="16"
                  required
                  defaultValue={dialog.row.period}
                  readOnly={!!dialog.row.period}
                />
                <Input
                  label="Faculty email in this department"
                  name="email"
                  type="email"
                  maxLength={254}
                  required
                />
              </>
            )}
            {dialog.action === "complete" && (
              <>
                <Input
                  type="number"
                  name="period"
                  label="Attendance period"
                  min="1"
                  max="16"
                  defaultValue={dialog.row.period}
                  readOnly={!!dialog.row.period}
                  required
                />
                <Input label="Topic taught" name="topic" required minLength={3} maxLength={300} />
                <p>This saves a final lecture record. Student attendance is managed separately.</p>
              </>
            )}
            {dialog.action === "remove" && (
              <p>
                Return this period to {dialog.row.teacher}? It will need cover if they are on leave.
              </p>
            )}
            {error && <p role="alert">{error}</p>}
            <Button type="submit" busy={busy}>
              {dialog.title}
            </Button>
          </form>
        </Modal>
      )}
    </>
  );
}
