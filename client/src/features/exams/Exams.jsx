import { useState } from "react";
import { Card, Button, Badge } from "../../components/ui";
import { useAuth } from "../../hooks/useAuth";
import { api, message } from "../../api/http";
import { Tools, Records } from "../teaching/Controls";
import { today, useList } from "../teaching/data";
import ExamDialog from "./ExamDialog";
import { csv, admit, download, report, calendar, seating } from "./files";
import { Link } from "react-router-dom";
import { useSearchParams } from "react-router-dom";
import "./exams.css";
import { saveExam } from "../../mobile";

const stamp = (value) =>
  new Date(value).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) + " IST";
export default function Exams() {
  const { user, can, announce } = useAuth();
  const allowed = (action) => can(action, "exams");
  const student = user.role === "student";
  const [selected, select] = useState(""),
    [dialog, open] = useState(null),
    [busy, setBusy] = useState(false),
    [error, fail] = useState("");
  const [search] = useSearchParams();
  const duties = user.role === "faculty" && search.get("view") === "duties";
  const list = useList(!selected ? "/exams" : null, {
    sort: "date",
    order: duties ? "asc" : "desc",
    filter: duties ? "Duties" : undefined,
  });
  const roster = useList(selected ? "/exams" : null, { sort: "seat" });
  function show(id) {
    select(id);
    roster.change({ exam: id, q: "", filter: undefined, sort: "seat", order: "asc" });
    if (!id) list.reload();
    fail("");
  }
  const e = roster.data?.exam;
  const action = (exam, key, title, candidate) => (
    <button type="button" onClick={() => open({ exam, action: key, title, candidate })}>
      {title}
    </button>
  );
  async function file(exam, kind) {
    setBusy(true);
    fail("");
    try {
      if (kind === "offline") {
        if (
          !window.confirm(
            "Save the course code, date, time and room on this browser? Anyone using this device can read them after sign-out. Clear saved exams from My profile.",
          )
        )
          return;
        if (!(await navigator.serviceWorker?.getRegistration())?.active) {
          fail("Offline access requires an active service worker. Reopen the app and try again.");
          return;
        }
        saveExam(exam, window.localStorage);
        announce("Exam saved. Open My profile to manage offline exams.");
        return;
      }
      if (kind === "report" || kind === "seating") {
        const { data } = await api.get("/exams/" + exam._id + "/" + kind);
        download(
          kind === "seating" ? seating(data.data) : report(data.data),
          exam.code + "-" + kind + ".csv",
        );
      } else if (kind === "card") {
        const { data } = await api.get("/exams/" + exam._id + "/card");
        download(await admit(data.data, user.name), exam.code + "-admit.pdf");
      } else download(calendar(exam), exam.code + ".ics");
      announce("Download started");
    } catch (err) {
      fail(message(err));
    } finally {
      setBusy(false);
    }
  }
  const fileButton = (exam, kind, text) => (
    <button type="button" disabled={busy} onClick={() => file(exam, kind)}>
      {text}
    </button>
  );
  const [papers, choose] = useState([]);
  const release = papers[0]?.phase === "Approved";
  async function batch() {
    if (!papers.length || busy) return;
    if (
      release &&
      !window.confirm(
        "Publish results for " +
          papers.map((r) => r.code + " · " + r.title).join(", ") +
          "? This makes released marks visible to students.",
      )
    )
      return;
    setBusy(true);
    fail("");
    try {
      const { data } = await api.post("/exams/results/" + (release ? "publish" : "summary"), {
        papers: papers.map((r) => ({ exam: r._id, version: r.version })),
      });
      const rows = data.data.items;
      const keys = Object.keys(rows[0]);
      download(csv([keys, ...rows.map((r) => keys.map((k) => r[k]))]), "semester-performance.csv");
      choose([]);
      list.reload();
      announce(release ? "Results released and report downloaded" : "Report downloaded");
    } catch (err) {
      fail(message(err));
    } finally {
      setBusy(false);
    }
  }
  const columns = {
    Exam: (r) => (
      <>
        <strong>
          {r.source && "Supplementary · "}
          {r.examType && r.examType + " · "}
          {r.title}
        </strong>
        <p>
          {r.code} · {r.name}
        </p>
        <small>{r.group}</small>
      </>
    ),
    "Date · IST": (r) => (
      <>
        {r.date}
        <p>
          {r.start} – {r.end}
        </p>
      </>
    ),
    Room: (r) => (
      <>
        {r.room}
        {!student && (
          <p>{r.invigilator ? "Invigilator · " + r.invigilator : "No invigilator assigned"}</p>
        )}
        <p>
          {student
            ? r.seat
              ? "Seat " + r.seat
              : "Seat pending"
            : r.count + " / " + r.capacity + " seats"}
        </p>
      </>
    ),
    Status: (r) => (
      <>
        <Badge>{r.held ? "Withheld" : r.phase}</Badge>
        {r.opens && (
          <p>
            Apply {r.opens} – {r.closes} IST {student && (r.application || "Not applied")}
          </p>
        )}
        {r.ruling && <p>{r.ruling}</p>}
        {r.requireClearance && <p>Finance clearance required</p>}
        {r.publishAt && <p>Release · {stamp(r.publishAt)}</p>}
        {!student && r.backlog > 0 && <p>{r.backlog} awaiting a supplementary seat</p>}
        {student && r.backlog && (
          <p>{r.transferred ? "Supplementary seat assigned" : "Backlog registered"}</p>
        )}
        {r.previousResult && (
          <p>
            Before review · {r.previousResult.internal} + {r.previousResult.external} ={" "}
            {r.previousResult.total}
          </p>
        )}
        {r.pending > 0 && <p>{r.pending} reviews pending</p>}
        {student && r.total != null && (
          <p>
            {r.internal} + {r.external} = {r.total} · {r.letter}
          </p>
        )}
        {r.request && <p>{r.decision || "Revaluation pending"}</p>}
      </>
    ),
    Actions: (r) => (
      <div className="exam-actions">
        {!r.duty &&
          ((r.phase === "Approved" && allowed("publish")) ||
            (r.phase === "Published" && allowed("report"))) && (
            <label>
              <input
                type="checkbox"
                checked={papers.some((p) => p._id === r._id)}
                disabled={busy || (!!papers.length && papers[0].phase !== r.phase)}
                onChange={(ev) =>
                  choose(ev.target.checked ? [...papers, r] : papers.filter((p) => p._id !== r._id))
                }
              />{" "}
              Select for {r.phase === "Approved" ? "publication" : "report"}
            </label>
          )}
        {!student && !r.duty && <button onClick={() => show(r._id)}>Open register</button>}
        {r.duty && fileButton(r, "seating", "Seating sheet CSV")}
        {student &&
          r.phase === "Scheduled" &&
          r.opens &&
          !r.application &&
          today() >= r.opens &&
          today() <= r.closes &&
          action(r, "apply", "Apply for paper")}
        {student &&
          r.phase === "Scheduled" &&
          r.date >= today() &&
          !!r.seat &&
          fileButton(r, "card", "Admit card PDF")}
        {fileButton(r, "calendar", "Add to calendar")}
        {fileButton(r, "offline", "Save offline")}
        {student &&
          r.points === 0 &&
          !r.transferred &&
          (!r.request || r.decision) &&
          action(
            r,
            r.backlog ? "withdraw" : "backlog",
            r.backlog ? "Withdraw registration" : "Register backlog",
          )}
        {student &&
          r.total != null &&
          !r.request &&
          !r.backlog &&
          !r.transferred &&
          action(r, "request", "Request revaluation")}
      </div>
    ),
  };
  const person = {
    Seat: (r) => r.seat,
    Candidate: (r) => (
      <>
        <strong>{r.name}</strong>
        <p>{r.rollNumber}</p>
        {e.opens && (
          <p>
            {r.application || "Not applied"} · {r.ruling}
          </p>
        )}
        {r.attendance != null && <small>Attendance · {r.attendance}%</small>}
        {r.backlog && <p>{r.transferred ? "Seat assigned" : "Backlog registered"}</p>}
      </>
    ),
    ["Internal / " + (e?.scale?.internal ?? 30)]: (r) => r.internal ?? "—",
    ["External / " + (e?.scale?.external ?? 70)]: (r) => r.external ?? "—",
    Grade: (r) => (
      <>
        {r.total ?? "—"} · {r.letter}
        {r.held && <p>Withheld</p>}
      </>
    ),
    Review: (r) =>
      r.request ? (
        <>
          <p>{r.request}</p>
          {r.decision && (
            <p>
              Previous total {r.original} · {r.decision}
            </p>
          )}
        </>
      ) : (
        "—"
      ),
    Actions: (r) => (
      <div className="exam-actions">
        {e.phase === "Scheduled" &&
          allowed("approve") &&
          ["Pending", "Detained"].includes(r.application) &&
          action(e, "decide", "Review application", r)}
        {(!e.opens || r.application === "Approved") &&
          e.phase === "Scheduled" &&
          allowed("score") &&
          action(e, "score", "Save marks", r)}
        {(!e.opens || r.application === "Approved") &&
          ["Approved", "Published"].includes(e.phase) &&
          allowed("hold") &&
          !r.backlog &&
          !r.transferred &&
          action(e, "hold", r.held ? "Release hold" : "Withhold", r)}
        {allowed("resolve") &&
          r.request &&
          !r.decision &&
          !r.held &&
          action(e, "resolve", "Resolve review", r)}
      </div>
    ),
  };
  return (
    <section className="directory teaching exams">
      <h1>Examinations</h1>
      {error && <p role="alert">{error}</p>}
      {busy && <p role="status">Preparing download…</p>}
      {!selected ? (
        <>
          <div className="exam-actions">
            <p>
              {student
                ? "Your exam calendar, seat assignments and results."
                : "Schedule exams and manage results from submission through publication."}
            </p>
            {student && (
              <Link className="student-link" to="/documents">
                Semester grade cards · SGPA and CGPA
              </Link>
            )}
            {user.role === "faculty" && (
              <button
                aria-pressed={list.params.filter === "Duties"}
                onClick={() =>
                  list.change({
                    filter: list.params.filter === "Duties" ? undefined : "Duties",
                    order: "asc",
                    sort: "date",
                    q: "",
                  })
                }
              >
                {list.params.filter === "Duties" ? "My courses" : "My invigilation duties"}
              </button>
            )}
            {allowed("schedule") && (
              <Button onClick={() => open({ action: "schedule", title: "Schedule exam" })}>
                Schedule exam
              </Button>
            )}
          </div>
          {papers.length > 0 && (
            <Card>
              <p>
                One programme, batch and semester ·{" "}
                {papers.map((r) => r.code + " " + r.title).join(", ")}
              </p>
              <Button busy={busy} onClick={batch}>
                {release ? "Publish selected results" : "Download performance CSV"}
              </Button>{" "}
              <button disabled={busy} onClick={() => choose([])}>
                Clear selection
              </button>
            </Card>
          )}
          <Tools
            list={list}
            placeholder="Exam, course or room"
            filters={[
              "Scheduled",
              "Submitted",
              "Approved",
              "Published",
              ...(user.role === "faculty" ? ["Duties"] : []),
            ]}
            sorts={{ date: "Date", code: "Course", room: "Room" }}
          />
          <Card>
            <Records list={list} columns={columns} caption="Examination timetable" />
          </Card>
        </>
      ) : (
        <>
          <button className="student-link" onClick={() => show("")}>
            ← All examinations
          </button>
          {e && (
            <Card className="exam-summary">
              <Badge>{e.phase}</Badge>
              <h2>
                {e.title} · {e.code}
              </h2>
              <p>
                {e.name} · {e.group}
              </p>
              <p>
                {e.date} · {e.start} – {e.end} IST · {e.room}
              </p>
              <p>Invigilator · {e.invigilator || "Unassigned"}</p>
              {e.minimum && <p>Attendance checked at seating · {e.minimum}% minimum</p>}
              {e.publishAt && <p>Scheduled release · {stamp(e.publishAt)}</p>}
              {e.publishedAt && <p>Published · {stamp(e.publishedAt)}</p>}
              {e.moderation?.length > 0 && (
                <details>
                  <summary>Moderation history ({e.moderation.length})</summary>
                  {e.moderation.map((m, i) => (
                    <p key={i}>
                      {m.action === "approve" ? "Approved" : "Returned"} · {m.by} · {stamp(m.at)}{" "}
                      {m.note && "· " + m.note}
                    </p>
                  ))}
                </details>
              )}
              {e.backlog > 0 && <p>{e.backlog} registered for a supplementary seat</p>}
              <Results stats={roster.data.stats} missing={roster.data.missing} />
              <div className="exam-actions">
                {fileButton(e, "report", "Download report CSV")}
                {fileButton(e, "seating", "Seating sheet CSV")}
                {e.phase === "Scheduled" && allowed("schedule") && (
                  <>
                    {action(e, "schedule", "Edit schedule")}
                    {action(e, "cancel", "Cancel exam")}
                  </>
                )}
                {e.phase === "Scheduled" &&
                  allowed("submit") &&
                  action(e, "submit", "Submit marks")}
                {e.phase === "Submitted" && allowed("approve") && (
                  <>
                    {action(e, "return", "Return to faculty")}
                    {action(e, "approve", "Approve results")}
                  </>
                )}
                {e.phase === "Published" &&
                  e.backlog > 0 &&
                  allowed("schedule") &&
                  action(e, "supplement", "Schedule supplementary")}
                {e.phase === "Approved" &&
                  allowed("publish") &&
                  action(
                    e,
                    "release",
                    e.publishAt ? "Change or cancel release" : "Schedule publication",
                  )}
                {e.phase === "Approved" &&
                  allowed("publish") &&
                  action(e, "publish", "Publish results")}
              </div>
            </Card>
          )}
          <Tools
            list={roster}
            placeholder="Student or roll number"
            sorts={{ seat: "Seat", name: "Name", rollNumber: "Roll number", total: "Total" }}
            filters={["Incomplete", "Held", "Requests"]}
          />
          <Card>
            <Records list={roster} columns={person} caption="Seat and result register" />
          </Card>
        </>
      )}
      {dialog && (
        <ExamDialog
          {...dialog}
          close={() => open(null)}
          done={() => {
            open(null);
            if (dialog.action === "cancel") show("");
            else (selected ? roster : list).reload();
          }}
        />
      )}
    </section>
  );
}
function Results({ stats, missing }) {
  const { graded, passed, average, highest, bands } = stats;
  return (
    <section aria-label="Overall exam performance" className="w-full">
      <h3>Full register</h3>
      <p>
        {graded} graded · {missing} incomplete · Includes withheld results
      </p>
      {graded > 0 && (
        <>
          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 my-4">
            {Object.entries({
              "Pass rate": Math.round((100 * passed) / graded) + "%",
              Passed: passed,
              Average: average,
              Highest: highest,
            }).map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd className="text-2xl font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
          {["O", "A+", "A", "B+", "B", "C", "P", "F"]
            .filter((k) => bands[k])
            .map((k) => (
              <div key={k} className="flex items-center gap-3">
                <span className="w-8">{k}</span>
                <progress
                  aria-label={"Grade " + k}
                  className="flex-1 min-w-0 accent-blue-600"
                  max={graded}
                  value={bands[k]}
                />
                <span>{bands[k]}</span>
              </div>
            ))}
        </>
      )}
    </section>
  );
}
