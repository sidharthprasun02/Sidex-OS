import { useState } from "react";
import { api, message } from "../../api/http";
import { useAuth } from "../../hooks/useAuth";
import { Button, Modal } from "../../components/ui";

export default function Intake() {
  const { user, announce } = useAuth();
  const [duty, choose] = useState("finance_enrolment");
  const manager = user.role === "super_admin";
  const [data, set] = useState(null),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [result, show] = useState(null),
    [offer, pick] = useState("");
  async function load(action, values) {
    if (busy) return;
    wait(true);
    fail("");
    try {
      if (action) {
        const response = await api.post("/university/" + action, values);
        show(response.data.data);
        announce("Saved.");
      }
      set((await api.get("/university")).data.data);
      return true;
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
    }
  }
  function form(action, title, fields) {
    return (
      <form
        className="record-form my-4"
        onSubmit={(e) => {
          e.preventDefault();
          const values = Object.fromEntries(new FormData(e.currentTarget));
          for (const k of ["capacity", "days"]) if (k in values) values[k] = Number(values[k]);
          if (action === "apex") {
            values.revision = Number(values.revision);
            values.grant = values.grant || null;
          }
          const form = e.currentTarget;
          load(action, values).then((saved) => {
            if (saved && action === "walk-in") form.reset();
          });
        }}
      >
        <h3>{title}</h3>
        {fields}
        <Button busy={busy}>{title}</Button>
      </form>
    );
  }
  const reason = (
    <label>
      Reason
      <input name="reason" required minLength={8} maxLength={300} />
    </label>
  );
  return (
    <>
      <button
        className="op-link"
        disabled={busy}
        onClick={() => {
          set({});
          load();
        }}
      >
        {manager ? "Duties and intake" : "Finance enrolment"}
      </button>
      {data && (
        <Modal
          title={manager ? "Department responsibilities" : "Finance enrolment"}
          onClose={() => {
            if (!busy) {
              set(null);
              show(null);
              pick("");
            }
          }}
        >
          {error && <p role="alert">{error}</p>}
          {busy && <p>Working…</p>}
          {result?.tracking && (
            <p role="status">
              Application sent for independent admissions review. Give the applicant this private
              tracking code once · <strong>{result.tracking}</strong>
            </p>
          )}
          {result?.erpNumber && (
            <div role="status">
              Enrolled · {result.erpNumber}
              {result.temporaryPassword && (
                <p>
                  Copy the temporary password now and hand it to the verified student securely. It
                  appears once. <strong>{result.temporaryPassword}</strong>
                </p>
              )}
            </div>
          )}
          {data.duties && (
            <>
              {manager && <p>{data.academicEscalation.join(" → ")}</p>}
              {manager && data.apex && (
                <>
                  <h3>Final academic authority</h3>
                  <p>
                    {data.apex.options.find((o) => o.id === data.apex.grant)?.name ||
                      "No active designation"}{" "}
                    · Revision {data.apex.revision}
                  </p>
                  <p>
                    Designation ends with the selected mandate. Existing privacy and approval rules
                    still apply.
                  </p>
                  {data.apex.options.map((o) => (
                    <p key={o.id}>
                      {o.name} · {o.role.replaceAll("_", " ")} · {o.mandate}
                      {o.id === data.apex.grant ? " · Final authority" : ""}
                    </p>
                  ))}
                  {data.apex.options.length > 0 &&
                    form(
                      "apex",
                      "Update final authority",
                      <>
                        <input type="hidden" name="revision" value={data.apex.revision} />
                        <label>
                          Leadership mandate
                          <select
                            key={data.apex.revision}
                            name="grant"
                            defaultValue={data.apex.grant || ""}
                          >
                            <option value="">Leave vacant</option>
                            {data.apex.options.map((o) => (
                              <option key={o.id} value={o.id}>
                                {o.name} · {o.role.replaceAll("_", " ")} · until{" "}
                                {new Date(o.expiry).toLocaleDateString()}
                              </option>
                            ))}
                          </select>
                        </label>
                        {reason}
                      </>,
                    )}
                </>
              )}
              {!data.duties.length && <p>No active assignments.</p>}
              {data.duties.map((d) => (
                <div key={d._id}>
                  <p>
                    {d.holder?.name} · {d.duty.replaceAll("_", " ")} ·{" "}
                    {d.department?.name || "Institution"} · until{" "}
                    {new Date(d.expiry).toLocaleString()}
                  </p>
                  {manager &&
                    form(
                      "revoke",
                      "Revoke duty",
                      <>
                        <input type="hidden" name="grant" value={d._id} />
                        {reason}
                      </>,
                    )}
                </div>
              ))}
              {manager && (
                <>
                  {form(
                    "grant",
                    "Assign duty",
                    <>
                      <label>
                        Staff email
                        <input name="email" type="email" required />
                      </label>
                      <label>
                        Duty
                        <select name="duty" value={duty} onChange={(e) => choose(e.target.value)}>
                          <option value="dean">Faculty · Dean review</option>
                          <option value="registrar">Office admin · Registrar review</option>
                          <option value="vice_chancellor">
                            Office admin · Vice Chancellor summary
                          </option>
                          <option value="chancellor">Office admin · Chancellor summary</option>
                          <option value="finance_enrolment">Accountant · enrolment</option>
                          <option value="appeals">Office admin · Confidential appeals</option>
                          <option value="counsellor">Faculty · Counselling appointments</option>
                          <option value="warden">Faculty · Hostel warden</option>
                          <option value="gate">Faculty · Hostel gate</option>
                          <option value="librarian">Faculty · Library requests</option>
                          <option value="acting_hod">Faculty · attendance overrides</option>
                        </select>
                      </label>
                      {["dean", "finance_enrolment", "acting_hod"].includes(duty) ? (
                        <label>
                          Department
                          <select name="department" required>
                            {data.departments.map((p) => (
                              <option key={p._id} value={p._id}>
                                {p.name}
                              </option>
                            ))}
                          </select>
                        </label>
                      ) : (
                        <p>Scope · Entire institution</p>
                      )}
                      <label>
                        Days
                        <input type="number" min="1" max="365" name="days" required />
                      </label>
                      {reason}
                    </>,
                  )}
                  {data.plans.length ? (
                    form(
                      "capacity",
                      "Open section intake",
                      <>
                        <label>
                          First semester fee plan
                          <select name="plan" required>
                            {data.plans.map((p) => (
                              <option key={p._id} value={p._id}>
                                {p.program?.code} · {p.batch} · {p.title}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Section
                          <input name="section" required maxLength={20} />
                        </label>
                        <label>
                          Seat limit
                          <input name="capacity" required min="1" max="5000" type="number" />
                        </label>
                      </>,
                    )
                  ) : (
                    <p>Create a first-semester fee plan to open an intake.</p>
                  )}
                </>
              )}
              {data.intakes?.length > 0 && (
                <details>
                  <summary>Register a walk-in applicant</summary>
                  <p>
                    Verify the evidence before submission. Admissions must offer a place before
                    finance can enrol the applicant. Submission does not reserve a seat.
                  </p>
                  {form(
                    "walk-in",
                    "Send for admissions review",
                    <>
                      <label>
                        Full name
                        <input name="name" required minLength={2} maxLength={100} />
                      </label>
                      <label>
                        Applicant email
                        <input type="email" name="email" required maxLength={254} />
                      </label>
                      <label>
                        First-semester intake
                        <select name="intake" required defaultValue="">
                          <option value="">Select intake</option>
                          {data.intakes
                            .filter((i) => i.plan)
                            .map((i) => (
                              <option key={i._id} value={i._id}>
                                {i.programCode} · {i.plan.title} · {i.plan.batch} · Section{" "}
                                {i.section}
                              </option>
                            ))}
                        </select>
                      </label>
                      <label>
                        Evidence reference
                        <input name="evidence" required minLength={8} maxLength={300} />
                      </label>
                      <label>
                        Application statement
                        <textarea name="statement" required minLength={10} maxLength={800} />
                      </label>
                    </>,
                  )}
                </details>
              )}
              {data.offers &&
                (data.offers.length ? (
                  form(
                    "enrol",
                    "Enrol and issue invoices",
                    <>
                      <label>
                        Accepted offer
                        <select
                          name="offer"
                          value={offer}
                          onChange={(e) => pick(e.target.value)}
                          required
                        >
                          <option value="">Choose offer</option>
                          {data.offers.map((o) => (
                            <option key={o._id} value={o._id}>
                              {o.name} · {o.subject}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Section and fees
                        <select name="intake" required key={offer}>
                          <option value="">Choose intake</option>
                          {data.intakes
                            .filter(
                              (i) =>
                                (!data.offers.find((o) => o._id === offer)?.offer?.intake ||
                                  data.offers.find((o) => o._id === offer).offer.intake ===
                                    i._id) &&
                                (!data.offers.find((o) => o._id === offer)?.walkIn?.intake ||
                                  data.offers.find((o) => o._id === offer).walkIn.intake ===
                                    i._id) &&
                                i.plan?.program ===
                                  data.offers.find((o) => o._id === offer)?.program,
                            )
                            .map((i) => (
                              <option key={i._id} value={i._id}>
                                {i.plan.batch} · {i.section} · {i.plan.title}
                              </option>
                            ))}
                        </select>
                      </label>
                      <label>
                        Class roll
                        <input name="rollNumber" required maxLength={20} />
                      </label>
                      <label>
                        Verified acceptance reference
                        <input name="evidence" required minLength={8} maxLength={300} />
                      </label>
                    </>,
                  )
                ) : (
                  <p>No outstanding offers for your departments.</p>
                ))}
            </>
          )}
        </Modal>
      )}
    </>
  );
}
