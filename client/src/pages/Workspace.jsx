import { useState, useEffect, createElement } from "react";
import { menu, registry } from "../features/registrar/resources";
import { teachingMenu, hints } from "../features/teaching/data";
import { Link } from "react-router-dom";
import { Navigate } from "react-router-dom";
import { ArrowUpRight, ShieldCheck, UserRound, Settings } from "lucide-react";
import { QrCode, HeartHandshake, ScrollText, Landmark } from "lucide-react";
import { Card, Badge, EmptyState, Skeleton, Table } from "../components/ui";
import Mobile from "./Mobile";
import SessionSecurity from "../features/auth/SessionSecurity";
import { useAuth } from "../hooks/useAuth";
import { roles, label } from "../utils/roles";
import { api, message } from "../api/http";
import { opsMenu, options } from "../features/operations/menu";
import { academicMenu, academicHints } from "../features/academics/menu";
import { Agenda } from "../features/academics/Performance";
import { lazy, Suspense } from "react";
import StudentHome from "../features/student/StudentHome";
import "../features/student/student.css";
const Documents = lazy(() => import("../features/student/Documents"));
export function DocumentsPage() {
  return (
    <Remote path="/documents">
      {(data) => (
        <Suspense fallback={<Skeleton text="Loading documents…" />}>
          <Documents {...data} />
        </Suspense>
      )}
    </Remote>
  );
}
const Insights = lazy(() => import("../features/operations/Insights"));
function Remote({ path, children }) {
  const [data, set] = useState(null),
    [error, fail] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    api
      .get(path, { signal: controller.signal })
      .then((r) => set(r.data.data))
      .catch((e) => {
        if (!controller.signal.aborted) fail(message(e));
      });
    return () => controller.abort();
  }, [path]);
  if (error) return <EmptyState title="Unable to load">{error}</EmptyState>;
  return data ? children(data) : <Skeleton text="Loading workspace…" />;
}
export function Dashboard() {
  const { user, can } = useAuth();
  const [role, heading] = roles[user.role];
  if (user.role === "parent") return <Navigate to="/family" replace />;
  if (user.role === "student")
    return (
      <Remote path="/dashboard">
        {(data) => (
          <>
            <StudentHome {...data} />
            <Suspense fallback={<p>Loading charts…</p>}>
              <Insights {...data} />
            </Suspense>
          </>
        )}
      </Remote>
    );
  return (
    <Remote path="/dashboard">
      {(data) => (
        <>
          <Badge>{role}</Badge>
          <h1>{heading}</h1>
          <p>Welcome, {user.name}.</p>
          <div className="home-shortcuts">
            {[
              ["desk", "Academic desk", QrCode],
              ["support", "Student support", HeartHandshake],
              ["registry", "College records", ScrollText],
              ["institution", "Institution", Landmark],
            ]
              .filter(([key]) => can("read", key))
              .map(([key, title, icon]) => (
                <Link key={key} to={"/" + key}>
                  {createElement(icon, { size: 17 })}
                  {title}
                </Link>
              ))}
          </div>
          <Suspense fallback={<p>Loading charts…</p>}>
            <Insights {...data} />
          </Suspense>
          <Agenda {...data} />
          <div className="tiles">
            {[...academicMenu, ...teachingMenu, ...opsMenu, ...menu]
              .filter((item) => can("read", item[3]))
              .map(([path, text, icon, key]) => (
                <Link key={key} to={path}>
                  <Card>
                    {createElement(icon)}
                    <h2>{text}</h2>
                    <p>
                      {academicHints[key] || hints[key] || options[key]?.hint || registry[key].hint}
                    </p>
                    <ArrowUpRight />
                  </Card>
                </Link>
              ))}
            <Link to="/profile">
              <Card>
                <UserRound />
                <h2>My profile</h2>
                <p>{user.email}</p>
                <ArrowUpRight />
              </Card>
            </Link>
            <Link to="/access">
              <Card>
                <ShieldCheck />
                <h2>Permissions</h2>
                <p>{Object.keys(user.permissions).length} areas assigned</p>
                <ArrowUpRight />
              </Card>
            </Link>
            {can("read", "settings") && (
              <Link to="/settings">
                <Card>
                  <Settings />
                  <h2>System settings</h2>
                  <p>Authentication policy</p>
                  <ArrowUpRight />
                </Card>
              </Link>
            )}
          </div>
          <Card>
            <h2>Account security</h2>
            <dl>
              <dt>Role</dt>
              <dd>{roles[data.role][0]}</dd>
              <dt>Access token lifetime</dt>
              <dd>{data.sessionExpiresInMinutes} minutes</dd>
              <dt>Account updated</dt>
              <dd>{new Date(data.lastUpdated).toLocaleDateString()}</dd>
            </dl>
            <Link to="/change-password">Change password</Link>
          </Card>
          <Mobile />
        </>
      )}
    </Remote>
  );
}
export function Profile() {
  return (
    <Remote path="/profile">
      {(user) => (
        <>
          <h1>My profile</h1>
          <Card>
            <dl>
              <dt>Name</dt>
              <dd>{user.name}</dd>
              <dt>College email</dt>
              <dd>{user.email}</dd>
              <dt>Role</dt>
              <dd>{roles[user.role][0]}</dd>
              {user.department && (
                <>
                  <dt>Department</dt>
                  <dd>{user.department.name}</dd>
                </>
              )}
              {user.profile.phone && (
                <>
                  <dt>Phone</dt>
                  <dd>{user.profile.phone}</dd>
                </>
              )}
              {user.profile.guardian && (
                <>
                  <dt>Guardian</dt>
                  <dd>{user.profile.guardian}</dd>
                </>
              )}
              {user.profile.designation && (
                <>
                  <dt>Designation</dt>
                  <dd>{user.profile.designation}</dd>
                </>
              )}
              {user.enrollment && (
                <>
                  <dt>Roll number</dt>
                  <dd>{user.enrollment.rollNumber}</dd>
                  {user.enrollment.term && (
                    <>
                      <dt>Academic session</dt>
                      <dd>{user.enrollment.term.name}</dd>
                    </>
                  )}
                  <dt>Program</dt>
                  <dd>{user.enrollment.program?.name}</dd>
                  <dt>Batch</dt>
                  <dd>{user.enrollment.batch}</dd>
                  <dt>Semester and section</dt>
                  <dd>
                    {user.enrollment.semester} · {user.enrollment.section}
                  </dd>
                </>
              )}
            </dl>
            <Link to="/change-password">Change password</Link>
          </Card>
          <SessionSecurity />
        </>
      )}
    </Remote>
  );
}
export function Access() {
  const { user } = useAuth();
  const [filter, set] = useState("All");
  const rows = Object.entries(user.permissions)
    .filter(([, actions]) => filter === "All" || actions.some((a) => a !== "read"))
    .map(([key, values]) => ({
      id: key,
      resource: label(key),
      actions: values.map(label).join(", "),
    }));
  return (
    <>
      <h1>Permissions</h1>
      <p>Assigned to {roles[user.role][0]}. Access is limited to your permitted records.</p>
      <div className="segment">
        {["All", "Can edit"].map((v) => (
          <button key={v} aria-pressed={filter === v} onClick={() => set(v)}>
            {v}
          </button>
        ))}
      </div>
      <Card>
        <Table
          caption="Role permissions"
          columns={[
            { key: "resource", label: "Area" },
            { key: "actions", label: "Allowed actions" },
          ]}
          rows={rows}
        />
      </Card>
    </>
  );
}
export function SettingsPage() {
  return (
    <Remote path="/settings">
      {(data) => (
        <>
          <h1>System settings</h1>
          <Card>
            <h2>Authentication policy</h2>
            <dl>
              <dt>Access lifetime</dt>
              <dd>{data.accessMinutes} minutes</dd>
              <dt>Refresh lifetime</dt>
              <dd>{data.refreshDays} days</dd>
              <dt>Temporary password change</dt>
              <dd>{data.firstLoginChange ? "Required" : "Optional"}</dd>
              <dt>Cookie policy</dt>
              <dd>{data.secureCookies ? "HTTPS only" : "Local development"}</dd>
            </dl>
          </Card>
        </>
      )}
    </Remote>
  );
}
