import test from "node:test";
import assert from "node:assert/strict";
import { values, rows } from "../src/features/institution/data.js";
test("pay inputs convert rupees to paise without losing zero values", () => {
  assert.deepEqual(
    values([
      ["basic", "23000.09"],
      ["deduction", "0"],
      ["allowance", "50.21"],
    ]),
    { basic: 2300009, deduction: 0, allowance: 5021 },
  );
});
test("office report omits unavailable payroll and separates currency from counts", () => {
  assert.deepEqual(rows({ employees: 2, collected: 10001 }), [
    ["Active employees", 2, "Count"],
    ["Fees collected", "100.01", "INR"],
  ]);
  assert.deepEqual(
    values([
      ["time", "09:45"],
      ["capacity", "12"],
    ]),
    { start: "09:45", capacity: 12 },
  );
});
