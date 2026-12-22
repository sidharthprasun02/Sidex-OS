import { sheet } from "../student/exports.js";
import { pagesToPdf } from "../student/pdf.js";

export const percentage = (value) => (value == null ? "—" : value + "%");
export const change = (value) => (value == null ? "—" : (value > 0 ? "+" : "") + value + " pp");
const cell = (value) => {
  const raw = String(value ?? "");
  const safe = typeof value === "string" && /^\s*[=+@-]/.test(raw) ? "'" + raw : raw;
  return '"' + safe.replaceAll('"', '""') + '"';
};
export function performanceCSV({ items, course, asOf, stats }) {
  const rows = [
    [
      "As of IST",
      "Code",
      "Subject",
      "Batch",
      "Semester",
      "Section",
      "Roll",
      "Name",
      "Present",
      "Held",
      "Excused",
      "Attendance %",
      "Exam",
      "Grade",
      "Submitted",
      "Assigned",
      "Open",
      "Upcoming",
      "Exempt",
      "Late",
      "Past deadlines complete %",
      "Overdue",
      "Reviewed",
      "Coursework %",
      "Recent scores %",
      "Next assignment estimate %",
      "Change in percentage points",
    ],
  ];
  for (const r of items)
    rows.push([
      asOf,
      course.code,
      course.name,
      course.batch,
      course.semester,
      course.section,
      r.rollNumber,
      r.name,
      r.present,
      r.held,
      r.excused,
      r.percent,
      r.total,
      r.letter,
      r.submitted,
      stats.tasks - (r.exempt || 0),
      r.open,
      r.upcoming,
      r.exempt,
      r.late,
      r.progress,
      r.overdue,
      r.reviewed,
      r.coursework,
      r.recent.join(" / "),
      r.prediction,
      r.delta,
    ]);
  return "\uFEFF" + rows.map((row) => row.map(cell).join(",")).join("\r\n");
}
export async function performancePDF({ items, course, asOf, stats }, personal) {
  const pages = [],
    size = 12;
  for (let i = 0; i < items.length; i += size) {
    const { line, label, rule, blob } = sheet(1754);
    line("Sidex OS   /   Academic performance", 90, 32, 70, 1100, "#0071e3", 650);
    line(course.code + "   ·   " + course.name, 180, 52, 70, 1100, "#1d1d1f", 650);
    label(
      "Batch " +
        course.batch +
        "   /   Semester " +
        course.semester +
        "   /   Section " +
        course.section +
        "   /   " +
        asOf +
        " IST",
      235,
    );
    line(personal ? "My course summary" : "Selected students · " + items.length, 310, 34);
    label(
      personal
        ? "Attendance excludes excused sessions. Only released exam results are included."
        : "Full class   ·   Attendance " +
            percentage(stats.attendance) +
            "   ·   Pass rate " +
            percentage(stats.passRate) +
            "   ·   Median exam " +
            (stats.median ?? "—"),
      365,
    );
    const xs = [70, 435, 595, 720, 875, 1025],
      widths = [345, 145, 110, 145, 130, 140];
    ["Student", "Attendance", "Exam", "Coursework", "Overdue", "Estimate"].forEach((v, j) =>
      label(v, 445, xs[j], widths[j]),
    );
    rule(470);
    items.slice(i, i + size).forEach((r, n) => {
      const y = 515 + n * 80;
      line(r.name, y, 27, 70, 345);
      label(r.rollNumber, y + 30, 70, 345);
      [
        percentage(r.percent),
        r.total ?? "—",
        percentage(r.coursework),
        r.overdue,
        percentage(r.prediction),
      ].forEach((v, j) => line(v, y, 26, xs[j + 1], widths[j + 1]));
      label(r.present + "/" + r.held, y + 30, 435, 145);
      label(r.reviewed + " reviews", y + 30, 720, 145);
      label(change(r.delta), y + 30, 1025, 140);
      rule(y + 44);
    });
    if (personal) {
      const r = items[0];
      line("Coursework", 690, 36);
      line(
        r.submitted +
          " submitted, " +
          r.open +
          " open, " +
          r.overdue +
          " overdue, " +
          r.exempt +
          " exempt",
        755,
      );
      line(
        "Recent reviewed scores   ·   " + (r.recent.map(percentage).join("   /   ") || "—"),
        825,
      );
      line("Next assignment estimate   ·   " + percentage(r.prediction), 895);
      line("Attendance by class date", 1020, 36);
      stats.trend.forEach((day, j) =>
        label(
          day.date + "    " + day.present + "/" + day.held + "    " + percentage(day.value),
          1090 + (j % 6) * 54,
          70 + 550 * Math.floor(j / 6),
          515,
        ),
      );
    }
    label(
      "Estimate = mean of the latest three reviewed assignment percentages, in submission order.",
      1510,
    );
    label(
      "Change compares the previous three reviews in percentage points (pp). Estimates are unofficial.",
      1560,
    );
    label(
      "Confidential   /   Page " + (i / size + 1) + " of " + Math.ceil(items.length / size),
      1670,
    );
    pages.push(new Uint8Array(await (await blob("image/jpeg")).arrayBuffer()));
  }
  return pagesToPdf(pages);
}
