export const balance = (row) => row.amount - row.paid - (row.aid || 0);
export const fields = {
  invoices: ["billed", "scholarships", "paid", "outstanding", "overdue"],
  receipts: ["gross", "reversed", "collected"],
  aging: ["outstanding"],
};
export const receiptBalance = (row, p) =>
  p.amount -
  (row.reversals || [])
    .filter((r) => r.payment === p._id && r.status === "Approved")
    .reduce((sum, r) => sum + r.amount, 0);
export function reportCSV(rows, mode) {
  const keys =
    mode === "receipts" && rows.length && rows[0].gross === undefined
      ? ["collected"]
      : fields[mode];
  const header = [
    mode === "aging" ? "Age" : mode === "invoices" ? "Due month" : "Posting month",
    "Count",
    ...keys.map((k) => k + " (INR)"),
  ].join(",");
  return [
    header,
    ...rows.map((row) =>
      [row._id, row.count, ...keys.map((k) => (row[k] / 100).toFixed(2))].join(","),
    ),
  ].join("\r\n");
}
