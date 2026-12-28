import { useAcademicOptions } from "../../hooks/branding";
import { useState } from "react";
import { Button, Input, Modal } from "../../components/ui";
import { CoursePicker } from "../teaching/Controls";
import { api, message } from "../../api/http";
import { useAuth } from "../../hooks/useAuth";

export default function ExamDialog({ action, exam: e, candidate: c, title, close, done }) {
  const [course, setCourse] = useState(e?.course || ""),
    [busy, setBusy] = useState(false),
    [error, fail] = useState("");
  const options = useAcademicOptions();
  const { announce } = useAuth();
  const repeat = action === "supplement",
    scheduling = action === "schedule" || repeat,
    scoring = ["resolve", "score"].includes(action);
  async function save(event) {
    event.preventDefault();
    const payload = Object.fromEntries(new FormData(event.currentTarget));
    if (action === "release")
      payload.publishAt = payload.publishAt
        ? new Date(payload.publishAt + ":00+05:30").toISOString()
        : null;
    if (!payload.note) delete payload.note;
    if (action === "decide") payload.student = c._id;
    if (scheduling) {
      if (!payload.opens) delete payload.opens;
      if (!payload.closes) delete payload.closes;
      payload.requireClearance = !!payload.requireClearance;
      if (repeat) payload.source = e._id;
      else if (e?.source) {
        payload.source = e.source;
        payload.supplement = e._id;
      } else {
        payload.checkAttendance = !!payload.checkAttendance;
        if (payload.internalMax) payload.internalMax = Number(payload.internalMax);
        else delete payload.internalMax;
      }
      if (!payload.examType) delete payload.examType;
      if (!payload.invigilatorEmail) payload.invigilatorEmail = null;
      if (payload.start >= payload.end) return fail("End time must follow start time.");
      Object.assign(payload, { course, capacity: Number(payload.capacity) });
    }
    if (scoring)
      Object.assign(payload, {
        student: c._id,
        internal: Number(payload.internal),
        external: Number(payload.external),
      });
    if (action === "hold") Object.assign(payload, { student: c._id, held: !c.held });
    setBusy(true);
    fail("");
    try {
      await api.post(scheduling ? "/exams" : "/exams/" + e._id + "/" + action, {
        ...payload,
        version: repeat ? null : (e?.version ?? null),
      });
      announce("Examination updated");
      done();
    } catch (err) {
      fail(message(err));
      setBusy(false);
    }
  }
  const input = (label, name, type = "text", props = {}) => (
    <Input
      label={label}
      name={name}
      required
      type={type}
      defaultValue={(scoring ? c : e)?.[name] ?? ""}
      {...props}
    />
  );
  return (
    <Modal
      title={title}
      onClose={() => {
        if (!busy) close();
      }}
    >
      <form className="exam-form" onSubmit={save}>
        {e && (
          <p>
            {e.code} · {e.title}
          </p>
        )}
        {c && (
          <strong>
            {c.rollNumber} · {c.name}
          </strong>
        )}
        {scheduling && (
          <>
            {!e && <CoursePicker value={course} onChange={setCourse} />}
            {options && (
              <label className="field">
                Examination type
                <select name="examType" defaultValue={e?.examType || ""}>
                  {!e?.examType && <option value="">Unspecified</option>}
                  {[...new Set([...options.examTypes, e?.examType].filter(Boolean))].map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
            )}
            {!repeat && !e?.source && (
              <>
                {input("Internal maximum (optional)", "internalMax", "number", {
                  required: false,
                  min: 1,
                  max: 99,
                  defaultValue: e?.scale?.internal ?? "",
                })}
                <small>
                  External marks make up the rest of 100. Leave blank for the course policy.
                  Existing scores lock this split.
                </small>
                <label>
                  <input type="checkbox" name="checkAttendance" defaultChecked={!!e?.minimum} />{" "}
                  Check attendance minimum (individual review with registration dates)
                </label>
              </>
            )}
            <details>
              <summary>Paper registration and fee clearance</summary>
              <p>
                Enter both dates to require individual approval. Leave both blank for automatic
                seating. Applications lock schedule edits.
              </p>
              {input("Applications open · IST", "opens", "date", {
                required: false,
                defaultValue: repeat ? "" : e?.opens || "",
              })}
              {input("Applications close · IST", "closes", "date", {
                required: false,
                defaultValue: repeat ? "" : e?.closes || "",
              })}
              <label>
                <input
                  type="checkbox"
                  name="requireClearance"
                  defaultChecked={e?.requireClearance}
                />{" "}
                Require all invoice balances cleared before admission
              </label>
            </details>
            {input("Exam title", "title", "text", { maxLength: 90 })}
            {input("Exam date", "date", "date", repeat ? { defaultValue: "" } : {})}
            <div className="flex gap-3">
              {input("Start · IST", "start", "time")}
              {input("End · IST", "end", "time")}
            </div>
            {input("Room", "room", "text", { maxLength: 48 })}
            {input("Seat capacity", "capacity", "number", { min: 1, max: 2000 })}
            {input("Invigilator · faculty email (optional)", "invigilatorEmail", "email", {
              required: false,
              maxLength: 254,
            })}
            <small>
              Use an active faculty account in this department. Clear the email to remove a duty.
            </small>
            <p>
              {repeat || e?.source
                ? "Only registered backlog candidates are seated. Earlier results remain available until publication."
                : "Seats follow enrollment in roll number order. Saving hides course marks until publication. Refresh seating by editing the schedule."}
            </p>
          </>
        )}
        {scoring && (
          <>
            {input("Internal · out of " + (e?.scale?.internal ?? 30), "internal", "number", {
              min: 0,
              max: e?.scale?.internal ?? 30,
            })}
            {input("External · out of " + (e?.scale?.external ?? 70), "external", "number", {
              min: 0,
              max: e?.scale?.external ?? 70,
            })}
          </>
        )}
        {["approve", "return"].includes(action) &&
          input("Moderation note", "note", "text", {
            maxLength: 500,
            required: action === "return",
          })}
        {action === "release" && (
          <>
            {input("Publication time · IST", "publishAt", "datetime-local", {
              required: !e.publishAt,
              defaultValue: "",
            })}
            <small>
              Results become available on the first academic request at or after this time. Held
              results stay private. {e.publishAt && "Leave blank to cancel the scheduled release."}
            </small>
          </>
        )}
        {action === "apply" && (
          <p>Submit a registration for this paper. Your seat is confirmed after approval.</p>
        )}
        {action === "decide" && (
          <>
            <p>
              Attendance {c.attendance ?? "Unrecorded"} · Minimum {e.minimum ?? "Not required"}.
              Explain any attendance exemption in your decision.
            </p>
            <label>
              Decision
              <select name="decision">
                <option>Approved</option>
                <option>Detained</option>
              </select>
            </label>
            {input("Reason shared with student", "note", "text", { minLength: 8, maxLength: 300 })}
          </>
        )}
        {action === "backlog" && (
          <p>
            Register this failed attempt for the next supplementary examination. You can withdraw
            until a seat is assigned.
          </p>
        )}
        {action === "withdraw" && (
          <p>Remove this registration from the supplementary waiting list?</p>
        )}
        {action === "resolve" && <p>{c.request}</p>}
        {["resolve", "request"].includes(action) &&
          input(
            action === "request" ? "Reason for revaluation" : "Decision shared with student",
            "note",
            "text",
            { maxLength: 500, pattern: ".*\\S.*" },
          )}
        {action === "publish" && (
          <p>
            All students except those on hold will immediately see their grades and updated
            averages.
          </p>
        )}
        {action === "submit" && <p>Submitting locks marks for HOD review.</p>}
        {action === "cancel" && (
          <p>
            This removes the exam and all seat assignments. Only ungraded exams can be cancelled.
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
