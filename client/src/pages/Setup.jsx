import { refreshBrand } from "../hooks/branding";
import { useState, useEffect, useRef, useCallback } from "react";
import { Link } from "react-router-dom";
import { CheckCircle, Circle, SkipForward } from "lucide-react";
import { api, message } from "../api/http";
import { Card, Button } from "../components/ui";
import "./setup.css";

const steps = [
  ["profile", "Institution profile", "Enter the institution name and a short code."],
  [
    "session",
    "Academic session",
    "Create a session with start and end dates.",
    "administration",
    ["profile"],
  ],
  [
    "departments",
    "Departments",
    "Add the departments that own your programs.",
    "departments",
    ["profile"],
  ],
  [
    "programs",
    "Programs",
    "Set a department and semester count for each program.",
    "programs",
    ["departments"],
  ],
  [
    "faculty",
    "Faculty accounts",
    "Create an enabled faculty account in the teaching department.",
    "users",
    ["departments"],
  ],
  [
    "courses",
    "Courses and subjects",
    "Assign each subject to a program, class and faculty member.",
    "courses",
    ["faculty", "programs"],
  ],
  [
    "students",
    "Student import",
    "Import a roster from an academic session or add individual student accounts.",
    "administration",
    ["programs", "session"],
  ],
  [
    "enrollment",
    "Enrollment",
    "Match the program, semester, batch and section to your courses.",
    "enrollments",
    ["students", "programs"],
  ],
  ["timetable", "Timetable", "Schedule a weekly class for a course.", "timetable", ["courses"]],
  [
    "fees",
    "Fee structure",
    "Save a reusable invoice template or skip if you are not billing yet.",
    "fees",
    ["students"],
  ],
  ["review", "Configuration review", "Check the records above and confirm the optional omissions."],
  [
    "launch",
    "Launch portal",
    "Mark setup complete. This keeps existing access and does not send invitations.",
  ],
];
export default function Setup() {
  const [data, set] = useState(null),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [expanded, expand] = useState(null),
    [notice, say] = useState("");
  const lock = useRef(false);
  const request = useCallback(async (change, signal, revision) => {
    if (lock.current) return;
    if (change) lock.current = true;
    wait(true);
    fail("");
    say("");
    try {
      const result = change
        ? await api.patch("/setup", { revision, change })
        : await api.get("/setup", { signal });
      if (!signal?.aborted) {
        set(result.data.data);
        if (change?.action === "profile") refreshBrand();
        if (change) say(change.action === "launch" ? "Portal setup complete." : "Progress saved.");
      }
    } catch (e) {
      if (!signal?.aborted) fail(message(e));
    } finally {
      if (!signal?.aborted) {
        wait(false);
        lock.current = false;
      }
    }
  }, []);
  const load = (change) => request(change, null, data?.revision);
  useEffect(() => {
    const c = new AbortController();
    request(null, c.signal);
    return () => c.abort();
  }, [request]);
  const refresh = (
    <button type="button" className="underline" disabled={busy} onClick={() => load()}>
      Refresh setup
    </button>
  );
  if (!data)
    return error ? (
      <p role="alert">
        {error} {refresh}
      </p>
    ) : (
      <p role="status">Checking institution setup…</p>
    );
  const { done, skipped } = data;
  const complete = (k) => done[k] || skipped.includes(k);
  const count = steps.filter(([k]) => complete(k)).length;
  const open = expanded ?? !done.launch;
  return (
    <Card>
      <section className="setup32" aria-label="Institution setup">
        <div className="flex justify-between gap-2 flex-wrap">
          <h2>{done.launch ? "Portal launched" : "Set up your institution"}</h2>
          <button className="underline" aria-expanded={open} onClick={() => expand(!open)}>
            {open ? "Collapse" : "View setup"}
          </button>
        </div>
        <label>
          {count} of 12 steps resolved <progress value={count} max="12" />
        </label>
        <p role="status">{notice}</p>
        {error && (
          <p role="alert">
            {error} {refresh}
          </p>
        )}
        {open && (
          <>
            <p>Progress follows saved records. Return here after each step. {refresh}</p>
            <ol>
              {steps.map(([k, title, help, path, deps = []], index) => {
                const missing = deps.find((dep) => !done[dep]);
                const Icon = done[k] ? CheckCircle : complete(k) ? SkipForward : Circle;
                return (
                  <li key={k} id={"setup-" + k}>
                    <Icon aria-hidden size={18} />
                    <div>
                      <strong>
                        {index + 1}. {title}
                      </strong>{" "}
                      ·{" "}
                      {done[k]
                        ? "Complete"
                        : complete(k)
                          ? "Skipped"
                          : missing
                            ? "Blocked"
                            : "To do"}
                      {!done[k] && <p>{help}</p>}
                      {k === "fees" && (
                        <FeeTemplate
                          key={JSON.stringify(data.fees)}
                          lines={data.fees || []}
                          busy={busy}
                          save={load}
                        />
                      )}
                      {k === "profile" && (
                        <details open={!done.profile}>
                          <summary>
                            {data.name || "Institution details"} {data.code}
                          </summary>
                          <form
                            key={data.name + "|" + data.code}
                            onSubmit={(e) => {
                              e.preventDefault();
                              load({
                                action: "profile",
                                ...Object.fromEntries(new FormData(e.currentTarget)),
                              });
                            }}
                          >
                            <label className="field">
                              Institution name
                              <input
                                name="name"
                                defaultValue={data.name}
                                required
                                minLength={2}
                                maxLength={100}
                              />
                            </label>
                            <label className="field">
                              Institution code
                              <input
                                name="code"
                                defaultValue={data.code}
                                required
                                pattern="[a-zA-Z0-9_\-]{2,20}"
                              />
                            </label>
                            <Button busy={busy}>Save profile</Button>
                          </form>
                        </details>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-3">
                      {path &&
                        (missing && !done[k] ? (
                          <a href={"#setup-" + missing}>
                            First complete {steps.find((s) => s[0] === missing)[1]}
                          </a>
                        ) : (
                          <Link
                            to={"/" + path}
                            state={
                              k === "faculty" ? { role: "faculty", create: !done[k] } : undefined
                            }
                          >
                            {done[k] ? "Manage" : "Continue"} {title.toLowerCase()} →
                          </Link>
                        ))}
                      {["timetable", "fees"].includes(k) && !done[k] && (
                        <button
                          disabled={busy}
                          onClick={() => load({ action: "skip", step: k, skip: !complete(k) })}
                        >
                          {complete(k) ? "Undo skip" : "Skip"}
                        </button>
                      )}
                      {["review", "launch"].includes(k) && !done[k] && (
                        <Button
                          disabled={busy || !(k === "review" ? data.ready : done.review)}
                          onClick={() => load({ action: k })}
                        >
                          {k === "review" ? "Confirm review" : "Launch portal"}
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </>
        )}
      </section>
    </Card>
  );
}

function FeeTemplate({ lines, save, busy }) {
  const [count, set] = useState(lines.length || 1);
  return (
    <details>
      <summary>{lines.length ? "Edit" : "Create"} fee template</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const values = new FormData(e.currentTarget);
          save({
            action: "fees",
            lines: values.getAll("label").map((label, i) => ({
              label,
              amount: Math.round(Number(values.getAll("amount")[i]) * 100),
            })),
          });
        }}
      >
        {Array.from({ length: count }, (_, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-2">
            <label className="field">
              Component {i + 1}
              <input name="label" required maxLength={64} defaultValue={lines[i]?.label} />
            </label>
            <label className="field">
              Amount (INR)
              <input
                name="amount"
                type="number"
                required
                min="0.01"
                step="0.01"
                max="10000000"
                defaultValue={lines[i] ? lines[i].amount / 100 : ""}
              />
            </label>
          </div>
        ))}
        {count < 12 && (
          <button type="button" onClick={() => set(count + 1)}>
            Add component
          </button>
        )}
        {count > 1 && (
          <button type="button" onClick={() => set(count - 1)}>
            Remove last component
          </button>
        )}
        <Button busy={busy}>Save template</Button>
      </form>
    </details>
  );
}
