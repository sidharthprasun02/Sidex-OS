import test from "node:test";
import assert from "node:assert/strict";
import { balance, reportCSV, receiptBalance } from "../src/features/operations/finance.js";
test("only approved reversals reduce their original receipt", () => {
  const r = { payment: "p", amount: 125, status: "Approved" };
  assert.equal(
    receiptBalance(
      { reversals: [r, { ...r, status: "Pending" }, { ...r, payment: "q" }] },
      { _id: "p", amount: 300 },
    ),
    175,
  );
  assert.ok(
    reportCSV(
      [{ _id: "2026-12", count: 2, gross: 100, reversed: 250, collected: -150 }],
      "receipts",
    ).endsWith("1.00,2.50,-1.50"),
  );
  assert.ok(
    reportCSV([{ _id: "91+ days", count: 1, outstanding: 15001 }], "aging").endsWith(
      "91+ days,1,150.01",
    ),
  );
});
test("partial payments and aid reduce balances independently", () => {
  assert.equal(balance({ amount: 19999, paid: 99 }), 19900);
  assert.equal(balance({ amount: 19999, paid: 99, aid: 19900 }), 0);
});
test("finance exports paise as exact INR columns", () => {
  assert.equal(
    reportCSV([{ _id: "2026-09", collected: 10001, count: 3 }], "receipts"),
    "Posting month,Count,collected (INR)\r\n2026-09,3,100.01",
  );
  assert.ok(
    reportCSV(
      [
        {
          _id: "2026-09",
          count: 1,
          billed: 10200,
          paid: 8000,
          scholarships: 2000,
          outstanding: 200,
          overdue: 200,
        },
      ],
      "invoices",
    ).endsWith("102.00,20.00,80.00,2.00,2.00"),
  );
});

test("department CSV protects spreadsheet cells and keeps exact refund amounts", () => {
  const csv = reportCSV(
    [{ _id: "=A1, B", count: 2, gross: 10010, reversed: 105, refunds: 100, collected: 9905 }],
    "departments",
  );
  assert.ok(csv.includes('"\'=A1, B",2,100.10,1.05,1.00,99.05'));
});
