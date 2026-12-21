import { test } from "node:test";
import assert from "node:assert/strict";
import { actions, classStatus, indiaClock } from "../src/pages/home.js";
import { permissions } from "../../server/config/permissions.js";
test("all dashboard shortcuts respect role access", () => {
  for (const [role, rights] of Object.entries(permissions)) {
    for (const target of actions[role])
      assert.ok(
        rights[target === "inbox" ? "notices" : target]?.includes("read"),
        role + " " + target,
      );
  }
});
test("schedule transitions follow IST and exclusive end times", () => {
  assert.deepEqual(indiaClock(Date.parse("2026-03-01T18:30Z")), {
    date: "2026-03-02",
    time: "00:00",
  });
  assert.deepEqual(
    ["08:59", "09:00", "10:00"].map((time) => classStatus("09:00", "10:00", time)),
    ["Upcoming", "In progress", "Finished"],
  );
});
import { enrollmentCount } from "../src/pages/home.js";
test("enrollment filters intersect numeric and text dimensions", () => {
  const rows = [
    { program: "CS", semester: 1, count: 3 },
    { program: "CS", semester: 2, count: 5 },
    { program: "EE", semester: 1, count: 2 },
  ];
  assert.equal(enrollmentCount(rows, {}), 10);
  assert.equal(enrollmentCount(rows, { program: "CS", semester: "1" }), 3);
  assert.equal(enrollmentCount(rows, { program: "EE", semester: "2" }), 0);
});
