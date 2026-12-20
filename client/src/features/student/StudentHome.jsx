import { Link } from "react-router-dom";
import { CalendarDays, BookOpen, IdCard, GraduationCap } from "lucide-react";
import { Card, Badge } from "../../components/ui";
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
  const { enrollment: e, classes, tasks, date, attendance, minimum } = day;
  const low = attendance.filter((c) => c.low).length;
  return (
    <div className="student-home">
      <Badge>{dateLabel(date)} · IST</Badge>
      <h1>Welcome, {user.name.split(" ")[0]}</h1>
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
      <div className="student-links">
        <Link to="/desk">ID & check-in</Link>
        <Link to="/support">Student support</Link>
        <Link to="/registry">College records</Link>
        <Link to="/institution">Events & alumni</Link>
        <Link to="/exams">Examinations</Link>
        <Link to="/campus">Campus services</Link>
        <Link to="/careers">Careers</Link>
        <Link to="/insights">My performance</Link>
        <Link to="/documents">
          <IdCard />
          ID & marksheets
        </Link>
        <Link to="/marks">
          <GraduationCap />
          Results
        </Link>
        <Link to="/notices">Notices</Link>
        <Link to="/fees">Fees</Link>
      </div>
      <div className="student-grid">
        <Card>
          <h2>
            <CalendarDays /> Today’s classes
          </h2>
          {classes.length ? (
            classes.map((s) => (
              <div className="student-row" key={s._id}>
                <div>
                  <strong>{s.course.name}</strong>
                  <p>
                    {s.start} – {s.end} · {s.room}
                  </p>
                </div>
              </div>
            ))
          ) : (
            <p>No classes scheduled today.</p>
          )}
          <Link to="/timetable">Weekly timetable →</Link>
        </Card>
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
      </div>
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
                <progress aria-label={c.code + " attendance"} value={c.percent ?? 0} max="100" />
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
