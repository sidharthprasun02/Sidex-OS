import Requests from "../features/registry/Requests";
import Setup from "./Setup";
import WorkQueues from "./WorkQueues";
import { Summary, Schedule, Activity } from "./HomePanels";
import Briefing from "../components/layout/Briefing";
import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { Navigate } from "react-router-dom";
import { Card, EmptyState, Skeleton, Table } from "../components/ui";
import Mobile from "./Mobile";
import SessionSecurity from "../features/auth/SessionSecurity";
import { useAuth } from "../hooks/useAuth";
import { roles, label } from "../utils/roles";
import { api, message } from "../api/http";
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
          <Requests />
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
  if (user.role === "parent") return <Navigate to="/family" replace />;
  return (
    <Remote path="/dashboard">
      {(data) => (
        <div className="home35">
          {can("read", "administration") && <Setup />}
          <Summary data={data} can={can} />
          <WorkQueues data={data} />
          <div className="pair35">
            {data.day && <Schedule day={data.day} faculty={user.role === "faculty"} />}
            {can("read", "audit") && <Activity />}
            <Briefing />
          </div>
          {user.role === "student" ? <StudentHome {...data} /> : <Agenda {...data} />}
          <Suspense fallback={<p>Loading charts…</p>}>
            <Insights {...data} />
          </Suspense>
        </div>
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
                  {user.enrollment.transfer && (
                    <>
                      <dt>Scheduled section change</dt>
                      <dd>
                        Section {user.enrollment.transfer.section} from{" "}
                        {user.enrollment.transfer.effective} (IST)
                      </dd>
                    </>
                  )}
                  {user.enrollment.erpNumber && (
                    <>
                      <dt>ERP number</dt>
                      <dd>{user.enrollment.erpNumber}</dd>
                    </>
                  )}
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
          <Mobile />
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
const InstitutionSettings = lazy(() => import("./InstitutionSettings"));
const PlatformSupport = lazy(() => import("./PlatformSupport"));
export function SettingsPage() {
  const { user } = useAuth();
  return (
    <Remote path="/settings">
      {(data) => (
        <>
          <h1>System settings</h1>
          {user.institution && (
            <Suspense fallback={<p>Loading support…</p>}>
              <PlatformSupport />
            </Suspense>
          )}
          <Remote path="/settings/institution">
            {(initial) => (
              <Suspense fallback={<Skeleton text="Loading preferences…" />}>
                <InstitutionSettings initial={initial} />
              </Suspense>
            )}
          </Remote>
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
