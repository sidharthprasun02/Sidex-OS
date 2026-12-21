import { AsyncLocalStorage } from "node:async_hooks";
export const context = new AsyncLocalStorage();
export const policy = {
  internal: 30,
  external: 70,
  get attendanceMinimum() {
    return context.getStore()?.attendanceMinimum ?? 75;
  },
  bands: [
    [90, "O", 10],
    [80, "A+", 9],
    [70, "A", 8],
    [60, "B+", 7],
    [50, "B", 6],
    [45, "C", 5],
    [40, "P", 4],
    [0, "F", 0],
  ],
};
export function grade(record) {
  const internal = record?.internal ?? null,
    external = record?.external ?? null;
  if (internal === null || external === null)
    return { internal, external, total: null, letter: "Pending", points: null };
  const total = internal + external;
  const [, letter, points] = (record.scale?.bands || policy.bands).find(([min]) => total >= min);
  return { internal, external, total, letter, points };
}
export function average(records) {
  const graded = records.filter((row) => row.points !== null);
  const credits = graded.reduce((sum, row) => sum + row.credits, 0);
  const weight = (row) => (row.creditMode === "equal" ? 1 : row.credits);
  const divisor = graded.reduce((sum, row) => sum + weight(row), 0);
  const points = graded.reduce((sum, row) => sum + weight(row) * row.points, 0);
  return {
    gpa: divisor ? Number((points / divisor).toFixed(2)) : null,
    credits,
    pending: records.length - graded.length,
  };
}
export function attendanceSummary(counts = {}) {
  const present = counts.Present || 0,
    absent = counts.Absent || 0,
    excused = counts.Excused || 0;
  const held = present + absent;
  const ratio = held ? (present * 100) / held : null;
  return {
    present,
    absent,
    excused,
    held,
    percent: held ? Number(ratio.toFixed(2)) : null,
    low: held > 0 && ratio < policy.attendanceMinimum,
  };
}
