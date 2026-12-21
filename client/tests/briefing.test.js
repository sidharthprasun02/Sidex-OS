import test from "node:test";
import assert from "node:assert/strict";
import { priorities } from "../src/components/layout/priorities.js";
test("Prioritize important unread items and retain read deadlines", () => {
  const day = "2026-06-01",
    today = { date: day, kind: "Exam", read: true },
    next = { ...today, date: "2026-06-02" },
    notice = { kind: "Notice", date: day, important: true };
  assert.deepEqual(priorities([next, { ...notice, read: true }, today, notice], day), [
    notice,
    today,
    next,
  ]);
  assert.deepEqual(priorities([], day), []);
});
