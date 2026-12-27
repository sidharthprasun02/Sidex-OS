import test from "node:test";
import assert from "node:assert/strict";
import { admit, calendar, report, seating } from "../src/features/exams/files.js";
const e = {
  _id: "1234",
  code: "CS101",
  title: "Final, theory",
  date: "2026-12-15",
  start: "09:30",
  end: "11:30",
  seat: 35,
  rollNumber: "A102",
  room: "Block B",
  version: 2,
};
test("seating sheets omit grades and protect spreadsheet cells", async () => {
  const text = await seating({
    exam: e,
    items: [{ name: "=unsafe", seat: 1, rollNumber: "A1", internal: 23, request: "private" }],
  }).text();
  assert.ok(text.includes("'=unsafe"));
  assert.ok(text.includes("Signature"));
  assert.doesNotMatch(text, /private|Internal|23/);
});
test("calendar converts IST to UTC and escapes separators", async () => {
  const ics = await calendar(e).text();
  assert.ok((await calendar(e, "Timetable").text()).includes("//Timetable//EN"));
  assert.ok(ics.includes("DTSTART:20261215T040000Z"));
  assert.ok(ics.includes("DTEND:20261215T060000Z"));
  assert.ok(ics.includes("Final\\, theory"));
});
test("staff reports quote spreadsheet formulas and retain zero scores", async () => {
  const csv = await report({
    exam: e,
    items: [{ name: "=1+1", seat: 35, total: 0, internal: 0, external: 0 }],
  }).text();
  assert.ok(csv.includes("'=1+1"));
  assert.ok(csv.includes('"0","0","0"'));
});
test("admit card renders seat, roll number and exam times into a PDF", async () => {
  const text = [];
  globalThis.document = {
    createElement: () => ({
      getContext: () => ({
        fillRect() {},
        fillText(value) {
          text.push(value);
        },
      }),
      toBlob: (cb) => cb(new Blob(["mock"])),
    }),
  };
  try {
    const pdf = await admit(e, "Test Student");
    assert.equal(pdf.type, "application/pdf");
    assert.ok(
      text.includes("A102") &&
        text.includes("35") &&
        text.some((v) => v.includes("09:30 – 11:30 IST")),
    );
  } finally {
    delete globalThis.document;
  }
});
