import { GraduationCap } from "lucide-react";
import { useEffect, useState, useRef } from "react";
import { Link, useLocation } from "react-router-dom";
import { Brand, Card, Button, Badge } from "../../components/ui";
import { api, message } from "../../api/http";
import "./registry.css";

export default function PublicOffice({ verify }) {
  const { hash } = useLocation();
  const [mode, set] = useState(verify ? "Verify" : "Apply");
  const [result, show] = useState(null),
    [busy, wait] = useState(!verify),
    [error, fail] = useState(""),
    [programs, load] = useState([]),
    [attempt, retry] = useState(0);
  const apply = mode === "Apply";
  useEffect(() => {
    show(null);
    fail("");
    if (!apply && !(verify && hash)) return;
    const c = new AbortController();
    wait(true);
    const request = apply
      ? api.get("/public/programs", { signal: c.signal })
      : api.post("/public/verify", { code: hash.slice(1) }, { signal: c.signal });
    request
      .then(({ data }) => {
        if (!c.signal.aborted) (apply ? load : show)(data.data);
      })
      .catch((e) => {
        if (!c.signal.aborted) fail(message(e));
      })
      .finally(() => {
        if (!c.signal.aborted) wait(false);
      });
    return () => c.abort();
  }, [apply, verify, hash, attempt]);
  const form = useRef(null);
  const offer = result?.offer;
  const date = (value) => new Date(value).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
  async function respond(accept) {
    if (
      busy ||
      (!accept && !window.confirm("Release this seat? A new offer will be needed to enrol."))
    )
      return;
    wait(true);
    fail("");
    try {
      const { data } = await api.post("/public/offer", {
        ...Object.fromEntries(new FormData(form.current)),
        reference: offer.reference,
        accept,
      });
      show((prev) =>
        prev?.offer?.reference === offer.reference ? { ...prev, offer: data.data.offer } : prev,
      );
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
    }
  }
  async function submit(e) {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.currentTarget));
    if (verify) values.code = values.code.trim().split("#").pop();
    wait(true);
    show(null);
    fail("");
    try {
      show((await api.post("/public/" + mode.toLowerCase(), values)).data.data);
    } catch (err) {
      fail(message(err));
    } finally {
      wait(false);
    }
  }
  return (
    <main className="office-public">
      <Brand />
      <h1>{verify ? "Verify a document" : "Admissions"}</h1>
      {!verify && (
        <div className="office-tabs">
          {["Apply", "Track"].map((m) => (
            <button key={m} disabled={busy} aria-pressed={mode === m} onClick={() => set(m)}>
              {m}
            </button>
          ))}
        </div>
      )}
      <Card>
        {apply && !programs.length ? (
          <section role="status">
            {busy ? (
              <p>Checking available programs…</p>
            ) : (
              <>
                <GraduationCap aria-hidden />
                <h2>{error ? "Programs unavailable" : "No programs listed"}</h2>
                <p>
                  {error
                    ? "Please try again shortly."
                    : "No programs are listed yet. Check back later or track an existing application."}
                </p>
                <button className="student-link" onClick={() => retry(attempt + 1)}>
                  Check again
                </button>
                <button type="button" className="student-link" onClick={() => set("Track")}>
                  Track existing application
                </button>
              </>
            )}
          </section>
        ) : result?.tracking ? (
          <section role="status">
            <h2>Application received</h2>
            <p>
              Save this private code before leaving. You’ll need it with your email to track your
              application.
            </p>
            <input
              aria-label="Tracking code"
              readOnly
              value={result.tracking}
              onFocus={(e) => e.target.select()}
            />
            <p>
              <button onClick={() => set("Track")}>Track application</button>
            </p>
          </section>
        ) : (
          <form
            ref={form}
            key={mode + hash}
            onSubmit={submit}
            onChange={() => {
              show(null);
              fail("");
            }}
          >
            {verify ? (
              <label>
                Scan link or verification code
                <input required name="code" defaultValue={hash.slice(1)} maxLength={512} />
              </label>
            ) : (
              <>
                {apply && (
                  <label>
                    Full name
                    <input required name="name" autoComplete="name" minLength={2} maxLength={100} />
                  </label>
                )}
                <label>
                  Email
                  <input required type="email" autoComplete="email" name="email" maxLength={254} />
                </label>
                {apply ? (
                  <>
                    <label>
                      Program
                      <select name="program" required defaultValue="">
                        <option value="">Choose a program</option>
                        {programs.map((p) => (
                          <option key={p._id} value={p._id}>
                            {p.code} · {p.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Why are you interested?
                      <textarea name="statement" required minLength={10} maxLength={800} />
                    </label>
                    <p>
                      The admissions office will receive your details. Leave out identity numbers
                      and payment information.
                    </p>
                  </>
                ) : (
                  <label>
                    Private tracking code
                    <input name="tracking" required minLength={32} maxLength={32} />
                  </label>
                )}
              </>
            )}
            <Button busy={busy} disabled={apply && !programs.length}>
              {apply ? "Submit application" : verify ? "Check validity" : "Check status"}
            </Button>
          </form>
        )}
        {error && <p role="alert">{error}</p>}
        {result?.status && (
          <section role="status">
            <hr />
            <Badge>{result.status}</Badge>
            <h2>{result.subject}</h2>
            <p>{result.name}</p>
            {result.issued && (
              <p>
                Issued {result.issued} {result.due && " · Through " + result.due}
              </p>
            )}
            <p>{result.reply}</p>
            {offer && (
              <article className="office-document">
                <Brand />
                <h2>Admission offer</h2>
                <p>
                  {result.name} · {result.subject}
                </p>
                <p>
                  Batch {offer.batch} · Section {offer.section}
                </p>
                <p>Reference {offer.reference}</p>
                <p>Issued {date(offer.issued)} IST</p>
                <p>{offer.terms}</p>
                <p>Hold through {date(offer.expires)} IST</p>
                <strong>{offer.state}</strong>
                {["Reserved", "Accepted"].includes(offer.state) && (
                  <p>
                    Complete enrollment with finance before the hold expires. Acceptance alone does
                    not complete enrollment.
                  </p>
                )}
                {offer.state === "Reserved" && (
                  <div>
                    <Button disabled={busy} onClick={() => respond(true)}>
                      Accept offer
                    </Button>{" "}
                    <button disabled={busy} onClick={() => respond(false)}>
                      Release seat
                    </button>
                  </div>
                )}
                <button className="student-link" onClick={() => window.print()}>
                  Print offer
                </button>
              </article>
            )}
            {verify && (
              <p>
                Compare the displayed details with the original. Only the fields shown here are
                verified.
              </p>
            )}
          </section>
        )}
      </Card>
      <p>
        <Link to="/login">College sign-in</Link> ·{" "}
        <Link to={verify ? "/admissions" : "/verify"}>
          {verify ? "Admissions" : "Verify a document"}
        </Link>
      </p>
    </main>
  );
}
