import { csvFile } from "../desk/report.js";
export function occupancy({ day, items }) {
  return csvFile([
    [
      "As of IST",
      "Code",
      "Name",
      "Capacity",
      "Occupied",
      "Free",
      "Pending (including transfers)",
      "Transfers",
      "Archived",
    ],
    ...items.map((r) => [
      day,
      r.code,
      r.name,
      r.capacity,
      r.used,
      r.archived ? 0 : r.capacity - r.used,
      r.pending,
      r.transfers,
      r.archived ? "Yes" : "No",
    ]),
  ]);
}
export function parseStops(text) {
  return text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}
