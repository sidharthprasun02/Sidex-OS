import test from "node:test";
import assert from "node:assert/strict";
import { deskCSV, lectureCSV, departmentsCSV } from "../src/features/desk/report.js";
test("department totals count delivered cover once and separate uncovered time", async () => {
  const entry = { department: "CS", start: "09:30", end: "10:15", substitute: true };
  const text = await departmentsCSV([
    { ...entry, status: "Completed" },
    { ...entry, status: "Uncovered" },
    { ...entry, department: "ME", status: "Scheduled" },
  ]).text();
  assert.ok(text.includes('"CS","2","90","45","45","45"'));
  assert.ok(text.includes('"ME","1","45","0","45","0"'));
});
test("lecture exports separate cover from ownership and omit leave reasons", async () => {
  const csv = await lectureCSV([
    { teacher: "Original", instructor: "Cover", topic: "=SUM(1)", reason: "private" },
  ]).text();
  assert.ok(csv.includes('"Original","Cover"'));
  assert.ok(csv.includes("'=SUM"));
  assert.ok(!csv.includes("private"));
});
test("desk exports omit private notes, retain zero minutes and quote formulas", async () => {
  const student = { name: "=formula", reason: "private", note: "private", status: "Approved" };
  const leave = await deskCSV([student], false).text();
  assert.ok(leave.includes("'=formula"));
  assert.ok(!leave.includes("private"));
  const load = await deskCSV(
    [{ name: "Teacher", classes: ["A", "B"], minutes: 0, periods: 0 }],
    true,
  ).text();
  assert.ok(load.includes('"A, B","0","0"'));
});
