import { useState } from "react";
import { useAuth } from "../../hooks/useAuth";
import { Button } from "../../components/ui";
import { Records, Tools } from "../teaching/Controls";
import { useList } from "../teaching/data";
import { api, message } from "../../api/http";
export default function Registration() {
  const path = "/registry/registration",
    list = useList(path, { sort: "updatedAt", size: 10, order: "desc" });
  const { announce, can } = useAuth(),
    [busy, set] = useState(false),
    [error, fail] = useState("");
  const [linked, link] = useState(false);
  const target = list.data?.eligibility;
  const current = list.data?.items.find(
    (r) => r.term === target?.term && r.semester === target?.semester,
  );
  async function publish(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const { batch, sections, faculty, credits, ...data } = Object.fromEntries(new FormData(form));
    set(true);
    fail("");
    try {
      await api.post(path + "/elective", {
        ...data,
        teaching: linked
          ? {
              batch: Number(batch),
              sections: sections.split(",").map((s) => s.trim()),
              faculty,
              credits: Number(credits),
            }
          : undefined,
        capacity: Number(data.capacity),
        semester: Number(data.semester),
      });
      announce("Elective published");
      form.reset();
      link(false);
      list.reload();
    } catch (err) {
      fail(message(err));
    } finally {
      set(false);
    }
  }
  async function submit(e, r) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    set(true);
    fail("");
    try {
      if (r)
        await api.post(path + "/decision", {
          registration: r._id,
          version: r.__v,
          ...Object.fromEntries(data),
        });
      else
        await api.post(path, {
          version: current?.__v ?? null,
          address: data.get("address"),
          elective: data.get("elective") || undefined,
          courses: data.getAll("course"),
          term: target.term,
        });
      announce("Registration updated");
      list.reload();
    } catch (err) {
      fail(message(err));
    } finally {
      set(false);
    }
  }
  return (
    <details className="my-4">
      <summary>Semester registration</summary>
      {error && <p role="alert">{error}</p>}
      {can("review", "registry") && (
        <details>
          <summary>Offer a semester elective</summary>
          <form className="campus-form" onSubmit={publish}>
            <p>
              Optional seats are shared across sections. Submitting reserves one seat. A correction
              or rejection releases it. This does not change compulsory teaching registers.
            </p>
            {Object.entries({
              program: "Program code",
              session: "Session name",
              semester: "Semester",
              code: "Elective code",
              name: "Elective name",
              capacity: "Seats",
            }).map(([k, v]) => (
              <label key={k}>
                {v}
                <input
                  required
                  name={k}
                  type={["semester", "capacity"].includes(k) ? "number" : "text"}
                  min={1}
                  max={k === "semester" ? 30 : 5000}
                />
              </label>
            ))}
            <label>
              <input type="checkbox" checked={linked} onChange={(e) => link(e.target.checked)} />{" "}
              Create teaching groups
            </label>
            {linked && (
              <>
                <p>
                  Creates a course per section. Only approved students with an explicit matching
                  academic session join the register. Use a new code and schedule each group under
                  Timetable.
                </p>
                <label>
                  Admission batch
                  <input type="number" name="batch" min={1900} max={2200} required />
                </label>
                <label>
                  Sections separated by commas
                  <input name="sections" placeholder="A, B" required />
                </label>
                <label>
                  Instructor email
                  <input type="email" name="faculty" required />
                </label>
                <label>
                  Credits
                  <input type="number" min={1} max={12} name="credits" required />
                </label>
              </>
            )}
            <Button busy={busy}>Publish elective</Button>
          </form>
        </details>
      )}
      {target && (
        <>
          <p>
            {target.session} · Semester {target.semester} · {target.section}
          </p>
          {target.blockers.map((b) => (
            <p key={b}>{b}</p>
          ))}
          {!target.blockers.length && (!current || current.status === "Correction") && (
            <form className="grid gap-3" onSubmit={(e) => submit(e)}>
              <p>
                Confirm every required paper. Contact the office if your assigned subjects are
                incorrect.
              </p>
              {target.courses.map((c) => (
                <label key={c._id}>
                  <input required name="course" type="checkbox" value={c._id} /> {c.code} · {c.name}{" "}
                  · {c.credits} credits
                </label>
              ))}
              <label>
                Optional elective
                <select name="elective">
                  <option value="">No additional elective</option>
                  {list.data.electives.map((o) => (
                    <option key={o._id} value={o._id} disabled={o.available <= 0}>
                      {o.code} · {o.name} ({o.available} seats left)
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Verified correspondence address
                <textarea
                  name="address"
                  defaultValue={current?.address}
                  required
                  minLength={8}
                  maxLength={300}
                />
              </label>
              <Button busy={busy}>Submit semester registration</Button>
            </form>
          )}
        </>
      )}
      <Tools
        list={list}
        disabled={busy}
        placeholder="Roll, ERP or session"
        sorts={{ updatedAt: "Updated", status: "Status" }}
        filters={["Submitted", "Correction", "Approved", "Rejected"]}
      />
      <Records
        list={list}
        disabled={busy}
        caption="Semester requests"
        columns={{
          Student: (r) => (
            <>
              {r.student?.name} · {r.snapshot.rollNumber}
              <p>
                {r.snapshot.session} · Semester {r.semester}
              </p>
            </>
          ),
          Details: (r) => (
            <details>
              <summary>{r.status}</summary>
              <p>{r.address}</p>
              {r.snapshot.elective && (
                <p>
                  {r.allocatedElective ? "Original elective" : "Elective"} ·{" "}
                  {r.snapshot.elective.code} · {r.snapshot.elective.name}
                </p>
              )}
              {r.allocatedElective && (
                <p>
                  Transferred elective · {r.allocatedElective.code} · {r.allocatedElective.name}
                </p>
              )}
              <p>{r.snapshot.courses.map((c) => c.code).join(", ")}</p>
              {r.history.map((h, i) => (
                <p key={i}>
                  {h.status} ·{" "}
                  {new Date(h.at).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}{" "}
                  {h.reason}
                </p>
              ))}
            </details>
          ),
          ...(can("review", "registry")
            ? {
                Review: (r) =>
                  r.status === "Submitted" && (
                    <form className="grid gap-2" onSubmit={(e) => submit(e, r)}>
                      <label>
                        Decision
                        <select name="status">
                          <option>Correction</option>
                          <option>Approved</option>
                          <option>Rejected</option>
                        </select>
                      </label>
                      <label>
                        Reason
                        <input name="reason" required minLength={5} maxLength={300} />
                      </label>
                      <Button busy={busy}>Record decision</Button>
                    </form>
                  ),
              }
            : {}),
        }}
      />
    </details>
  );
}
