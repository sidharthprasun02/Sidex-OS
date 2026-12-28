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
  const target = list.data?.eligibility;
  const current = list.data?.items.find(
    (r) => r.term === target?.term && r.semester === target?.semester,
  );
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
