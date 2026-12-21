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
  const scheduling = action === "schedule",
    scoring = ["resolve", "score"].includes(action);
  async function save(event) {
    event.preventDefault();
    const payload = Object.fromEntries(new FormData(event.currentTarget));
    if (scheduling) {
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
        version: e?.version ?? null,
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
            {input("Exam title", "title", "text", { maxLength: 90 })}
            {input("Exam date", "date", "date")}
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
              Saving assigns seats from current enrollment in roll number order. Existing marks for
              these students become private until publication. Edit the schedule to refresh seating.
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
