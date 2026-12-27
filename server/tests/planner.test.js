import { test, expect } from "@jest/globals";
import { generate, group } from "../services/planner.js";

const a = {
  _id: "a",
  faculty: "t",
  program: "p",
  batch: 2026,
  semester: 1,
  section: "A",
  code: "A1",
};
const b = { ...a, _id: "b", section: "B", code: "B1" };
const windows = [
  { start: "08:15", end: "09:45" },
  { start: "10:00", end: "11:30" },
];
const options = { days: [1, 2], windows };
test("room fit uses the smallest available room and respects closed days and cover", () => {
  const rooms = [
    { name: "Hall", capacity: 90 },
    { name: "Lab", capacity: 40, closed: [1] },
  ];
  const cover = [{ instructor: "t", day: 1, start: "08:00", end: "12:00" }];
  const result = generate([a], [], rooms, 1, cover, {
    ...options,
    sizes: new Map([[group(a), 40]]),
  });
  expect(result.items[0]).toMatchObject({ day: 2, room: "Lab", start: "08:15", end: "09:45" });
  expect(
    generate([a], [], rooms, 1, [], { ...options, sizes: new Map([[group(a), 91]]) }).unplaced[0],
  ).toContain("91 seats");
});
test("existing workload and actual period minutes constrain publication", () => {
  const fixed = [{ course: a, day: 1, ...windows[0], room: "R1" }];
  const plan = generate([b], fixed, ["R2"], 1, [], { ...options, limits: new Map([["t", 2]]) });
  expect(plan.items).toHaveLength(0);
  expect(plan.unplaced[0]).toContain("weekly teaching limit");
  expect(
    generate([b], fixed, ["R2"], 1, [], { ...options, days: [1], dailyLimit: 1 }).items,
  ).toHaveLength(0);
  expect(generate([b], fixed, ["R2"], 1, [], options).items[0].day).toBe(2);
  expect(fixed).toHaveLength(1);
});
test("simultaneous classes cannot share a section, teacher or room", () => {
  const one = { days: [1], windows: windows.slice(0, 1) };
  for (const other of [b, { ...a, _id: "c", faculty: "second" }]) {
    expect(generate([a, other], [], ["R1", "R2"], 1, [], one).unplaced).toHaveLength(1);
  }
  expect(generate([a, { ...b, faculty: "second" }], [], ["R1"], 1, [], one).unplaced).toHaveLength(
    1,
  );
});
