import { sheet } from "../student/exports.js";
import { pagesToPdf } from "../student/pdf.js";

export function download(file, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = name;
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  a.click();
}
export async function admit(e, name) {
  const { line, label, rule, blob } = sheet(1754);
  line("Sidex OS   /   Examinations", 120, 38, 70, 1100, "#0071e3", 650);
  line(e.source ? "Backlog admit card" : "Regular admit card", 245, 72);
  line(e.title, 345, 48);
  rule(410);
  const entries = [
    ["STUDENT", name],
    ["ROLL NUMBER / ERP", [e.rollNumber, e.erpNumber].filter(Boolean).join(" · ")],
    ["COURSE", e.code + " · " + e.name],
    ["BATCH / SEMESTER / SECTION", e.group],
    ["DATE AND TIME", e.date + "   " + e.start + " – " + e.end + " IST"],
    ["ROOM", e.room],
    ["SEAT NUMBER", e.seat],
  ];
  entries.forEach(([key, value], i) => {
    label(key, 490 + i * 143);
    line(value, 550 + i * 143, 42);
  });
  rule(1470);
  label("Check the portal for timetable changes before the examination.", 1550);
  label("Exam reference   " + e._id + " · Version " + e.edition, 1630);
  const jpg = await blob("image/jpeg");
  return pagesToPdf([new Uint8Array(await jpg.arrayBuffer())]);
}
export function csv(rows) {
  const cell = (v) => {
    const value = String(v ?? "");
    return '"' + (/^[\s]*[=+@-]/.test(value) ? "'" : "") + value.replaceAll('"', '""') + '"';
  };
  return new Blob(["\uFEFF" + rows.map((row) => row.map(cell).join(",")).join("\r\n")], {
    type: "text/csv;charset=utf-8",
  });
}
export function seating({ exam: e, items }) {
  return csv([
    ["Course", "Exam", "Date", "Time IST", "Room", "Seat", "Roll", "Name", "Signature"],
    ...items.map((r) => [
      e.code,
      e.title,
      e.date,
      e.start + "-" + e.end,
      e.room,
      r.seat,
      r.rollNumber,
      r.name,
      "",
    ]),
  ]);
}
export function report({ exam: e, items }) {
  const rows = [
    [
      "Course",
      "Exam",
      "Date",
      "Time IST",
      "Room",
      "Seat",
      "Roll",
      "Name",
      "Phase",
      "Held",
      "Internal",
      "External",
      "Total",
      "Grade",
      "Review",
      "Original total",
    ],
    ...items.map((c) => [
      e.code,
      e.title,
      e.date,
      e.start + "-" + e.end,
      e.room,
      c.seat,
      c.rollNumber,
      c.name,
      e.phase,
      c.held ? "Yes" : "No",
      c.internal,
      c.external,
      c.total,
      c.letter,
      c.decision ? "Resolved" : c.request ? "Pending" : "",
      c.original,
    ]),
  ];
  return csv(rows);
}
export function calendar(e, area = "Exams") {
  const stamp = (date) =>
    date
      .toISOString()
      .replace(/[-:]/g, "")
      .replace(/\.\d+Z/, "Z");
  const time = (t) => stamp(new Date(e.date + "T" + t + ":00+05:30"));
  const escape = (s) => s.replace(/[\\;,]/g, (ch) => "\\" + ch).replace(/\r\n?|\n/g, "\\n");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Sidex OS//" + (area === "Timetable" ? "Timetable" : "Exams") + "//EN",
    "BEGIN:VEVENT",
    "UID:" + e._id + "@campus-os",
    "SEQUENCE:" + e.version,
    "DTSTAMP:" + stamp(new Date()),
    "DTSTART:" + time(e.start),
    "DTEND:" + time(e.end),
    "SUMMARY:" + escape(e.code + " · " + e.title),
    "LOCATION:" + escape(e.room),
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ];
  return new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" });
}
