import test from "node:test";
import assert from "node:assert/strict";
import { occupancy, parseStops } from "../src/features/campus/occupancy.js";
test("pickup entries preserve time and location across line endings", () => {
  assert.deepEqual(parseStops(" 07:45 Central Station\r\n\n08:15 Gate 2 "), [
    "07:45 Central Station",
    "08:15 Gate 2",
  ]);
  assert.deepEqual(parseStops(""), []);
});
test("occupancy reports exclude identities and keep pending transfers out of occupied totals", async () => {
  const text = await occupancy({
    day: "2026-12-16",
    items: [
      { name: "=unsafe", student: "private", capacity: 10, used: 4, pending: 3, transfers: 1 },
    ],
  }).text();
  assert.ok(text.includes("'=unsafe"));
  assert.ok(text.includes('"10","4","6","3","1"'));
  assert.ok(!text.includes("private"));
});
