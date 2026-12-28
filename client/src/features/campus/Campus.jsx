import { StudentNeed } from "../registrar/Editor";
import { useState, createElement } from "react";
import { BookOpen, BedDouble, BusFront, Plus } from "lucide-react";
import { Button, Card, Badge, Modal, Input } from "../../components/ui";
import { useAuth } from "../../hooks/useAuth";
import { Records, Tools } from "../teaching/Controls";
import { useList } from "../teaching/data";
import { api, message } from "../../api/http";
import "./campus.css";
import { Pass } from "../registry/Document";
import Station from "./Station";
import Library from "./Library";
import { occupancy, parseStops } from "./occupancy";
import { download } from "../exams/files";
import { useSearchParams } from "react-router-dom";

const services = {
  Library: {
    icon: BookOpen,
    item: "book",
    unit: "Copy",
    capacity: "Copies",
    description: "Author, edition and shelf",
    end: "Return by",
    close: "Return book",
    activity: "Loans",
    hint: "Reserve a copy even when all copies are out. Check Loans & requests for your place in line.",
  },
  Hostel: {
    icon: BedDouble,
    item: "room",
    unit: "Bed",
    capacity: "Beds",
    description: "Building, floor and amenities",
    end: "Check out by",
    close: "Check out",
    activity: "Stays",
    hint: "Compare rooms and track your bed assignment.",
  },
  Transport: {
    icon: BusFront,
    item: "route",
    unit: "Seat",
    capacity: "Seats",
    description: "Vehicle, stops and departure times (IST)",
    end: "Pass valid through",
    close: "Release seat",
    activity: "Passes",
    hint: "Find a route and check your assigned seat and pass dates.",
  },
};
function Editor({ kind, dialog, close, done, today }) {
  const { action, row, title } = dialog;
  const [busy, setBusy] = useState(false),
    [error, fail] = useState("");
  const { announce } = useAuth();
  const service = services[kind],
    item = row?.facility || row;
  const field = (name, label, props = {}) => (
    <Input required name={name} label={label} defaultValue={row?.[name] ?? ""} {...props} />
  );
  async function save(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    if (values.stops !== undefined) values.stops = parseStops(values.stops);
    if (action === "transfer") values.previous = row.previous;
    if (values.unit) values.unit = Number(values.unit);
    else delete values.unit;
    if (values.capacity) values.capacity = Number(values.capacity);
    if (values.dailyFine !== undefined) values.dailyFine = Number(values.dailyFine);
    if (action === "create") values.kind = kind;
    else values.version = row.__v;
    setBusy(true);
    fail("");
    try {
      await api.post(action === "create" ? "/campus" : "/campus/" + row._id + "/" + action, values);
      announce(action === "request" ? "Request sent to the office" : "Campus records updated");
      done();
    } catch (e) {
      fail(message(e));
      setBusy(false);
    }
  }
  return (
    <Modal
      title={title}
      onClose={() => {
        if (!busy) close();
      }}
    >
      <form className="campus-form" onSubmit={save}>
        {item && (
          <strong>
            {item.code} · {item.name}
          </strong>
        )}
        {row?.student?.name && (
          <p>
            {row.student.name} · {row.student.email}
          </p>
        )}
        {action === "fine" && (
          <p>
            Post INR {row.fine} as a new invoice due today for this overdue return. This does not
            collect payment.
          </p>
        )}
        {action === "create" &&
          field("code", "Unique code", {
            maxLength: 32,
            pattern: "[A-Za-z0-9_\\-]+",
            placeholder: "Letters, digits, hyphens or underscores",
          })}
        {["create", "edit"].includes(action) && (
          <>
            {field("name", kind === "Library" ? "Title" : "Name", { maxLength: 120 })}
            <label className="field">
              {service.description}
              <textarea
                name="details"
                required
                maxLength={400}
                rows={3}
                defaultValue={row?.details}
              />
            </label>
            {field("capacity", service.capacity, { type: "number", min: 1, max: 1000 })}
            {kind === "Transport" && (
              <label className="field">
                Pickup schedule · IST (optional)
                <textarea
                  name="stops"
                  rows={4}
                  placeholder={"07:45 Central Station\n08:15 Gate 2"}
                  defaultValue={row?.stops?.join("\n") || ""}
                />
                <small>
                  One stop per line, in time order. Use 24-hour times and up to 50 stops.
                </small>
              </label>
            )}
            {kind === "Library" &&
              ["author", "publisher", "edition", "isbn", "subject", "branch", "rack"].map((k) => (
                <div key={k}>{field(k, k, { required: false, maxLength: 90 })}</div>
              ))}
            {kind === "Library" &&
              field("dailyFine", "Overdue estimate · ₹ per day", {
                type: "number",
                min: 0,
                max: 1000,
                defaultValue: row?.dailyFine ?? 0,
              })}
          </>
        )}
        {action === "assign" && <StudentNeed />}
        {action === "assign" && field("email", "Student email", { type: "email", maxLength: 254 })}
        {["request", "assign", "transfer"].includes(action) && row?.stops?.length > 0 && (
          <label className="field">
            Pickup stop · IST
            <select name="pickup" required defaultValue="">
              <option value="">Select a stop</option>
              {row.stops.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
        )}
        {action === "transfer" && (
          <p>
            Your current {service.unit.toLowerCase()} stays assigned until the office approves the
            transfer. You can cancel while it is pending.
          </p>
        )}
        {action === "approve" && row.fromCode && (
          <p>
            Approval releases the current {service.unit.toLowerCase()} at {row.fromCode} and
            deactivates the previous pass.
          </p>
        )}
        {action === "approve" && row.pickup && <p>Pickup · {row.pickup} IST</p>}
        {["assign", "approve", "renew"].includes(action) && (
          <>
            {action === "renew" && <p>Current end date · {row.due}</p>}
            {field("due", service.end, { type: "date", defaultValue: "", min: today })}
            {action !== "renew" &&
              (kind === "Library" ? (
                <p>The system assigns the first available copy.</p>
              ) : (
                <label className="field">
                  {service.unit}
                  <select name="unit">
                    <option value="">First available</option>
                    {row.availableUnits.map((n) => (
                      <option value={n} key={n}>
                        {service.unit} {n}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
          </>
        )}
        {action === "decline" && field("decision", "Reason shown to student", { maxLength: 240 })}
        {action === "close" && (
          <p>
            {service.unit} {row.unit} will become available immediately.
          </p>
        )}
        {action === "request" && (
          <p>
            {kind === "Library"
              ? "Reservations are served in order. Visit the library when a copy is ready. Late return estimate ₹" +
                (row.dailyFine || 0) +
                " per day."
              : "The office will review your request. Availability can change before approval."}
          </p>
        )}
        {action === "archive" && (
          <p>
            {row.archived
              ? "Restore this entry to the student catalog."
              : "Hide this entry from the catalog and retain its history."}
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        <Button type="submit" busy={busy}>
          {title}
        </Button>
      </form>
    </Modal>
  );
}
function Panel({ kind, view, switchView }) {
  const { can, announce } = useAuth();
  const [exporting, wait] = useState(false),
    [error, fail] = useState("");
  async function exportReport() {
    wait(true);
    fail("");
    try {
      const response = await api.get("/campus", { params: { ...list.params, report: "all" } });
      const report = response.data.data;
      download(occupancy(report), kind + "-occupancy-" + report.day + ".csv");
      announce("Occupancy report downloaded");
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
    }
  }
  const staff = can("manage", "campus"),
    inventory = view === "catalog",
    service = services[kind];
  const list = useList("/campus", {
    kind,
    view,
    sort: inventory ? "name" : "createdAt",
    order: inventory ? "asc" : "desc",
  });
  const [dialog, open] = useState(null);
  const act = (row, action, title) => (
    <button type="button" className="student-link" onClick={() => open({ row, action, title })}>
      {title}
    </button>
  );
  const describe = (r) => (
    <div className="campus-description">
      <strong>{r.name}</strong>
      <p>
        {r.code} · {r.details}
      </p>
      {kind === "Library" && (
        <small>
          {[r.author, r.publisher, r.edition, r.isbn, r.subject, r.branch, r.rack]
            .filter(Boolean)
            .join(" · ")}
        </small>
      )}
      {r.stops?.length > 0 && (
        <details>
          <summary className="cursor-pointer">Pickup times · IST</summary>
          {r.stops.map((s) => (
            <p key={s}>{s}</p>
          ))}
        </details>
      )}
    </div>
  );
  const columns = inventory
    ? {
        [kind]: describe,
        Availability: (r) => (
          <>
            {r.archived ? (
              <Badge>Archived</Badge>
            ) : (
              <>
                <strong>
                  {kind === "Library" ? Math.max(0, r.free - r.waiting) : r.capacity - r.used} of{" "}
                  {r.capacity} available
                </strong>
                {kind === "Library" && (
                  <p>
                    {r.waiting} reserved · ₹{r.dailyFine || 0}/day overdue
                  </p>
                )}
                <progress aria-label={r.name + " units in use"} value={r.used} max={r.capacity} />
              </>
            )}
          </>
        ),
        Actions: (r) => (
          <div className="campus-actions">
            {staff ? (
              <>
                {!r.archived &&
                  r.used + (r.waiting || 0) < r.capacity &&
                  act(
                    r,
                    "assign",
                    kind === "Library" ? "Issue book" : "Assign " + service.unit.toLowerCase(),
                  )}
                {!r.archived && !r.used && !r.waiting && act(r, "edit", "Edit")}
                {!r.used && !r.waiting && act(r, "archive", r.archived ? "Restore" : "Archive")}
              </>
            ) : r.mine ? (
              <button className="student-link" onClick={switchView}>
                {r.mine} →
              </button>
            ) : kind === "Library" ? (
              act(r, "request", r.free > r.waiting ? "Reserve book" : "Join waitlist")
            ) : r.pending ? (
              <button className="student-link" onClick={switchView}>
                View pending request
              </button>
            ) : r.used === r.capacity ? (
              "Full"
            ) : r.previous ? (
              act(r, "transfer", kind === "Hostel" ? "Request room change" : "Request route change")
            ) : (
              act(r, "request", "Request " + service.item)
            )}
          </div>
        ),
      }
    : {
        [kind]: (r) => describe(r.facility),
        ...(staff
          ? {
              Student: (r) => (
                <>
                  <strong>{r.student.name}</strong>
                  <p>{r.student.email}</p>
                </>
              ),
            }
          : {}),
        Status: (r) => (
          <>
            <Badge>{r.status === "Active" && r.due < list.data.today ? "Overdue" : r.status}</Badge>
            {r.unit && (
              <p>
                {service.unit} {r.unit}
              </p>
            )}
            {r.decision && <p>{r.decision}</p>}
            {r.fromCode && <p>Transfer from {r.fromCode}</p>}
            {r.pickup && <p>Pickup · {r.pickup} IST</p>}
            {r.position && (
              <p>
                {r.ready ? "Ready for issue" : "Waiting"} · #{r.position}
              </p>
            )}
            {r.lateDays > 0 && (
              <p>
                {r.lateDays} days late · ₹{r.fine} {r.fineInvoice ? "invoiced" : "estimated"}
              </p>
            )}
          </>
        ),
        Dates: (r) => (
          <>
            <p>
              Requested{" "}
              {new Date(r.createdAt).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}
            </p>
            {r.issued && <p>Issued {r.issued}</p>}
            {r.due && (
              <p>
                {service.end} {r.due}
              </p>
            )}
            {r.closed && <p>Closed {r.closed}</p>}
          </>
        ),
        Actions: (r) => (
          <div className="campus-actions">
            {r.status === "Active" && r.due >= list.data.today && (
              <Pass row={r} unit={service.unit} />
            )}
            {r.status === "Pending" &&
              (staff ? (
                <>
                  {(kind === "Library" ? r.ready : r.availableUnits?.length > 0) ? (
                    act(r, "approve", kind === "Library" ? "Issue reserved copy" : "Approve")
                  ) : (
                    <small>{kind === "Library" ? "Awaiting copy" : "Full"}</small>
                  )}
                  {act(r, "decline", "Decline")}
                </>
              ) : (
                act(r, "cancel", "Cancel request")
              ))}
            {staff &&
              kind === "Library" &&
              r.status === "Closed" &&
              r.fine > 0 &&
              !r.fineInvoice &&
              act(r, "fine", "Post fine to finance")}
            {staff && r.status === "Active" && (
              <>
                {(kind !== "Library" || (r.due >= list.data.today && r.waiting <= r.free)) &&
                  act(r, "renew", "Extend date")}
                {act(r, "close", service.close)}
              </>
            )}
          </div>
        ),
      };
  return (
    <>
      <div className="campus-toolbar">
        <div className="campus-toggle">
          {["catalog", "activity"].map((v) => (
            <button
              key={v}
              aria-pressed={view === v}
              onClick={() => {
                if (view !== v) switchView();
              }}
            >
              {v === "catalog" ? "Catalog" : service.activity + " & requests"}
            </button>
          ))}
        </div>
        {kind === "Library" && <Library staff={staff} />}
        {staff && inventory && kind !== "Library" && (
          <Button busy={exporting} disabled={!list.data?.total} onClick={exportReport}>
            Occupancy CSV
          </Button>
        )}
        {staff && inventory && (
          <Button onClick={() => open({ action: "create", title: "Add " + service.item })}>
            <Plus size={16} /> Add {service.item}
          </Button>
        )}
      </div>
      {staff && inventory && kind !== "Transport" && (
        <Station beds={kind === "Hostel"} refresh={list.reload} />
      )}
      {error && <p role="alert">{error}</p>}
      <Card>
        {inventory && kind === "Library" && (
          <div className="flex flex-wrap gap-3">
            <label>
              Search in
              <select onChange={(e) => list.change({ field: e.target.value || undefined })}>
                <option value="">All fields</option>
                {["name", "code", "author", "publisher", "subject", "isbn"].map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            <label>
              Match
              <select onChange={(e) => list.change({ match: e.target.value || undefined })}>
                <option value="">Exact phrase</option>
                <option value="All">All terms</option>
                <option value="Any">Any term</option>
              </select>
            </label>
            <button
              className="student-link"
              onClick={() => list.change({ sort: "createdAt", order: "desc" })}
            >
              New arrivals
            </button>
          </div>
        )}
        <Tools
          list={list}
          placeholder={
            inventory
              ? "Name, details or code"
              : staff
                ? "Student, email or resource"
                : "Name, details or code"
          }
          filters={
            inventory
              ? [
                  ...(kind === "Library" ? ["On shelf", "All loaned"] : ["Available", "Full"]),
                  ...(staff ? ["Archived"] : []),
                ]
              : [
                  "Pending",
                  ...(kind === "Library" ? [] : ["Transfers"]),
                  "Active",
                  "Overdue",
                  "Closed",
                  "Declined",
                  "Cancelled",
                ]
          }
          sorts={
            inventory
              ? {
                  name: "Name",
                  code: "Code",
                  capacity: service.capacity,
                  ...(kind === "Library" ? { createdAt: "Arrival date" } : {}),
                }
              : { createdAt: "Requested", status: "Status", due: "End date", unit: service.unit }
          }
        />
        <Records
          list={list}
          columns={columns}
          caption={kind + " · " + view}
          empty={
            inventory
              ? staff
                ? "Add a " + service.item + " with available capacity before assigning a student."
                : "Ask the campus office to add an available " + service.item + "."
              : "Open the catalog to request or assign a place. Only available units can be assigned."
          }
        />
      </Card>
      {dialog && (
        <Editor
          kind={kind}
          dialog={dialog}
          today={list.data?.today}
          close={() => open(null)}
          done={() => {
            open(null);
            if (["request", "assign", "transfer"].includes(dialog.action)) switchView();
            else list.reload();
          }}
        />
      )}
    </>
  );
}
export default function Campus() {
  const [params] = useSearchParams();
  const [kind, setKind] = useState(
      ["Hostel", "Transport"].includes(params.get("kind")) ? params.get("kind") : "Library",
    ),
    [view, setView] = useState(
      ["activity", "loans"].includes(params.get("view")) ? "activity" : "catalog",
    );
  const { can } = useAuth();
  return (
    <section className="directory teaching campus">
      <h1>Campus services</h1>
      <nav className="campus-nav" aria-label="Services">
        {Object.entries(services).map(([key, s]) => (
          <button
            key={key}
            aria-pressed={kind === key}
            onClick={() => {
              setKind(key);
              setView("catalog");
            }}
          >
            {createElement(s.icon, { size: 20 })}
            {key}
          </button>
        ))}
      </nav>
      <p>
        {can("manage", "campus")
          ? "Manage availability, review requests and track overdue allocations."
          : services[kind].hint}
      </p>
      <Panel
        key={kind + view}
        kind={kind}
        view={view}
        switchView={() => setView(view === "catalog" ? "activity" : "catalog")}
      />
    </section>
  );
}
