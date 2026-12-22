import { forecast } from "../student/forecast.js";

export const grades = [
  ["P", 40],
  ["C", 45],
  ["B", 50],
  ["B+", 60],
  ["A", 70],
  ["A+", 80],
  ["O", 90],
];
export function targetScore(internal, target) {
  if (!/^\d{1,2}$/.test(String(internal)) || Number(internal) > 30) return null;
  const required = target - Number(internal);
  return { required, possible: required <= 70, maximum: Number(internal) + 70 };
}
export function signals(row, minimum) {
  const { needed, allowance } = forecast(row, minimum);
  const notes = [];
  if (needed === null && allowance === 0)
    notes.push([
      "Low attendance",
      "A previous absence prevents reaching 100%. Review your attendance record.",
      "/attendance",
    ]);
  else if (needed)
    notes.push([
      "Low attendance",
      "Attend the next " +
        needed +
        " " +
        (needed === 1 ? "class" : "classes") +
        " to reach " +
        minimum +
        "%.",
      "/attendance",
    ]);
  else if (row.held && allowance === 0)
    notes.push([
      "Attendance at risk",
      "One absence would put you below " + minimum + "%. Check your next class.",
      "/timetable",
    ]);
  if (row.overdue > 0)
    notes.push([
      "Overdue work",
      row.overdue + " overdue. Ask your instructor about reopening the earliest deadline.",
      "/assignments",
    ]);
  if (row.points === 0)
    notes.push([
      "Failing",
      "Review your released exam with your instructor and practise the questions you missed.",
      "/marks",
    ]);
  if (row.delta < 0)
    notes.push([
      "Declining scores",
      "Your last three reviews averaged " +
        Math.abs(row.delta) +
        " percentage points lower than the previous three. Rework the lowest-scoring submission.",
      "/assignments",
    ]);
  return notes;
}
