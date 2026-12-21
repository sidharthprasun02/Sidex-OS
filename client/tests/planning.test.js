import test from "node:test";
import assert from "node:assert/strict";
import { grades, signals, targetScore } from "../src/features/academics/planning.js";
import { policy } from "../../server/config/grading.js";
test("grade planner matches institutional bands and caps", () => {
  assert.deepEqual(
    grades,
    policy.bands
      .slice(0, -1)
      .reverse()
      .map(([min, name]) => [name, min]),
  );
  assert.deepEqual(targetScore("20", 90), { required: 70, possible: true, maximum: 90 });
  assert.equal(targetScore("19", 90).possible, false);
  assert.equal(targetScore("0", 40).required, 40);
  assert.equal(targetScore("30", 40).required, 10);
  for (const invalid of ["", "-1", "31", "3.5"]) assert.equal(targetScore(invalid, 70), null);
});
test("pending marks and empty attendance create no warnings", () => {
  assert.deepEqual(signals({ held: 0, present: 0, points: null, delta: null }, 75), []);
});
test("distinguish exact threshold from low attendance", () => {
  assert.equal(signals({ held: 4, present: 3 }, 75)[0][0], "Attendance at risk");
  assert.equal(signals({ held: 4, present: 4 }, 75).length, 0);
  const notes = signals({ held: 4, present: 2, points: 0, overdue: 2, delta: -9 }, 75);
  assert.equal(notes.length, 4);
  assert.match(notes[0][1], /next 4 classes/);
});
