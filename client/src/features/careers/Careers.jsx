import { useState } from "react";
import { api, message } from "../../api/http";
import Pass from "../desk/Pass";
import ResumeBuilder from "./ResumeBuilder";
import { Plus } from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import { Button, Card, Badge } from "../../components/ui";
import { Tools, Records } from "../teaching/Controls";
import { useList } from "../teaching/data";
import Action, { Position } from "./Action";
import "./careers.css";
import { useSearchParams } from "react-router-dom";

function Report({ summary }) {
  const metrics = [
    "applications",
    "Interview",
    "Present",
    "Absent",
    "Offered",
    "Accepted",
    "Joined",
    "Completed",
  ];
  const csv = metrics.map((k) => k + "," + (summary[k] || 0)).join("\r\n");
  return (
    <Card>
      <div className="career-bar">
        <h2>Application outcomes</h2>
        <a
          className="student-link"
          download="career-outcomes.csv"
          href={"data:text/csv;charset=utf-8," + encodeURIComponent("Metric,Count\r\n" + csv)}
        >
          Download CSV
        </a>
      </div>
      <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 my-4">
        {metrics.map((k) => (
          <div key={k}>
            <dt className="capitalize">{k}</dt>
            <dd className="text-2xl font-semibold">{summary[k] || 0}</dd>
          </div>
        ))}
      </dl>
      <small>
        Each application counts once per stage reached across all matching pages. Changing a filter
        updates this report.
      </small>
    </Card>
  );
}

const tabs = { openings: "Opportunities", applications: "Applications", companies: "Companies" };
const filters = {
  openings: ["Open", "Closed"],
  applications: [
    "Applied",
    "Shortlisted",
    "Interview",
    "Offered",
    "Accepted",
    "Declined",
    "Withdrawn",
    "Rejected",
    "Joined",
    "Completed",
  ],
  companies: ["Archived"],
};
const sorts = {
  openings: { createdAt: "Posted", title: "Title", deadline: "Deadline", semester: "Semester" },
  applications: {
    updatedAt: "Last updated",
    createdAt: "Applied",
    status: "Status",
    rollNumber: "Roll number",
  },
  companies: { name: "Company", sector: "Industry", createdAt: "Registered" },
};

