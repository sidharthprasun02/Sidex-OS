import test from "node:test";
import assert from "node:assert/strict";
import { performanceCSV, performancePDF } from "../src/features/academics/reports.js";
const data = {
  asOf: "2026-12-14",
  course: { code: "CS1", name: "Methods, I", section: "B", semester: 1, batch: 2026 },
  stats: { trend: [], tasks: 3, attendance: 80, median: 50, passRate: 100 },
  items: Array.from({ length: 13 }, (_, i) => ({
    name: "=Example",
    rollNumber: "R" + i,
    present: 4,
    held: 5,
    percent: 80,
    excused: 0,
    submitted: 3,
    reviewed: 3,
    coursework: 50,
    overdue: 0,
    total: null,
    letter: "Pending",
    recent: [100, 50, 0],
    prediction: 50,
    delta: null,
  })),
};
test("performance CSV exports all rows, preserves zero marks and escapes formulas", () => {
  const csv = performanceCSV(data);
  assert.equal(csv.split("\r\n").length, 14);
  assert.ok(csv.includes("'=Example"));
  assert.ok(csv.includes('"Methods, I"'));
  assert.ok(csv.includes('"100 / 50 / 0","50",""'));
});
test("PDF spans the filtered roster and renders the student's recent evidence", async () => {
  const values = [];
  globalThis.document = {
    createElement: () => ({
      getContext: () => ({
        fillText(v) {
          values.push(v);
        },
        fillRect() {},
      }),
      toBlob: (cb) => cb(new Blob(["mock"])),
    }),
  };
  try {
    const pdf = await performancePDF(data, false);
    assert.match(await pdf.text(), /\/Count 2 /);
    assert.ok(values.includes("R12"));
    const own = await performancePDF({ ...data, items: data.items.slice(0, 1) }, true);
    assert.equal(own.type, "application/pdf");
    assert.ok(values.some((v) => v.includes("100%   /   50%   /   0%")));
  } finally {
    delete globalThis.document;
  }
});
