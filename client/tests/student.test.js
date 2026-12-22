import test from "node:test";
import { monthsFor } from "../src/features/student/calendar.js";
test("calendar weights sessions, leaves gaps empty and handles leap days", () => {
  const months = monthsFor([
    { date: "2023-12-12", present: 0, absent: 0, excused: 2 },
    { date: "2024-02-01", present: 3, absent: 0, excused: 1 },
    { date: "2024-02-29", present: 0, absent: 1, excused: 0 },
  ]);
  assert.deepEqual(
    months.map((m) => m.rate),
    [null, null, 75],
  );
  assert.equal(months[2].offset, 3);
  assert.equal(months[2].length, 29);
  assert.deepEqual(monthsFor([]), []);
});
import { marksheet, idCard } from "../src/features/student/exports.js";
test("semester export includes all courses and ID requires only enrollment details", async () => {
  const rendered = [];
  globalThis.document = {
    createElement: () => ({
      getContext: () => ({
        fillRect() {},
        fillText(text) {
          rendered.push(text);
        },
      }),
      toBlob: (cb, type) => cb(new Blob(["mock image"], { type })),
    }),
  };
  try {
    const data = {
      name: "Demo Student",
      issued: "2026-12-14",
      enrollment: {
        rollNumber: "R101",
        batch: 2026,
        section: "A",
        semester: 1,
        program: { name: "Computer Science" },
      },
      policy: { internal: 30, external: 70 },
    };
    assert.equal((await idCard(data)).type, "image/png");
    assert.ok(rendered.includes("R101"));
    const rows = Array.from({ length: 13 }, (_, i) => ({
      code: "C" + i,
      name: "Course " + i,
      letter: "Pending",
      credits: 3,
    }));
    const pdf = await marksheet(
      data,
      { program: "CS", gpa: null },
      { semester: 1, gpa: null, credits: 0, pending: 13 },
      rows,
    );
    assert.match(await pdf.text(), /\/Count 2 /);
    assert.ok(rows.every((row) => rendered.includes(row.code)));
    assert.equal(rendered.filter((text) => text === "Pending").length, 13);
  } finally {
    delete globalThis.document;
  }
});
import assert from "node:assert/strict";
import { forecast, semesterPlan } from "../src/features/student/forecast.js";
test("semester projections use eligible sessions and exact policy boundaries", () => {
  const row = { present: 3, held: 4, excused: 2 };
  assert.deepEqual(semesterPlan(row, 75, 4), { required: 3, best: 87.5 });
  assert.deepEqual(semesterPlan(row, 80, 1), { required: 1, best: 80 });
  assert.equal(semesterPlan(row, 81, 1).required, null);
  assert.equal(forecast(row, 100).needed, null);
  assert.equal(forecast({ present: 4, held: 4 }, 100).needed, 0);
  assert.equal(semesterPlan({ present: 0, held: 0 }, 75, 0), null);
  for (const minimum of [0, 101, NaN, undefined]) {
    assert.equal(semesterPlan(row, minimum, 4), null);
    assert.equal(forecast(row, minimum).allowance, null);
  }
});
import { pagesToPdf } from "../src/features/student/pdf.js";
test("attendance handles no history, exact limits and recovery", () => {
  assert.equal(forecast({ present: 0, held: 0 }, 75).percent, null);
  assert.equal(forecast({ present: 3, held: 4 }, 75).allowance, 0);
  assert.equal(forecast({ present: 3, held: 4 }, 75, 0, 1).needed, 3);
  assert.equal(forecast({ present: 3, held: 4 }, 75, 3, 1).percent, 75);
  assert.equal(forecast({ present: 8, held: 8 }, 75).allowance, 2);
  assert.equal(forecast({ present: 1, held: 3 }, 80).needed, 7);
});
test("PDF byte offsets are valid across multiple binary pages", async () => {
  const image = Uint8Array.of(255, 216, 0, 1, 255, 217);
  const file = pagesToPdf([image, image]);
  const bytes = new TextDecoder("latin1").decode(await file.arrayBuffer());
  assert.match(bytes, /\/Count 2 /);
  const start = Number(bytes.split("startxref\n")[1].split("\n")[0]);
  const lines = bytes.slice(start).split("\n");
  assert.equal(lines[0], "xref");
  for (let i = 1; i <= 8; i++)
    assert.ok(bytes.slice(Number(lines[i + 2].slice(0, 10))).startsWith(i + " 0 obj"));
});