function Directory({ view, staff, navigate }) {
  const list = useList("/careers", {
    view,
    sort: Object.keys(sorts[view])[0],
    order: view === "companies" ? "asc" : "desc",
  });
  const [dialog, open] = useState(null);
  const [saving, wait] = useState(false),
    [error, fail] = useState("");
  const { announce } = useAuth();
  async function record(e, row) {
    e.preventDefault();
    wait(true);
    fail("");
    try {
      await api.post("/careers/" + row._id + "/attendance", {
        version: row.__v,
        attendance: new FormData(e.currentTarget).get("attendance"),
        code: new FormData(e.currentTarget).get("code") || undefined,
      });
      announce("Interview attendance saved");
      list.reload();
    } catch (err) {
      fail(message(err));
    } finally {
      wait(false);
    }
  }
  const action = (row, key, title) => (
    <button
      type="button"
      className="student-link"
      onClick={() => open({ row, action: key, title })}
    >
      {title}
    </button>
  );
  const columns = {
    companies: {
      Company: (r) => (
        <>
          <strong>{r.name}</strong>
          <p>{r.sector}</p>
        </>
      ),
      Contact: (r) => r.email,
      Actions: (r) => (
        <div className="career-actions">
          {!r.archived && action(r, "post", "Post opportunity")}
          {action(r, "edit", "Edit")}
          {action(r, "archive", r.archived ? "Restore" : "Archive")}
        </div>
      ),
    },
    openings: {
      Opportunity: (r) => <Position row={r} />,
      Eligibility: (r) => (
        <>
          Semester {r.semester}+{!staff && !r.eligible && <p>Enrollment requirement unmet</p>}
        </>
      ),
      Deadline: (r) => (
        <>
          {r.deadline}
          <p>{r.open ? "Open" : "Closed"}</p>
        </>
      ),
      [staff ? "Applicants" : "Status"]: (r) => (staff ? r.count : r.stage || "—"),
      Actions: (r) => (
        <div className="career-actions">
          {action(r, "details", "Details")}
          {staff ? (
            <>
              {r.open && action(r, "close", "Close")}
              {action(r, "extend", r.open ? "Extend" : "Reopen")}
            </>
          ) : (
            r.open && r.eligible && !r.stage && action(r, "apply", "Apply")
          )}
        </div>
      ),
    },
    applications: {
      Opportunity: (r) => <Position row={r.opening} />,
      ...(staff
        ? {
            Applicant: (r) => (
              <>
                <strong>{r.student.name}</strong>
                <p>
                  {r.rollNumber} · {r.student.email}
                </p>
              </>
            ),
          }
        : {}),
      Progress: (r) => (
        <>
          <Badge>{r.status}</Badge>
          {r.history
            .filter((h) => h.attendance)
            .map((h, i) => (
              <p key={i}>
                {h.date} {h.start} · {h.attendance}
              </p>
            ))}
          {!staff && r.status === "Interview" && !r.history.at(-1)?.attendance && (
            <Pass path={"/careers/" + r._id} />
          )}
          {r.canRecord && (
            <form className="grid gap-2" onSubmit={(e) => record(e, r)}>
              <label>
                Interview attendance
                <select name="attendance" required defaultValue="">
                  <option value="" disabled>
                    Choose
                  </option>
                  <option>Present</option>
                  <option>Absent</option>
                </select>
              </label>
              <label>
                Scan or paste code for Present
                <input autoComplete="off" name="code" />
              </label>
              <Button busy={saving}>Record attendance</Button>
            </form>
          )}
          {r.history.at(-1).date && (
            <p>
              {r.history.at(-1).date} {r.history.at(-1).start && r.history.at(-1).start + " IST"}
            </p>
          )}
        </>
      ),
      Actions: (r) =>
        action(
          r,
          staff ? "review" : "respond",
          r.next.length ? (staff ? "Review" : "View & respond") : "View history",
        ),
    },
  };
  return (
    <>
      {error && <p role="alert">{error}</p>}
      <div className="career-bar">
        <p>
          {view === "companies"
            ? "Register recruiters and publish opportunities from their company record."
            : view === "applications"
              ? "Follow interviews, offers and joining dates."
              : "Deadlines close at the end of the listed date in India."}
        </p>
        {!staff &&
          view === "openings" &&
          list.data &&
          action(null, "resume", list.data.resume ? "Manage résumé" : "Save résumé")}
        {view === "companies" && (
          <Button onClick={() => open({ action: "register", title: "Register company" })}>
            <Plus size={16} />
            Register company
          </Button>
        )}
        {view === "openings" && staff && (
          <Button onClick={() => navigate("companies")}>Manage companies</Button>
        )}
      </div>
      <Card>
        <Tools
          list={list}
          placeholder={
            view === "companies"
              ? "Company, industry or email"
              : view === "applications" && staff
                ? "Company, job, student or roll number"
                : "Company, job or location"
          }
          filters={filters[view]}
          sorts={sorts[view]}
        >
          {view !== "companies" && (
            <select
              aria-label="Opportunity type"
              value={list.params.kind || ""}
              onChange={(e) => list.change({ kind: e.target.value || undefined })}
            >
              <option value="">All types</option>
              <option>Placement</option>
              <option>Internship</option>
            </select>
          )}
        </Tools>
        <Records
          list={list}
          columns={columns[view]}
          caption={tabs[view]}
          empty={"No matching " + tabs[view].toLowerCase() + "."}
        />
      </Card>
      {staff && list.data?.summary && <Report summary={list.data.summary} />}
      {dialog && (
        <Action
          dialog={dialog}
          today={list.data?.today}
          resume={list.data?.resume}
          close={() => open(null)}
          done={() => {
            open(null);
            if (dialog.action === "apply") navigate("applications");
            else if (dialog.action === "post") navigate("openings");
            else list.reload();
          }}
        />
      )}
    </>
  );
}
export default function Careers() {
  const { can } = useAuth();
  const staff = can("manage", "careers");
  const [params, setParams] = useSearchParams();
  const tab = params.get("view");
  const view = tab === "applications" || (staff && tab === "companies") ? tab : "openings";
  const navigate = (view) => setParams({ view });
  return (
    <section className="directory teaching careers">
      <h1>Placements & internships</h1>
      {!staff && <ResumeBuilder />}
      <div className="career-tabs" role="group" aria-label="Careers">
        {Object.entries(tabs)
          .filter(([key]) => staff || key !== "companies")
          .map(([key, label]) => (
            <button key={key} aria-pressed={view === key} onClick={() => navigate(key)}>
              {label}
            </button>
          ))}
      </div>
      <Directory key={view} view={view} staff={staff} navigate={navigate} />
    </section>
  );
}
