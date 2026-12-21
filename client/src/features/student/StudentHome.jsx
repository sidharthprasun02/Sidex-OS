import { Link } from "react-router-dom";
import { BookOpen } from "lucide-react";
import { Card } from "../../components/ui";
import { useAuth } from "../../hooks/useAuth";
import Forecast, { guidance } from "./AttendancePlanner";
const dateLabel = (date) =>
  new Date(date + "T00:00:00Z").toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
export default function StudentHome({ day }) {
  const { user } = useAuth();
  if (!day) return <h1>Welcome, {user.name}</h1>;
  const { enrollment: e, tasks, date, attendance, minimum } = day;
  const low = attendance.filter((c) => c.low).length;
  return (
    <div className="student-home">
      <p>
        {e
          ? e.program.code +
            " · Semester " +
            e.semester +
            " · Section " +
            e.section +
            " · " +
            e.rollNumber
          : "Your enrollment is pending."}
      </p>
      <Card>
        <h2>
          <BookOpen /> Upcoming work
        </h2>
        {tasks.length ? (
          tasks.map((t) => (
            <div className="student-row" key={t._id}>
              <div>
                <strong>{t.title}</strong>
                <p>
                  {t.course.code} · Due {t.due === date ? "today" : dateLabel(t.due)}
                </p>
              </div>
            </div>
          ))
        ) : (
          <p>No upcoming submissions.</p>
        )}
        <Link to="/assignments">All assignments →</Link>
      </Card>
      <Card>
        <h2>Attendance planner</h2>
        <p>
          {low ? low + " below target · " : ""}
          {minimum}% minimum per course
        </p>
        {[...attendance]
          .sort((a, b) => Number(b.low) - Number(a.low))
          .map((c) => (
            <div key={c._id} className="student-row">
              <div>
                <strong>
                  {c.code} · {c.name}
                </strong>
                <p>{guidance(c, minimum)}</p>
              </div>
              <div>
                <strong>{c.percent === null ? "—" : c.percent + "%"}</strong>
                <svg className="ring35" viewBox="0 0 40 40" aria-hidden="true">
                  <circle cx="20" cy="20" r="16" />
                  <circle
                    cx="20"
                    cy="20"
                    r="16"
                    pathLength="100"
                    strokeDasharray={(c.percent ?? 0) + " 100"}
                  />
                </svg>
                <Forecast course={c} minimum={minimum} />
              </div>
            </div>
          ))}
        {!attendance.length && <p>No current courses.</p>}
        <Link to="/attendance">Class history →</Link>
      </Card>
    </div>
  );
}
