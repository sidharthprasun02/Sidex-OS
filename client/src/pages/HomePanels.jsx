import { useBrand } from "../hooks/branding";
import AcademicScope from "./AcademicScope";
import { useAuth } from "../hooks/useAuth";
import { read, save } from "../components/layout/Preferences";
import { useList } from "../features/teaching/data";
import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowUpRight, RefreshCw, Clock3 } from "lucide-react";
import { roles } from "../utils/roles";
import { actions, focus, indiaClock, classStatus } from "./home";
import { Card } from "../components/ui";
import "./home.css";

export function Welcome({ user, links }) {
  const brand = useBrand();
  const role = user.role;
  const labels = {
    student: { desk: "ID & check-in", documents: "ID & marksheets" },
    faculty: { attendance: "Take attendance", marks: "Enter marks", assignments: "Classwork" },
    hod: { desk: "Workload & cover" },
    admin: { registry: "Admissions" },
    super_admin: { users: "Manage users" },
    accountant: { fees: "Payments" },
  };
  return (
    <section className="welcome35">
      {brand.name && <p className="xl:hidden">{brand.name}</p>}
      <div className="cap35">
        {roles[role][0]} ·{" "}
        {new Date().toLocaleDateString("en-IN", {
          weekday: "long",
          day: "numeric",
          month: "long",
          timeZone: brand.timeZone || "Asia/Kolkata",
        })}
      </div>
      <div className="title35">
        <h1>
          {role === "student" || role === "parent"
            ? "Welcome, " + user.name.split(" ")[0]
            : roles[role][1]}
        </h1>
        <button
          onClick={() => window.location.reload()}
          aria-label="Refresh dashboard"
          title="Refresh dashboard"
        >
          <RefreshCw size={17} />
        </button>
      </div>
      <nav aria-label="Dashboard actions">
        {actions[role].map((key) => {
          const item = links.find(([url]) => url === "/" + key);
          if (!item) return null;
          const [url, label, Icon] = item;
          return (
            <Link key={key} to={url}>
              <Icon size={19} />
              <span>{labels[role]?.[key] || label}</span>
              <ArrowUpRight size={15} />
            </Link>
          );
        })}
      </nav>
    </section>
  );
}

const drilldowns = {
  "Active faculty": { role: "faculty", active: "true" },
  "Active students": { role: "student", active: "true" },
  "Registered students": { role: "student" },
  "Transfer requests": { filter: "Transfers" },
  "Scholarship requests": { filter: "Scholarships" },
};
const destinations = {
  "Courses without register today": "attendance",
  "Active students": "users",
  "Registered students": "users",
  Attendance: "attendance",
  CGPA: "marks",
  "Upcoming exams": "exams",
  "Attendance today": "attendance",
  "Net today": "fees",
  Programs: "programs",
  "Transfer requests": "fees",
  "Scholarship requests": "fees",
  "Admissions to review": "registry",
  "Service requests": "campus",
  "Overdue allocations": "campus",
  "Hostel beds used": "campus",
  "Due work": "assignments",
  "Awaiting review": "assignments",
  "Weekly periods": "timetable",
  "Pass rate": "marks",
  Outstanding: "fees",
  Paid: "fees",
  Scholarships: "fees",
  Collected: "fees",
  Notices: "notices",
  Courses: "courses",
  Enrollments: "enrollments",
  "Active faculty": "users",
  "First login pending": "users",
  "Unexpired sessions": "settings",
  "Open positions": "careers",
  "Pending offers": "careers",
  "New applications": "careers",
};
export function Summary({ data, can }) {
  const { user } = useAuth();
  const key = "sidex.widgets." + user.id + "." + user.role;
  const [chosen, choose] = useState(() => read(key, focus[data.role]));
  const healthKeys = ["First login pending", "Unexpired sessions"];
  const available = Object.keys(data.metrics).filter((k) => !healthKeys.includes(k));
  const selected = available
    .filter((k) => chosen.includes(k))
    .sort((a, b) => chosen.indexOf(a) - chosen.indexOf(b));
  const main = selected.length ? selected : available.slice(0, 4);
  function update(values) {
    choose(values);
    save(key, values);
  }
  const health = ["First login pending", "Unexpired sessions"].filter((k) => k in data.metrics);
  const rest = Object.keys(data.metrics).filter((k) => !main.includes(k) && !health.includes(k));
  function tile(k) {
    const path = destinations[k],
      value = data.metrics[k];
    const metric = (
      <>
        <span>{k}</span>
        <strong>{value}</strong>
        {value === "—" && <small>No records yet</small>}
        {data.trends?.[k] && <small>{data.trends[k]}</small>}
      </>
    );
    if (k === "Pending approvals")
      return (
        <a href="#reviews" key={k}>
          {metric}
        </a>
      );
    return path && can("read", path) && k !== "Unexpired sessions" ? (
      <Link key={k} to={"/" + path} state={drilldowns[k]}>
        {metric}
      </Link>
    ) : (
      <div key={k}>{metric}</div>
    );
  }
  return (
    <>
      <div className="metrics35">{main.map(tile)}</div>
      {data.daily?.sessions && <AcademicScope rows={data.cohorts} sessions={data.daily.sessions} />}
      <details className="more35">
        <summary>Customise overview</summary>
        <Card>
          <p>Select up to six figures. Your preferences stay on this device.</p>
          <div className="grid sm:grid-cols-2 gap-2 my-3">
            {available.map((k) => (
              <label key={k} className="flex gap-2 items-center">
                <input
                  type="checkbox"
                  checked={main.includes(k)}
                  disabled={main.includes(k) ? main.length === 1 : main.length >= 6}
                  onChange={(e) =>
                    update(e.target.checked ? [...main, k] : main.filter((v) => v !== k))
                  }
                />
                {k}
              </label>
            ))}
          </div>
          <button className="underline" onClick={() => update(focus[data.role])}>
            Restore defaults
          </button>
        </Card>
      </details>
      {health.length > 0 && (
        <details className="more35">
          <summary>System health · Sign-in activity</summary>
          <div className="metrics35">{health.map(tile)}</div>
          {data.daily?.health && (
            <Card>
              <p>Database · {data.daily.health.database ? "Connected" : "Unavailable"}</p>
              <p>Email alerts · {data.daily.health.mail ? "Configured" : "Disabled"}</p>
              <p>Last verified backup · {data.daily.health.backup || "Unknown"}</p>
              {data.daily.health.backupState && (
                <p>Backup timestamp · {data.daily.health.backupState}</p>
              )}
              {data.daily.health.requests && (
                <p>
                  API requests since process start · {data.daily.health.requests.completed}{" "}
                  completed, {data.daily.health.requests.slow} taking at least one second,{" "}
                  {data.daily.health.requests.errors} server errors
                </p>
              )}
              <p>Accounts requesting recovery in 24 hours · {data.daily.recovery}</p>
            </Card>
          )}
        </details>
      )}
      {rest.length > 0 && (
        <details className="more35">
          <summary>More figures · {rest.length}</summary>
          <div className="metrics35">{rest.map(tile)}</div>
        </details>
      )}
    </>
  );
}

