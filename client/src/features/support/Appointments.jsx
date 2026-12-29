import { useState } from "react";
import { useAuth } from "../../hooks/useAuth";
import { useList, today } from "../teaching/data";
import { Tools, Records } from "../teaching/Controls";
import { Button } from "../../components/ui";
import { api, message } from "../../api/http";
export default function Appointments() {
  const { user, announce } = useAuth(),
    staff = user.role === "faculty";
  const list = useList("/support/appointments", { sort: "start", size: 10 });
  const [error, fail] = useState(""),
    [busy, wait] = useState(false);
  async function save(payload) {
    wait(true);
    fail("");
    try {
      await api.post(list.path, payload);
      list.reload();
      announce("Appointment updated");
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
    }
  }
  if (list.status === 403) return <p>No active counselling duty.</p>;
  return (
    <section className="grid gap-4">
      <h2>Private counselling appointments</h2>
      <p>
        30 minutes per appointment · India time. No session notes are stored here. Cancellations
        close the slot.
      </p>
      {staff && list.data && (
        <form
          className="record-form"
          onSubmit={(e) => {
            e.preventDefault();
            save({ action: "Publish", ...Object.fromEntries(new FormData(e.currentTarget)) });
          }}
        >
          <label>
            Date
            <input name="date" type="date" min={today()} required />
          </label>
          <label>
            Start time
            <input name="time" type="time" step="1800" required />
          </label>
          <Button busy={busy}>Publish slot</Button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      <Tools
        list={list}
        sorts={{ start: "Appointment date" }}
        filters={["Available", "Booked", "Cancelled", "Completed"]}
        placeholder="YYYY-MM-DD"
      />
      <Records
        list={list}
        caption="Private appointments"
        disabled={busy}
        columns={{
          Time: (r) => new Date(r.start).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }),
          [staff ? "Student" : "Counsellor"]: (r) => r.person || "—",
          Status: (r) => r.state,
          Actions: (r) =>
            r.actions.map((action) => (
              <button
                key={action}
                className="student-link"
                disabled={busy}
                onClick={() => save({ action, slot: r._id, version: r.version })}
              >
                {action}
              </button>
            )),
        }}
      />
    </section>
  );
}
