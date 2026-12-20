import { Attendance } from "../models/Teaching.js";

const average = (values) => values.reduce((sum, v) => sum + v, 0) / values.length;
// Ordinary least squares over the latest eight reviewed submissions, ordered by submission.
export function fitScores(scores) {
  const y = scores.slice(-8),
    n = y.length;
  if (n < 5) return null;
  const center = (n - 1) / 2,
    mean = average(y);
  const slope =
    y.reduce((sum, v, i) => sum + (i - center) * (v - mean), 0) / ((n * (n * n - 1)) / 12);
  const residual = average(y.map((v, i) => Math.abs(v - mean - slope * (i - center))));
  return {
    n,
    slope: Number(slope.toFixed(1)),
    estimate: Math.round(Math.min(100, Math.max(0, mean + slope * (n - center)))),
    error: Math.round(residual),
  };
}
export function forecast(scores) {
  const recent = scores.slice(-3);
  const prediction = recent.length === 3 ? Math.round(average(recent)) : null;
  const delta =
    scores.length >= 6 ? Math.round(average(recent) - average(scores.slice(-6, -3))) : null;
  return { prediction, delta, recent: recent.map((n) => Math.round(n)) };
}
export function describe(rows) {
  const marks = rows
    .map((r) => r.total)
    .filter((n) => n != null)
    .sort((a, b) => a - b);
  const middle = Math.floor(marks.length / 2);
  const median = marks.length
    ? (marks[middle] + marks[Math.floor((marks.length - 1) / 2)]) / 2
    : null;
  const held = rows.reduce((sum, r) => sum + r.held, 0);
  const present = rows.reduce((sum, r) => sum + r.present, 0);
  return {
    median,
    passRate: marks.length
      ? Math.round((rows.filter((r) => r.points > 0).length * 100) / marks.length)
      : null,
    attendance: held ? Math.round((present * 100) / held) : null,
    overdue: rows.reduce((sum, r) => sum + r.overdue, 0),
    declining: rows.filter((r) => r.delta !== null && r.delta < 0).length,
  };
}
export async function attendanceTrend(course, students) {
  const days = await Attendance.aggregate([
    { $match: { course, student: { $in: students }, status: { $in: ["Present", "Absent"] } } },
    {
      $group: {
        _id: "$date",
        present: { $sum: { $cond: [{ $eq: ["$status", "Present"] }, 1, 0] } },
        held: { $sum: 1 },
      },
    },
    { $sort: { _id: -1 } },
    { $limit: 12 },
  ]);
  return days.reverse().map((r) => ({
    date: r._id,
    value: Math.round((100 * r.present) / r.held),
    present: r.present,
    held: r.held,
  }));
}
