import { Link } from "react-router-dom";
import { Card } from "../components/ui";

function Task({ to, state, label, value }) {
  return (
    <Link className="activity35 flex-wrap" to={to} state={state}>
      <span>{label} ↗</span>
      <strong>{value}</strong>
    </Link>
  );
}
export default function WorkQueues({ data }) {
  const { daily: d, metrics: m, results, role } = data;
  if (!d) return null;
  const w = d.week;
  return (
    <div className="grid gap-4 lg:grid-cols-2 min-w-0" id="reviews">
      {(d.admissions || d.payments || d.leavePending != null) && (
        <Card>
          <h2>Pending reviews</h2>
          {d.admissions && (
            <>
              <Task to="/registry" label="Admissions" value={m["Admissions to review"]} />
              <Task to="/campus" label="Service requests" value={m["Service requests"]} />
            </>
          )}
          {d.leavePending != null && (
            <Task
              to="/institution"
              state={{ view: "review" }}
              label="Staff leave"
              value={d.leavePending}
            />
          )}
          {d.payments &&
            ["Transfer", "Scholarship"].map((k) => (
              <Task
                key={k}
                to="/fees"
                state={{ filter: k + "s" }}
                label={k + " requests"}
                value={d.payments.find((p) => p._id === k)?.count || 0}
              />
            ))}
          {d.reversals != null && (
            <Task
              to="/fees"
              state={{ filter: "Reversals" }}
              label="Pending reversals"
              value={d.reversals}
            />
          )}
        </Card>
      )}
      {d.admissions && (
        <Card>
          <h2>Admissions pipeline</h2>
          {d.admissions.map((r) => (
            <div className="activity35" key={r._id}>
              <span>{r._id}</span>
              <strong>{r.count}</strong>
            </div>
          ))}
          {!d.admissions.length && <p>No applications yet.</p>}
          <Link to="/registry">Open admissions →</Link>
        </Card>
      )}
      {w && (
        <>
          <Card>
            <h2>{role === "hod" ? "Department" : "Teaching"} workload</h2>
            <p>
              This week · {w.completed} of {w.total} lectures completed
            </p>
            <Task
              to="/desk"
              state={{ view: "lectures" }}
              label="Uncovered lectures"
              value={w.uncovered}
            />
            <Task to="/desk" state={{ view: "lectures" }} label="Substitutions" value={w.cover} />
            {m["Courses without register today"] != null && (
              <Task
                to="/attendance"
                label="Courses without a register today"
                value={m["Courses without register today"]}
              />
            )}
            <Task
              to="/performance"
              state={{ filter: "Pending marks" }}
              label="Pending mark entries"
              value={d.partialMarks}
            />
            <Task
              to="/performance"
              state={{ filter: "Low attendance" }}
              label="Students below attendance minimum"
              value={d.shortage}
            />
            <Task to="/institution" state={{ view: "leave" }} label="My leave" />
            {d.leave.map((r) => (
              <p key={r._id}>
                {r.start} – {r.end} · {r.status}
              </p>
            ))}
          </Card>
          <Card>
            <h2>{role === "hod" ? "Department subjects" : "Assigned subjects"}</h2>
            {d.subjects.map((r) => (
              <p key={r._id}>
                {r.code} · {r.name} · {r.section}
              </p>
            ))}
            {!d.subjects.length && <p>No subjects assigned.</p>}
            <Link to="/courses">View all courses →</Link>
          </Card>
        </>
      )}
      {role === "student" && (
        <Card>
          <h2>Latest released results</h2>
          {results?.map((r) => (
            <Task
              key={r._id}
              to="/marks"
              label={r.code + " · " + r.name}
              value={r.total + "/100 · " + r.letter}
            />
          ))}
          {!results?.length && <p>No results released yet.</p>}
          <Task to="/careers" label="Placement opportunities" value={m["Open positions"]} />
        </Card>
      )}
      {[
        ["exams", role === "faculty" ? "Invigilation duties" : "Upcoming exams"],
        ["events", "Campus events"],
      ].map(
        ([k, title]) =>
          d[k] && (
            <Card key={k}>
              <h2>{title}</h2>
              {d[k].map((r) => (
                <div className="activity35 flex-wrap" key={r._id}>
                  <strong>{r.title || r.name}</strong>
                  <span>{[r.date, r.start, r.room || r.venue].filter(Boolean).join(" · ")}</span>
                </div>
              ))}
              {!d[k].length && <p>Nothing scheduled.</p>}
              <Link to={k === "events" ? "/institution" : "/exams"} state={{ view: k }}>
                View {k} →
              </Link>
            </Card>
          ),
      )}
    </div>
  );
}
