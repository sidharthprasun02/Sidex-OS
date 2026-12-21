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
