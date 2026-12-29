import OfferReview from "./OfferReview";
import Requests from "./Requests";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Card, Button, Badge } from "../../components/ui";
import { useAuth } from "../../hooks/useAuth";
import { api, message } from "../../api/http";
import { useList, today } from "../teaching/data";
import { Tools, Records } from "../teaching/Controls";
import { money } from "../operations/menu";
import { Document } from "./Document";
import "../desk/desk.css";

export default function Registry() {
  const { can } = useAuth();
  const tabs = {
    ...(can("review", "registry") ? { admissions: "Admissions" } : {}),
    ...(can("documents", "registry")
      ? { certificates: "Certificates", requests: "Document requests" }
      : {}),
    schemes: "Scholarships",
  };
  const [view, set] = useState(Object.keys(tabs)[0]);
  return (
    <div className="academic-desk">
      <h1>College records</h1>
      <nav aria-label="Records" className="desk-tabs">
        {Object.entries(tabs).map(([k, label]) => (
          <button key={k} aria-pressed={k === view} onClick={() => set(k)}>
            {label}
          </button>
        ))}
      </nav>
      {view === "requests" ? <Requests /> : <Panel view={view} key={view} title={tabs[view]} />}
    </div>
  );
}
function Panel({ view, title }) {
  const { can, announce } = useAuth();
  const cert = view === "certificates",
    admit = view === "admissions",
    manage = !admit && can(cert ? "issue" : "fund", "registry");
  const [doc, show] = useState(null),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  const list = useList("/registry", { view, sort: "createdAt", order: "desc", size: 10 });
  async function send(event, row) {
    event?.preventDefault();
    const form = event?.currentTarget;
    const values = form ? Object.fromEntries(new FormData(form)) : {};
    if (
      !form &&
      !window.confirm(
        cert
          ? "Revoke this certificate and invalidate its verification link?"
          : "Close this scholarship to new requests?",
      )
    )
      return;
    if (admit) values.version = row.__v;
    const assessment = admit && values.score !== undefined;
    if (assessment) values.score = Number(values.score);
    if (values.amount) values.amount = Math.round(Number(values.amount) * 100);
    wait(true);
    fail("");
    try {
      if (row)
        await api.patch(
          "/registry/" +
            view +
            "/" +
            row._id +
            "/" +
            (assessment ? "merit" : admit ? "review" : "close"),
          values,
        );
      else await api.post("/registry/" + view, values);
      form?.reset();
      list.reload();
      announce(
        assessment
          ? "Assessment saved"
          : admit
            ? "Decision saved"
            : row
              ? "Record updated"
              : "Record published",
      );
    } catch (err) {
      fail(message(err));
    } finally {
      wait(false);
    }
  }
  const columns = admit
    ? {
        Applicant: (r) => (
          <>
            <strong>{r.name}</strong>
            {r.rank != null && <p>Programme rank · {r.rank}</p>}
            {r.merit?.round && (
              <p>
                {r.merit.round} · {r.merit.score}/100 · {r.merit.reference}
              </p>
            )}
            {r.status === "Reviewing" && (
              <details>
                <summary>Record merit score</summary>
                <form className="registry-editor" onSubmit={(e) => send(e, r)}>
                  <label>
                    Round code
                    <input
                      name="round"
                      required
                      maxLength={32}
                      pattern="[a-zA-Z0-9_\-]+"
                      defaultValue={r.merit?.round}
                    />
                  </label>
                  <label>
                    Verified score out of 100
                    <input
                      name="score"
                      type="number"
                      min={0}
                      max={100}
                      step="0.01"
                      required
                      defaultValue={r.merit?.score}
                    />
                  </label>
                  <label>
                    Assessment reference
                    <input name="reference" minLength={8} maxLength={160} required />
                  </label>
                  <Button disabled={busy}>Save assessment</Button>
                </form>
              </details>
            )}
            <p>{r.email}</p>
            {r.subject}
            <p>{r.createdAt.slice(0, 10)}</p>
          </>
        ),
        Statement: (r) => (
          <>
            {r.walkIn?.intake && (
              <p>
                <strong>
                  Walk-in · {r.walkIn.batch} · Section {r.walkIn.section}
                </strong>
                <br />
                Evidence reference · {r.walkIn.evidence}
              </p>
            )}
            <p>{r.statement}</p>
          </>
        ),
        Decision: (r) => (
          <>
            <Badge>{r.status}</Badge>
            <p>{r.reply}</p>
            {!r.conversion?.student && r.status !== "Declined" && (
              <OfferReview key={r._id + r.__v} row={r} refresh={list.reload} />
            )}
            {["Submitted", "Reviewing"].includes(r.status) && (
              <form className="registry-editor" onSubmit={(e) => send(e, r)}>
                <label>
                  Decision
                  <select required name="status" defaultValue="">
                    <option value="">Choose</option>
                    {r.status === "Submitted" ? (
                      <option>Reviewing</option>
                    ) : (
                      <>
                        <option>Offered</option>
                        <option>Declined</option>
                      </>
                    )}
                  </select>
                </label>
                <label>
                  Reply to applicant
                  <textarea required minLength={5} maxLength={400} name="reply" />
                </label>
                <Button disabled={busy}>Save decision</Button>
              </form>
            )}
          </>
        ),
      }
    : {
        [cert ? "Certificate" : "Scheme"]: (r) => (
          <>
            <strong>{r.subject}</strong>
            <p>{cert ? r.name : money(r.amount) + " per invoice"}</p>
            <p>{r.description}</p>
          </>
        ),
        Status: (r) => (
          <>
            <Badge>{r.status}</Badge>
            <p>{cert ? "Issued " + r.issued : "Deadline " + r.deadline}</p>
          </>
        ),
        Actions: (r) => (
          <>
            {cert && r.status === "Valid" && (
              <Button onClick={() => show(r)}>View certificate</Button>
            )}
            {manage && ["Valid", "Open"].includes(r.status) && (
              <button disabled={busy} className="student-link" onClick={() => send(null, r)}>
                {cert ? "Revoke" : "Close scheme"}
              </button>
            )}
            {!cert && r.status === "Open" && can("request", "fees") && (
              <Link to="/fees">Apply through Fees</Link>
            )}
          </>
        ),
      };
  return (
    <Card>
      <h2>{title}</h2>
      {admit && (
        <p>
          Applicants can track your latest reply. Offers require separate enrollment by the finance
          desk. <Link to="/admissions">Public application form</Link>
        </p>
      )}
      {admit && (
        <>
          <form
            className="registry-editor"
            onSubmit={(e) => {
              e.preventDefault();
              list.change({
                round: new FormData(e.currentTarget).get("round"),
                filter: undefined,
                q: "",
              });
            }}
          >
            <label>
              Merit round
              <input
                name="round"
                required
                maxLength={32}
                pattern="[a-zA-Z0-9_\-]+"
                placeholder="Round code"
              />
            </label>
            <Button disabled={busy}>Show merit list</Button>
          </form>
          {list.params.round && (
            <p>
              Round {list.params.round} · Reviewing and offered candidates ranked within each
              programme. Equal scores share rank. Scores do not issue offers.{" "}
              <button
                className="student-link"
                onClick={() => list.change({ round: undefined, filter: undefined, q: "" })}
              >
                All applications
              </button>
            </p>
          )}
        </>
      )}
      {manage && (
        <details>
          <summary>{cert ? "Issue a certificate" : "Publish a scholarship"}</summary>
          <form className="registry-editor" onSubmit={(e) => send(e)}>
            {cert && (
              <label>
                Student email
                <input required name="email" type="email" maxLength={254} />
              </label>
            )}
            <label>
              {cert ? "Certificate title" : "Scheme name"}
              <input name="subject" required minLength={3} maxLength={cert ? 100 : 90} />
            </label>
            <label>
              {cert ? "Certificate text" : "Eligibility and instructions"}
              <textarea name="description" required minLength={cert ? 5 : 10} maxLength={500} />
            </label>
            {!cert && (
              <>
                <label>
                  Maximum per invoice (₹)
                  <input type="number" min=".01" max="10000000" step=".01" required name="amount" />
                </label>
                <label>
                  Application deadline
                  <input name="deadline" type="date" min={today()} required />
                </label>
              </>
            )}
            {cert && (
              <p>
                Anyone with the link can verify the student’s name, title, issue date and status.
                Keep sensitive information out of the title.
              </p>
            )}
            <Button busy={busy}>{cert ? "Issue" : "Publish"}</Button>
          </form>
        </details>
      )}
      {error && <p role="alert">{error}</p>}
      {!list.params.round && (
        <Tools
          list={list}
          disabled={busy}
          filters={
            admit
              ? ["Submitted", "Reviewing", "Offered", "Declined"]
              : cert
                ? ["Valid", "Revoked"]
                : ["Open", "Closed"]
          }
          sorts={{
            createdAt: "Date added",
            subject: admit ? "Program" : "Title",
            ...(view === "schemes"
              ? { amount: "Maximum", deadline: "Deadline" }
              : { name: "Name" }),
          }}
        />
      )}
      <Records list={list} caption={title} columns={columns} disabled={busy} />
      {doc && <Document row={doc} close={() => show(null)} />}
    </Card>
  );
}
