import test from "node:test";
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
import { forecast } from "../src/features/student/forecast.js";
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
