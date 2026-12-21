import { useState } from "react";
import { Link } from "react-router-dom";
import Forecast, { guidance } from "../student/AttendancePlanner";
import { Card } from "../../components/ui";
import { Tools, Records, History, percent } from "./Controls";
import { useList } from "./data";
import { useAuth } from "../../hooks/useAuth";
export default function Results({ attendance }) {
  const { user } = useAuth();
  const list = useList(attendance ? "/attendance/mine" : "/marks/mine", { sort: "semester" });
  const [course, open] = useState("");
  const data = list.data;
  const sorts = {
    semester: "Semester",
    name: "Course",
    code: "Code",
    ...(attendance ? { percent: "Attendance" } : { total: "Total" }),
  };
  const columns = {
    Course: (r) => r.code + " · " + r.name,
    Semester: (r) => r.semester,
    ...(attendance
      ? {
          Present: (r) => r.present,
          Absent: (r) => r.absent,
          Excused: (r) => r.excused,
          Attendance: (r) => percent(r, data.policy.attendanceMinimum),
          Recovery: (r) => (
            <div className="whitespace-normal min-w-40">
              {guidance(r, data.policy.attendanceMinimum)}
            </div>
          ),
          Details: (r) => <button onClick={() => open(r._id)}>History</button>,
          Plan: (r) => <Forecast course={r} minimum={data.policy.attendanceMinimum} />,
        }
      : {
          Credits: (r) => r.credits,
          Internal: (r) => (r.internal ?? "—") + " / " + data.policy.internal,
          External: (r) => (r.external ?? "—") + " / " + data.policy.external,
          Total: (r) => r.total ?? "—",
          Grade: (r) => r.letter,
          Points: (r) => r.points ?? "—",
        }),
  };
  return (
    <>
      <div className="print-only">
        Sidex OS · {user.name} · {user.email} · {new Date().toLocaleDateString("en-IN")} · Page{" "}
        {list.params.page}
      </div>
      <p>
        {attendance
          ? "Excused sessions do not count toward your attendance."
          : "Grade averages use credits from completed results. Pending scores are excluded."}
      </p>
      {data?.low > 0 && (
        <div className="teaching-note" role="status">
          Below {data.policy.attendanceMinimum}% attendance in {data.low}{" "}
          {data.low === 1 ? "course" : "courses"}. Review your class history.
        </div>
      )}
      {data?.totals.map((t) => (
        <div key={t.program} className="gpa">
          <div>
            <span>{t.program} · CGPA</span>
            <strong>{t.gpa?.toFixed(2) ?? "—"}</strong>
            <small>
              {t.credits} graded credits · {t.pending} pending
            </small>
          </div>
          {t.terms.map((s) => (
            <div key={s.semester}>
              <span>Semester {s.semester} · SGPA</span>
              <strong>{s.gpa?.toFixed(2) ?? "—"}</strong>
              <small>
                {s.credits} graded credits · {s.pending} pending
              </small>
            </div>
          ))}
        </div>
      ))}
      {!attendance && (
        <Link className="student-link" to="/documents">
          Download semester marksheet →
        </Link>
      )}
      <Tools
        list={list}
        sorts={sorts}
        placeholder="Course name or code"
        filters={attendance ? ["Low", "Other"] : ["Passed", "F", "Pending"]}
      >
        <select
          aria-label="Semester"
          value={list.params.semester || ""}
          onChange={(e) => list.change({ semester: e.target.value || undefined })}
        >
          <option value="">All semesters</option>
          {Array.from({ length: 16 }, (_, i) => (
            <option value={i + 1} key={i}>
              Semester {i + 1}
            </option>
          ))}
        </select>
      </Tools>
      <Card>
        <Records
          list={list}
          columns={columns}
          caption={attendance ? "Attendance by course" : "My result card"}
        />
      </Card>
      {!attendance && data && (
        <div className="print-actions">
          <p>{data.policy.bands.map(([min, l]) => l + " ≥ " + min).join(" · ")}</p>
          <button onClick={() => window.print()}>Print this page</button>
        </div>
      )}
      {course && <History course={course} onClose={() => open("")} />}
    </>
  );
}
