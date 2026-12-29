import { useLocation } from "react-router-dom";
import { useState, useEffect } from "react";
import { StudentCode, IdentityOffice } from "./IdentityTools";
import { Identity, Code } from "./Code";
import { Link } from "react-router-dom";
import { api, message } from "../../api/http";
import { useAuth } from "../../hooks/useAuth";
import { Button, Card, Badge } from "../../components/ui";
import { useList, today } from "../teaching/data";
import { Tools, Records } from "../teaching/Controls";
import "./desk.css";
import { download } from "../exams/files";
import { deskCSV } from "./report";
import Lectures from "./Lectures";

const duration = (m) => Math.floor(m / 60) + "h " + (m % 60) + "m";
export default function Desk() {
  const { can, announce } = useAuth();
  const allow = (a) => can(a, "desk");
  const student = allow("card");
  const [link, setLink] = useState(() => sessionStorage.getItem("deskScan") || "");
  const { state, search } = useLocation();
  const [tab, select] = useState(
    link
      ? "scan"
      : (state?.view === "lectures" || new URLSearchParams(search).get("view") === "lectures") &&
          allow("report")
        ? "lectures"
        : student || allow("review")
          ? "leave"
          : "load",
  );
  const tabs = {
    ...(student || allow("review") ? { leave: "Leave" } : {}),
    ...(allow("report") ? { load: "Workload", lectures: "Lectures" } : {}),
    ...(allow("issue") ? { courses: "Class QR" } : {}),
    scan: student ? "ID & check-in" : "Verify ID",
  };
  useEffect(() => {
    sessionStorage.removeItem("deskScan");
  }, []);
  return (
    <div className="academic-desk">
      <h1>Academic desk</h1>
      <nav aria-label="Academic desk" className="desk-tabs">
        {Object.entries(tabs).map(([key, label]) => (
          <button key={key} aria-pressed={tab === key} onClick={() => select(key)}>
            {label}
          </button>
        ))}
      </nav>
      {tab === "lectures" ? (
        <Lectures />
      ) : (
        <Panel key={tab} {...{ tab, allow, announce, student, link, setLink }} />
      )}
    </div>
  );
}
function Panel({ tab, allow, announce, student, link, setLink }) {
  const load = tab === "load",
    leave = tab === "leave",
    scan = tab === "scan";
  const list = useList(scan ? null : "/desk", {
    view: tab,
    sort: load ? "minutes" : leave ? "start" : "name",
    order: tab === "courses" ? "asc" : "desc",
    size: 10,
  });
  const [ticket, display] = useState(null),
    [verified, show] = useState(null),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  async function submit(path, body, success, callback, method = "post") {
    if (busy) return;
    wait(true);
    fail("");
    show(null);
    try {
      const { data } = await api[method]("/desk/" + path, body);
      callback?.(data.data);
      if (!scan) list.reload();
      announce(success);
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
    }
  }
  async function exportRows() {
    wait(true);
    fail("");
    try {
      const { data } = await api.get("/desk", { params: { ...list.params, report: "all" } });
      download(deskCSV(data.data.items, load), "campus-" + tab + "-" + today() + ".csv");
      announce("Report downloaded");
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
    }
  }
  function check(e) {
    e.preventDefault();
    const token = link.trim().split("#").pop();
    if (!/^[\w-]{32}$/.test(token)) {
      show(null);
      fail("Enter a complete scan link.");
      return;
    }
    submit(
      student ? "checkin" : "verify",
      { token },
      student ? "Attendance recorded" : "Enrollment verified",
      (r) => {
        setLink("");
        show(student ? r : { ...r, token });
      },
    );
  }
  const alert = error && <p role="alert">{error}</p>;
  if (scan)
    return (
      <Card>
        {student && (
          <>
            <h2>Digital student ID</h2>
            <StudentCode />
          </>
        )}
        {allow("identity") && <IdentityOffice />}
        <h2>{student ? "Class check-in" : "Verify a student"}</h2>
        <p>
          Scan a {student ? "class" : "student ID"} code with your phone camera or paste the link
          below.
        </p>
        <form onSubmit={check}>
          <input
            required
            aria-label="Scan link"
            value={link}
            onChange={(e) => {
              show(null);
              setLink(e.target.value);
            }}
            placeholder="Paste scan link"
            maxLength={500}
          />
          <Button busy={busy}>{student ? "Mark me present" : "Verify ID"}</Button>
        </form>
        {alert}
        {verified &&
          (student ? (
            <p role="status">
              Checked in. <Link to="/attendance">View attendance</Link>
            </p>
          ) : (
            <>
              <Badge>Current enrollment verified</Badge>
              <Identity record={verified} />
              {verified.purpose === "Library" && (
                <p>Library identification · {verified.loans} active loans</p>
              )}
              {verified.event && <p>{verified.event}</p>}
              {allow("identity") && ["Entry", "Event"].includes(verified.purpose) && (
                <Button
                  busy={busy}
                  onClick={() =>
                    submit(
                      "identity/" + verified.purpose.toLowerCase(),
                      { token: verified.token },
                      verified.event ? "Student registered" : "Campus entry recorded",
                    )
                  }
                >
                  {verified.event ? "Confirm event registration" : "Record campus entry"}
                </Button>
              )}
            </>
          ))}
      </Card>
    );
  const columns = leave
    ? {
        Student: (r) => r.name,
        Dates: (r) => (
          <>
            {r.start} → {r.end}
            <p>{r.reason}</p>
          </>
        ),
        Decision: (r) => (
          <>
            <Badge>{r.status}</Badge>
            <p>
              {r.reviewer?.name} {r.note}
            </p>
            {allow("review") && r.status === "Pending" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = new FormData(e.currentTarget);
                  submit(
                    "leave/" + r._id + "/review",
                    { note: form.get("note"), status: form.get("status") },
                    "Decision saved",
                    null,
                    "patch",
                  );
                }}
              >
                <input
                  name="note"
                  maxLength={180}
                  placeholder="Optional reply"
                  aria-label="Decision note"
                />
                <select name="status" required aria-label="Decision" defaultValue="">
                  <option value="">Decide</option>
                  <option>Approved</option>
                  <option>Declined</option>
                </select>
                <Button disabled={busy}>Confirm</Button>
              </form>
            )}
          </>
        ),
      }
    : load
      ? {
          Faculty: (r) => (
            <>
              <strong>{r.name}</strong>
              <p>{r.classes.join(", ") || "No classes"}</p>
            </>
          ),
          Weekly: (r) => (
            <>
              {duration(r.minutes)} · {r.periods} periods
              <p>
                <Badge>{r.status} limit</Badge>
              </p>
            </>
          ),
          "Hours limit": (r) =>
            allow("capacity") ? (
              <form
                key={r.hours}
                onSubmit={(e) => {
                  e.preventDefault();
                  submit(
                    "capacity",
                    { faculty: r._id, hours: Number(e.currentTarget.elements.hours.value) },
                    "Weekly limit updated",
                  );
                }}
              >
                <input
                  name="hours"
                  type="number"
                  required
                  aria-label={"Hours for " + r.name}
                  min="1"
                  max="60"
                  defaultValue={r.hours}
                />
                <Button disabled={busy}>Save</Button>
              </form>
            ) : (
              r.hours
            ),
        }
      : {
          Class: (r) => r.name,
          "Today's session": (r) => (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const period = Number(e.currentTarget.elements.period.value);
                display(null);
                submit("issue", { course: r._id, period }, "Class code ready", (data) =>
                  display({ ...data, label: r.name + " · Period " + period }),
                );
              }}
            >
              <input
                type="number"
                name="period"
                min="1"
                max="16"
                required
                placeholder="Period"
                aria-label="Period"
              />
              <Button disabled={busy}>Show QR</Button>
            </form>
          ),
        };
  return (
    <>
      {leave && student && (
        <Card>
          <h2>Request leave</h2>
          <p>Up to 31 days. Approval leaves attendance records unchanged.</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              submit("leave", Object.fromEntries(new FormData(form)), "Request submitted", () =>
                form.reset(),
              );
            }}
          >
            <label>
              From
              <input type="date" name="start" min={today()} required />
            </label>
            <label>
              Through
              <input type="date" name="end" min={today()} required />
            </label>
            <label>
              Reason
              <input
                name="reason"
                required
                minLength={5}
                maxLength={300}
                placeholder="Brief reason"
              />
            </label>
            <Button busy={busy}>Apply</Button>
          </form>
        </Card>
      )}
      <Card>
        <h2>{leave ? "Leave requests" : load ? "Weekly teaching report" : "Class attendance"}</h2>
        {load && (
          <p>
            Based on <Link to="/timetable">timetable</Link> periods.{" "}
            {allow("capacity") && <Link to="/courses">Manage assignments</Link>}
          </p>
        )}
        {tab === "courses" && (
          <p>
            Codes rotate every 30 seconds for two minutes. Scans mark students present immediately.
            Verify the <Link to="/attendance">attendance register</Link> after check-in to review
            records.
          </p>
        )}
        {ticket && !ticket.closed && <Code ticket={ticket} />}
        {ticket?.sessionId && (
          <div className="flex flex-wrap gap-4 items-center my-4">
            {!ticket.closed && (
              <Button
                disabled={busy}
                onClick={() =>
                  submit("close", { sessionId: ticket.sessionId }, "Check-in closed", () =>
                    display({ ...ticket, closed: true }),
                  )
                }
              >
                End check-in
              </Button>
            )}
            <Link
              className="underline"
              to="/attendance"
              state={{ course: ticket.course, date: ticket.date, period: ticket.period }}
            >
              Verify register · {ticket.label}
            </Link>
          </div>
        )}
        {alert}
        {allow("review") && (load || leave) && (
          <Button disabled={busy || !list.data?.total} onClick={exportRows}>
            Export filtered CSV
          </Button>
        )}
        <Tools
          list={list}
          disabled={busy}
          filters={leave ? ["Pending", "Approved", "Declined"] : load ? ["Within", "Over"] : []}
          sorts={{
            name: "Name",
            ...(load ? { minutes: "Teaching time" } : leave ? { start: "Start date" } : {}),
          }}
        />
        {list.data && (
          <p aria-live="polite">
            {list.data.total} matching records {load && " · " + duration(list.data.minutes)}{" "}
            {Object.entries(list.data.counts).map(([k, n]) => (
              <Badge key={k}>
                {k} {n}
              </Badge>
            ))}
          </p>
        )}
        <Records list={list} columns={columns} disabled={busy} caption="Academic desk" />
      </Card>
    </>
  );
}
