import { useLocation } from "react-router-dom";
import { useState } from "react";
import { useAuth } from "../../hooks/useAuth";
import { Card, Button, Badge, Modal } from "../../components/ui";
import { api, message } from "../../api/http";
import { useList, today } from "../teaching/data";
import { Tools, Records } from "../teaching/Controls";
import { money } from "../operations/menu";
import { download } from "../exams/files";
import { csvFile } from "../desk/report";
import { labels, fields, filters, createForms, editSalary, sortKeys, values } from "./data";
import Clubs from "./Clubs";
import Overview from "./Overview";
import "../desk/desk.css";
import "./institution.css";

export default function Institution() {
  const { can } = useAuth();
  const tabs = Object.keys(labels).filter((key) => can(key, "institution"));
  const { state } = useLocation();
  const [view, set] = useState(tabs.includes(state?.view) ? state.view : tabs[0]);
  return (
    <div className="academic-desk institution">
      <h1>Institution</h1>
      <nav className="desk-tabs" aria-label="Institution sections">
        {tabs.map((key) => (
          <button key={key} aria-pressed={key === view} onClick={() => set(key)}>
            {labels[key]}
          </button>
        ))}
        {can("clubs", "institution") && (
          <button aria-pressed={view === "clubs"} onClick={() => set("clubs")}>
            Clubs
          </button>
        )}
      </nav>
      {view === "clubs" ? (
        <Clubs />
      ) : view === "report" ? (
        <Overview />
      ) : (
        <Section view={view} key={view} />
      )}
    </div>
  );
}
function Editor({ dialog, close, done, view }) {
  const {
    form: [title, ...keys],
    row,
    verb,
    extra,
  } = dialog;
  const [busy, set] = useState(false),
    [error, fail] = useState("");
  const { announce } = useAuth();
  async function save(e) {
    e.preventDefault();
    const data = values(new FormData(e.currentTarget));
    const path = { review: "leave", moderate: "profile" }[view] || view;
    set(true);
    fail("");
    try {
      if (verb)
        await api.patch("/institution/" + path + "/" + row._id + "/" + verb, {
          ...data,
          ...extra,
          version: row.__v,
        });
      else await api.post("/institution/" + path, data);
      announce("Changes saved");
      done();
    } catch (e) {
      fail(message(e));
      set(false);
    }
  }
  return (
    <Modal
      title={title}
      onClose={() => {
        if (!busy) close();
      }}
    >
      <form className="institution-form" onSubmit={save}>
        {row && (
          <strong>
            {row.name} {row.month || row.tag || row.date || row.start}
          </strong>
        )}
        {view === "payroll" && (
          <p>
            Record amounts in rupees. Payments happen outside Sidex OS. Never include bank details.
          </p>
        )}
        {verb === "release" && (
          <p>Release {money(row.net)} to the employee’s payslip history? Amounts will be locked.</p>
        )}
        {verb === "paid" && <p>Confirm only after {money(row.net)} has been paid externally.</p>}
        {view === "profile" && !verb && (
          <p>
            Once approved, your name, graduation year, headline and bio will be visible to signed-in
            staff and students. Leave out private contact details.
          </p>
        )}
        {verb === "join" && (
          <p>Registration shares your name and college email with office organizers.</p>
        )}
        {keys.map((key) => {
          const [label, type, max, min] = fields[key];
          const common = { required: true, name: key, disabled: busy };
          return (
            <label key={key}>
              {label}
              {type === "textarea" ? (
                <textarea {...common} minLength={min || 2} maxLength={max} />
              ) : type === "cash" ? (
                <input
                  {...common}
                  type="number"
                  min={key === "basic" ? 0.01 : 0}
                  step="0.01"
                  max="10000000"
                  defaultValue={
                    row ? row[key] / 100 : ["allowance", "deduction"].includes(key) ? 0 : undefined
                  }
                />
              ) : type === "number" ? (
                <input {...common} type="number" min={min || 1} max={max} />
              ) : (
                <input
                  {...common}
                  type={type}
                  minLength={type === "text" ? min || 2 : undefined}
                  maxLength={max}
                  min={type === "date" ? today() : undefined}
                />
              )}
            </label>
          );
        })}
        {view === "profile" && !verb && (
          <label>
            <input type="checkbox" required /> I agree to publish these details in the college
            directory.
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        <Button busy={busy}>{title}</Button>
      </form>
    </Modal>
  );
}
function Section({ view }) {
  const { can, announce } = useAuth(),
    allow = (a) => can(a, "institution");
  const [dialog, open] = useState(null),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  const sort = sortKeys[view];
  const list = useList("/institution", {
    view,
    size: 10,
    sort,
    order: ["assets", "events"].includes(view) ? "asc" : "desc",
  });
  const action = (row, verb, form, extra) => (
    <button type="button" className="student-link" onClick={() => open({ row, verb, form, extra })}>
      {form[0]}
    </button>
  );
  const pay = view === "payroll",
    staff = view === "review",
    moderate = view === "moderate";
  const form = createForms[view];
  async function roster(r) {
    wait(true);
    fail("");
    try {
      const { data } = await api.get("/institution/events/" + r._id + "/roster");
      download(
        csvFile([["Name", "College email"], ...data.data.map((a) => [a.name, a.email])]),
        "registrations-" + r.date + ".csv",
      );
      announce("Roster downloaded");
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
    }
  }
  const columns =
    pay || view === "payslips"
      ? {
          Employee: (r) => (
            <>
              <strong>{r.name}</strong>
              <p>{r.employee?.email}</p>
              {r.month}
            </>
          ),
          Breakdown: (r) => (
            <>
              Basic {money(r.basic)}
              <p>Allowances {money(r.allowance)}</p>Deductions {money(r.deduction)}
            </>
          ),
          Net: (r) => (
            <>
              <strong>{money(r.net)}</strong>
              <p>
                <Badge>{r.status}</Badge>
              </p>
              {r.paid && (
                <p>
                  {r.paid} · {r.reference}
                </p>
              )}
            </>
          ),
          Actions: (r) => (
            <div className="institution-actions">
              {r.status === "Draft" ? (
                <>
                  {action(r, "edit", editSalary)}
                  {allow("release") && action(r, "release", ["Release payslip"])}
                </>
              ) : (
                <button
                  className="student-link"
                  onClick={() =>
                    download(
                      csvFile([
                        [
                          "Employee",
                          "Month",
                          "Basic INR",
                          "Allowances INR",
                          "Deductions INR",
                          "Net INR",
                          "Status",
                          "Paid on",
                          "Reference",
                        ],
                        [
                          r.name,
                          r.month,
                          ...[r.basic, r.allowance, r.deduction, r.net].map((n) =>
                            (n / 100).toFixed(2),
                          ),
                          r.status,
                          r.paid,
                          r.reference,
                        ],
                      ]),
                      "payslip-" + r.month + ".csv",
                    )
                  }
                >
                  Download payslip
                </button>
              )}
              {pay && r.status === "Released" && action(r, "paid", ["Record payment", "reference"])}
            </div>
          ),
        }
      : staff || view === "leave"
        ? {
            Employee: (r) => (
              <>
                {r.name}
                <p>{r.employee?.email}</p>
              </>
            ),
            Dates: (r) => (
              <>
                {r.start} – {r.end}
                <p>{r.reason}</p>
              </>
            ),
            Decision: (r) => (
              <>
                <Badge>{r.status}</Badge>
                <p>{r.decision}</p>
                {r.status === "Pending" && (
                  <div className="institution-actions">
                    {staff ? (
                      <>
                        {action(r, "decide", ["Approve", "decision"], { status: "Approved" })}
                        {action(r, "decide", ["Decline", "decision"], { status: "Declined" })}
                      </>
                    ) : (
                      action(r, "cancel", ["Cancel request"])
                    )}
                  </div>
                )}
              </>
            ),
          }
        : view === "assets"
          ? {
              Asset: (r) => (
                <>
                  {r.name} · {r.tag}
                  <p>
                    {r.location} · {money(r.cost)}
                  </p>
                </>
              ),
              Custody: (r) => (
                <>
                  <Badge>{r.status}</Badge>
                  <p>
                    {r.holder?.name} {r.holder?.email}
                  </p>
                  {r.assigned}
                </>
              ),
              Actions: (r) => (
                <div className="institution-actions">
                  {r.status === "Available" && action(r, "assign", ["Assign", "email"])}
                  {r.status === "Assigned" && action(r, "return", ["Record return"])}
                  {["Available", "Maintenance"].includes(r.status) && (
                    <>
                      {action(r, "service", [
                        r.status === "Available" ? "Send for service" : "Complete service",
                      ])}
                      {action(r, "retire", ["Retire permanently"])}
                    </>
                  )}
                </div>
              ),
            }
          : view === "events"
            ? {
                Event: (r) => (
                  <>
                    <strong>{r.name}</strong>
                    <p>{r.venue}</p>
                    {r.date} · {r.start} IST
                  </>
                ),
                Seats: (r) => (
                  <>
                    {r.count} of {r.capacity} booked
                    <p>
                      <Badge>
                        {r.status === "Cancelled"
                          ? r.status
                          : r.started
                            ? "Registration closed"
                            : r.joined
                              ? "Registered"
                              : r.count >= r.capacity
                                ? "Full"
                                : "Open"}
                      </Badge>
                    </p>
                  </>
                ),
                Actions: (r) => (
                  <div className="institution-actions">
                    {r.status === "Scheduled" && !r.started && (
                      <>
                        {r.joined
                          ? action(r, "withdraw", ["Withdraw"])
                          : r.count < r.capacity && action(r, "join", ["Register"])}
                        {allow("organize") && action(r, "cancel", ["Cancel event"])}
                      </>
                    )}
                    {allow("organize") && (
                      <button className="student-link" disabled={busy} onClick={() => roster(r)}>
                        Download roster
                      </button>
                    )}
                  </div>
                ),
              }
            : {
                Graduate: (r) => (
                  <>
                    <strong>{r.name}</strong>
                    <p>Class of {r.year}</p>
                    {r.member?.email}
                  </>
                ),
                Profile: (r) => (
                  <>
                    {r.headline}
                    <p>{r.bio}</p>
                  </>
                ),
                ...(view === "alumni"
                  ? {}
                  : {
                      Visibility: (r) => (
                        <>
                          <Badge>{r.status}</Badge>
                          <div className="institution-actions">
                            {moderate && r.status === "Pending" && (
                              <>
                                {action(r, "moderate", ["Publish"], { status: "Published" })}
                                {action(r, "moderate", ["Decline"], { status: "Declined" })}
                              </>
                            )}
                            {moderate &&
                              r.status === "Published" &&
                              action(r, "moderate", ["Unpublish"], { status: "Hidden" })}
                            {!moderate &&
                              ["Published", "Pending"].includes(r.status) &&
                              action(r, "hide", ["Hide profile"])}
                          </div>
                        </>
                      ),
                    }),
              };
  return (
    <Card>
      <h2>{labels[view]}</h2>
      {form &&
        (view !== "events" || allow("organize")) &&
        (view !== "profile" ||
          (list.data &&
            (list.data.total === 0 ||
              ["Hidden", "Declined"].includes(list.data.items[0]?.status)))) && (
          <Button onClick={() => open({ form })}>{form[0]}</Button>
        )}
      {view === "profile" ? (
        <p>
          Hide your profile at any time. Submit updated details for another review after hiding it.
        </p>
      ) : (
        <Tools
          list={list}
          filters={filters[view]}
          sorts={{
            [sort]: sort === "createdAt" ? "Date" : sort[0].toUpperCase() + sort.slice(1),
            name: "Name",
            status: "Status",
          }}
        />
      )}
      {error && <p role="alert">{error}</p>}
      <Records list={list} caption={labels[view]} columns={columns} />
      {dialog && (
        <Editor
          view={view}
          dialog={dialog}
          close={() => open(null)}
          done={() => {
            open(null);
            list.reload();
          }}
        />
      )}
    </Card>
  );
}
