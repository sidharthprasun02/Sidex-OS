import { useState } from "react";
import { Modal, Input } from "../../components/ui";
import { forecast } from "./forecast";

export function guidance(row, min) {
  const { needed, allowance, percent } = forecast(row, min);
  if (percent === null) return "No classes recorded yet.";
  if (needed)
    return (
      "Attend the next " +
      needed +
      " " +
      (needed === 1 ? "class" : "classes") +
      " to reach " +
      min +
      "%."
    );
  return allowance
    ? "You can miss " +
        allowance +
        " more " +
        (allowance === 1 ? "class" : "classes") +
        " and stay at or above " +
        min +
        "%."
    : "Attend the next class to stay at or above " + min + "%.";
}
export default function Forecast({ course, minimum }) {
  const [open, setOpen] = useState(false),
    [attend, setAttend] = useState("5"),
    [miss, setMiss] = useState("0");
  const valid = [attend, miss].every((v) => /^\d{1,3}$/.test(v) && Number(v) <= 100);
  const projected = valid && forecast(course, minimum, Number(attend), Number(miss));
  return (
    <>
      <button className="student-link" onClick={() => setOpen(true)}>
        Forecast
      </button>
      {open && (
        <Modal title={"Attendance · " + course.code} onClose={() => setOpen(false)}>
          <p>
            {course.name} · {course.present} of {course.held} attended
          </p>
          <p>{guidance(course, minimum)}</p>
          <div className="student-grid">
            {[
              ["Classes to attend", attend, setAttend],
              ["Classes to miss", miss, setMiss],
            ].map(([label, value, set]) => (
              <Input
                key={label}
                type="number"
                min="0"
                max="100"
                label={label}
                value={value}
                onChange={(e) => set(e.target.value)}
              />
            ))}
          </div>
          <p role="status">
            {valid
              ? projected.percent === null
                ? "Add a class to see an estimate."
                : "Projected attendance " +
                  projected.percent +
                  "% · " +
                  (projected.needed ? "Below target" : "On target")
              : "Enter whole numbers from 0 to 100."}
          </p>
          <small>Estimate only. Excused classes are excluded. Your record stays unchanged.</small>
        </Modal>
      )}
    </>
  );
}
