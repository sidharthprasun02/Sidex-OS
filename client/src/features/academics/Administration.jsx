import { useState } from "react";
import { Link } from "react-router-dom";
import { Button, Card, Input, Badge } from "../../components/ui";
import { useAuth } from "../../hooks/useAuth";
import { api, message } from "../../api/http";
import { useList, today } from "../teaching/data";
import { Tools, Records } from "../teaching/Controls";
import { date } from "../operations/menu";
import "./academic.css";

function parse(text) {
  const rows = text
    .trim()
    .split(/\r?\n/)
    .filter((v) => v.trim())
    .map((line, i) => {
      const fields = [],
        separator = line.includes("\t") ? "\t" : ",";
      let quoted = false,
        value = "";
      for (let j = 0; j < line.length; j++) {
        const c = line[j];
        if (c === '"') {
          if (quoted && line[j + 1] === '"') {
            value += '"';
            j++;
          } else quoted = !quoted;
        } else if (!quoted && c === separator) {
          fields.push(value.trim());
          value = "";
        } else value += c;
      }
      fields.push(value.trim());
      if (quoted || fields.length !== 3 || fields.some((v) => !v))
        throw new Error("Check row " + (i + 1) + ". Enter name, email and roll number.");
      const [name, email, rollNumber] = fields;
      return { name, email, rollNumber };
    });
  if (rows[0]?.email.toLowerCase() === "email") rows.shift();
  if (!rows.length || rows.length > 25) throw new Error("Enter between 1 and 25 students.");
  return rows;
}
function savePrivate(rows) {
  const blob = new Blob([rows.map((r) => r.email + "  " + r.password).join("\n")], {
    type: "text/plain",
  });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "temporary-student-logins.txt";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
function Workflow({ term, mode, close }) {
  const { announce } = useAuth();
  const [csv, setCsv] = useState(""),
    [error, fail] = useState(""),
    [busy, setBusy] = useState(false),
    [review, setReview] = useState(null),
    [credentials, setCredentials] = useState(null);
  const importing = mode === "import",
    session = mode === "session";
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    fail("");
    setBusy(true);
    try {
      const raw = Object.fromEntries(new FormData(event.currentTarget));
      const data = review
        ? { ...review.input, confirm: review.digest }
        : session
          ? raw
          : {
              ...raw,
              semester: Number(raw.semester),
              batch: Number(raw.batch),
              term: term._id,
              ...(importing ? { rows: parse(csv) } : {}),
            };
      const result = (await api.post(session ? "/terms" : "/administration/" + mode, data)).data
        .data;
      if (result.digest) {
        setReview({ ...result, input: data });
        return;
      }
      if (result.credentials) {
        setCredentials(result.credentials);
        announce(result.saved + " students enrolled.");
        return;
      }
      announce(session ? "Academic session created." : result.saved + " students promoted.");
      close();
    } catch (e) {
      fail(e.isAxiosError ? message(e) : e.message);
    } finally {
      setBusy(false);
    }
  }
  if (credentials)
    return (
      <Card>
        <h2>Temporary student logins</h2>
        <p>
          These passwords appear once. Share each login only with its verified owner and remove your
          copy after handoff.
        </p>
        <ul className="review-list">
          {credentials.map((c) => (
            <li key={c.email}>
              {c.email} · <code>{c.password}</code>
            </li>
          ))}
        </ul>
        <div className="academic-actions">
          <Button onClick={() => savePrivate(credentials)}>Download privately</Button>
          <button onClick={close}>I saved the logins</button>
        </div>
      </Card>
    );
  return (
    <Card>
      <Badge>{term?.name || "Academic calendar"}</Badge>
      <h2>{session ? "New session" : importing ? "Import students" : "Promote a class"}</h2>
      <form onSubmit={submit}>
        <fieldset className="op-form" hidden={!!review} disabled={busy || !!review}>
          {session ? (
            <>
              <Input
                required
                name="name"
                label="Session name"
                placeholder="2026–27 · Spring"
                minLength={2}
                maxLength={100}
              />
              <div className="pair">
                <Input required name="start" label="Starts" type="date" />
                <Input required name="end" label="Ends" type="date" />
              </div>
              <p>Use one campus-wide session per teaching term. Dates cannot overlap.</p>
            </>
          ) : (
            <>
              <p>
                {importing
                  ? "New student accounts and enrollments take effect immediately."
                  : "Choose the current class. All listed students move up one semester immediately. Existing marks and attendance remain on their original courses."}
              </p>
              <div className="pair">
                <Input label="Program code" name="code" required maxLength={20} />
                <Input
                  label="Batch year"
                  name="batch"
                  type="number"
                  required
                  min={1900}
                  max={2200}
                />
                <Input
                  label="Current semester"
                  name="semester"
                  type="number"
                  required
                  min={1}
                  max={16}
                />
                <Input label="Section" name="section" required maxLength={20} />
              </div>
              {importing && (
                <>
                  <p>
                    Use three columns in order — name, email, roll number. Paste spreadsheet rows or
                    choose a CSV with up to 25 students.
                  </p>
                  <Input
                    type="file"
                    label="CSV file (optional)"
                    accept=".csv,text/csv"
                    onChange={async (e) => {
                      const file = e.target.files[0];
                      if (!file) return;
                      setCsv("");
                      fail("");
                      if (file.size > 10000) {
                        fail("Choose a CSV under 10 KB.");
                        return;
                      }
                      try {
                        setCsv(await file.text());
                      } catch {
                        fail("Could not read this file.");
                      }
                    }}
                  />
                  <label className="field">
                    Student rows
                    <textarea
                      required
                      value={csv}
                      onChange={(e) => setCsv(e.target.value)}
                      placeholder="Anita Rao,anita@example.edu,CS001"
                    />
                  </label>
                </>
              )}
            </>
          )}
        </fieldset>
        {review && (
          <>
            <h2>Review {review.items.length} students</h2>
            <p>
              {review.program} · {review.input.batch} · Section {review.input.section} · Semester{" "}
              {review.input.semester}
              {!importing && " → " + (review.input.semester + 1)}
            </p>
            <ul className="review-list">
              {review.items.map((r) => (
                <li key={r.rollNumber}>
                  {r.rollNumber} · {r.name} {r.email}
                </li>
              ))}
            </ul>
            <label>
              <input type="checkbox" required /> I have verified every listed student for this{" "}
              {importing ? "import" : "promotion"}.
            </label>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="academic-actions">
          <Button busy={busy}>
            {session
              ? "Create session"
              : review
                ? importing
                  ? "Create accounts"
                  : "Confirm promotion"
                : "Preview roster"}
          </Button>
          {review && (
            <button
              disabled={busy}
              type="button"
              onClick={() => {
                setReview(null);
                fail("");
              }}
            >
              Edit selection
            </button>
          )}
          <button type="button" disabled={busy} onClick={close}>
            Cancel
          </button>
        </div>
      </form>
    </Card>
  );
}
export default function Administration() {
  const [flow, set] = useState(null);
  const list = useList("/terms", { sort: "start", order: "desc" });
  const status = (t) => (t.start > today() ? "Upcoming" : t.end < today() ? "Ended" : "Current");
  return (
    <section className="ops academic">
      <h1>Academic office</h1>
      {flow ? (
        <Workflow
          {...flow}
          close={() => {
            set(null);
            list.reload();
          }}
        />
      ) : (
        <>
          <p>Manage the calendar and move students through their programs.</p>
          <div className="academic-actions">
            <Button onClick={() => set({ mode: "session" })}>New session</Button>
            <Link to="/users">Accounts →</Link>
            <Link to="/programs">Programs →</Link>
            <Link to="/enrollments">Enrollments →</Link>
          </div>
          <Card>
            <Tools
              list={list}
              sorts={{ start: "Start date", end: "End date", name: "Name" }}
              filters={["Current", "Upcoming", "Ended"]}
            />
            <Records
              list={list}
              caption="Academic sessions"
              empty="No matching sessions. Create a session to start importing students."
              columns={{
                Session: (r) => r.name,
                Dates: (r) => date(r.start) + " – " + date(r.end),
                Status: status,
                Actions: (r) => (
                  <div className="term-actions">
                    {status(r) !== "Ended" && (
                      <button onClick={() => set({ mode: "import", term: r })}>
                        Import students
                      </button>
                    )}
                    {status(r) === "Current" && (
                      <button onClick={() => set({ mode: "promote", term: r })}>
                        Promote class
                      </button>
                    )}
                  </div>
                ),
              }}
            />
          </Card>
        </>
      )}
    </section>
  );
}