export function Schedule({ day, faculty = false }) {
  const navigate = useNavigate();
  const [now, set] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => set(Date.now()), 15000);
    return () => clearInterval(id);
  }, []);
  const { date, time } = indiaClock(now);
  const next = day.classes.find((s) => s.end > time);
  return (
    <Card>
      <h2>
        <Clock3 size={19} /> Today’s classes
      </h2>
      <p>Weekly timetable · {time} IST</p>
      {date !== day.date ? (
        <button className="underline" onClick={() => window.location.reload()}>
          Refresh for today’s schedule
        </button>
      ) : day.classes.length ? (
        day.classes.map((s) => (
          <div className={"slot35" + (s === next ? " next35" : "")} key={s._id}>
            <div>
              <small>
                {s.start} – {s.end} · {classStatus(s.start, s.end, time)}
              </small>
              <strong>
                {s.course.code} · {s.course.name}
              </strong>
              <p>{[s.room, s.course.faculty?.name].filter(Boolean).join(" · ")}</p>
            </div>
            {faculty && s === next && (
              <form
                key={s._id}
                className="grid gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  navigate("/attendance", {
                    state: {
                      course: s.course._id,
                      date: day.date,
                      period: Number(e.currentTarget.elements.period.value),
                    },
                  });
                }}
              >
                <select
                  required
                  aria-label="Class period"
                  className="bg-transparent"
                  name="period"
                  defaultValue=""
                >
                  <option value="" disabled>
                    Period
                  </option>
                  {Array.from({ length: 16 }, (_, i) => (
                    <option value={i + 1} key={i}>
                      {i + 1}
                    </option>
                  ))}
                </select>
                <button className="underline">Register ↗</button>
              </form>
            )}
          </div>
        ))
      ) : (
        <p>No classes scheduled today.</p>
      )}
      <Link to="/timetable">Weekly timetable →</Link>
    </Card>
  );
}

export function Activity() {
  const brand = useBrand();
  const list = useList("/audit", { sort: "createdAt", order: "desc", size: 4 });
  return (
    <Card>
      <div className="activity35">
        <h2>Recent activity</h2>
        <Link to="/audit">Audit log ↗</Link>
      </div>
      {list.error ? (
        <button onClick={list.reload}>Retry loading activity</button>
      ) : !list.data ? (
        <p>Loading activity…</p>
      ) : list.data.items.length ? (
        list.data.items.map((row) => (
          <div className="activity35" key={row._id}>
            <div>
              <strong>{row.name}</strong>
              <p>
                {row.action} · {row.resource}
              </p>
            </div>
            <small>
              {new Date(row.createdAt).toLocaleString("en-IN", {
                timeZone: brand.timeZone || "Asia/Kolkata",
                timeZoneName: "short",
                day: "numeric",
                month: "short",
                hour: "numeric",
                minute: "2-digit",
              })}{" "}
            </small>
          </div>
        ))
      ) : (
        <p>No activity recorded yet.</p>
      )}
    </Card>
  );
}
