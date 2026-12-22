import { StudyPlan, ReviewPanel } from "./StudyPlan";
import { signals } from "./planning";
import { useState } from "react";
import { Analytics, Estimate, Exports } from "./Analytics";
import { Link, useLocation } from "react-router-dom";
import { Badge, Card } from "../../components/ui";
import { CoursePicker, Tools, Records, percent } from "../teaching/Controls";
import { useList } from "../teaching/data";
import { date } from "../operations/menu";
import { useAuth } from "../../hooks/useAuth";
import "./academic.css";

export function Agenda({ deadlines, currentTerm }) {
  const { can } = useAuth();
  if (!can("read", "performance")) return null;
  return (
    <div className="agenda">
      {can("read", "administration") && (
        <Card>
          <Badge>Academic office</Badge>
          <h2>{currentTerm?.name || "Set up your academic session"}</h2>
          <p>
            {currentTerm
              ? date(currentTerm.start) + " – " + date(currentTerm.end)
              : "Create a session to import students or promote a class."}
          </p>
          <Link to="/administration">Manage sessions →</Link>
        </Card>
      )}
      <Card>
        <div className="flex flex-wrap justify-between gap-2">
          <h2>Upcoming deadlines</h2>
          <Link to="/assignments">Assignments →</Link>
        </div>
        {deadlines?.length ? (
          deadlines.map((t) => (
            <div className="due-row" key={t._id}>
              <div>
                <strong>{t.title}</strong>
                <p>
                  {t.course.code} · S{t.course.semester} · {t.course.section}
                </p>
              </div>
              <div>
                {date(t.due)}
                <p>{t.pending} to review</p>
              </div>
            </div>
          ))
        ) : (
          <p>No upcoming deadlines.</p>
        )}
        <Link to="/performance">View student performance →</Link>
      </Card>
    </div>
  );
}
export default function Performance() {
  const personal = useAuth().user.role === "student";
  const [course, setCourse] = useState("");
  return (
    <section className="ops academic">
      <h1>{personal ? "My performance" : "Student performance"}</h1>
      <p>Review attendance, released exam results and coursework together.</p>
      <CoursePicker value={course} onChange={setCourse} />
      {course ? (
        <Roster key={course} course={course} personal={personal} />
      ) : (
        <Card>
          <h2>Choose a course</h2>
          <p>
            {personal
              ? "Select one of your current subjects to see your progress."
              : "Only students in the selected class will appear."}
          </p>
        </Card>
      )}
    </section>
  );
}
function Roster({ course, personal }) {
  const { state } = useLocation();
  const list = useList(
    personal ? "/insights" : "/performance",
    personal
      ? { course }
      : {
          course,
          sort: "rollNumber",
          ...(["Low attendance", "Pending marks"].includes(state?.filter)
            ? { filter: state.filter }
            : {}),
        },
  );
  const stats = list.data?.stats;
  if (personal) {
    if (list.error)
      return (
        <p role="alert">
          {list.error} <button onClick={list.reload}>Retry</button>
        </p>
      );
    if (!list.data) return <p role="status">Loading performance…</p>;
    if (!list.data.total) return <p>No current enrollment found.</p>;
    return (
      <>
        <StudyPlan data={list.data} />
        <Analytics data={list.data} personal />
        <Exports list={list} personal />
      </>
    );
  }
  return (
    <>
      <Card>
        <h2>Class summary</h2>
        {stats && (
          <div className="class-summary">
            {[
              ["Enrolled", stats.students],
              ["Low attendance", stats.low],
              ["Mean exam score", stats.mean ?? "—"],
              ["Failing exams", stats.failed],
              ["Assignments", stats.tasks],
            ].map(([label, n]) => (
              <div key={label}>
                <p>{label}</p>
                <strong>{n}</strong>
              </div>
            ))}
          </div>
        )}
        {stats?.students > 0 && (
          <div className="grade-bands" aria-label="Exam grade distribution">
            {[...stats.bands, { letter: "Pending", count: stats.pending }].map(
              ({ letter, count }) => (
                <div key={letter}>
                  <strong>{letter}</strong>
                  <progress aria-label={letter + " grades"} max={stats.students} value={count} />
                  <span>{count}</span>
                </div>
              ),
            )}
          </div>
        )}
        <p>
          Exam averages and pass rates use released results. Coursework uses points earned across
          reviewed assignments. Class summaries cover the entire current roster.
        </p>
      </Card>
      {stats && (
        <>
          <Analytics data={list.data} />
          <ReviewPanel list={list} />
        </>
      )}
      <Card>
        <Tools
          list={list}
          filters={[
            "Low attendance",
            "Missing work",
            "Overdue work",
            "Declining scores",
            "Failing",
            "Pending marks",
          ]}
          sorts={{
            rollNumber: "Roll number",
            name: "Student",
            total: "Exam score",
            percent: "Attendance",
            coursework: "Coursework",
            prediction: "Next estimate",
            overdue: "Overdue work",
          }}
          placeholder="Student or roll number"
        />
        <Exports list={list} />
        <Records
          list={list}
          caption="Current roster"
          columns={{
            Student: (r) => (
              <>
                <strong>{r.name}</strong>
                <small>{r.rollNumber}</small>
                {signals(r, list.data.minimum).map(([name]) => (
                  <small key={name}>{name}</small>
                ))}
              </>
            ),
            Attendance: (r) => (
              <>
                {percent(r, list.data.minimum)}
                <small>
                  {r.present} of {r.held} classes
                </small>
              </>
            ),
            Exam: (r) => (r.total == null ? "Pending" : r.total + " · " + r.letter),
            Submitted: (r) => (
              <>
                {r.submitted} submitted
                <small>
                  {r.open} open · {r.overdue} overdue · {r.upcoming} upcoming · {r.exempt} exempt
                </small>
                <small>
                  {r.progress == null
                    ? "No deadlines passed"
                    : r.progress + "% complete for past deadlines"}
                </small>
              </>
            ),
            Estimate: (r) => <Estimate row={r} />,
            Coursework: (r) => (
              <>
                {r.coursework == null ? "—" : r.coursework + "%"}
                <small>{r.reviewed} reviewed</small>
              </>
            ),
          }}
        />
      </Card>
    </>
  );
}
