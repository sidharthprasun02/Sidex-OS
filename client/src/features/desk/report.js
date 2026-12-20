export function departmentsCSV(items) {
  const totals = new Map();
  const minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  for (const item of items) {
    const code = item.department || "Unassigned";
    const row = totals.get(code) || { periods: 0, planned: 0, taught: 0, cover: 0, gaps: 0 };
    const duration = minutes(item.end) - minutes(item.start);
    row.periods++;
    row.planned += duration;
    if (item.status === "Completed") row.taught += duration;
    if (item.status === "Uncovered") row.gaps += duration;
    else if (item.substitute) row.cover += duration;
    totals.set(code, row);
  }
  return csvFile([
    [
      "Department",
      "Periods",
      "Planned minutes",
      "Completed minutes",
      "Substitute minutes",
      "Uncovered minutes",
    ],
    ...[...totals]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([code, r]) => [code, r.periods, r.planned, r.taught, r.cover, r.gaps]),
  ]);
}
export function lectureCSV(items) {
  return csvFile([
    [
      "Department",
      "Course",
      "Section",
      "Date",
      "Start IST",
      "End IST",
      "Room",
      "Teacher",
      "Instructor",
      "Status",
      "Topic",
    ],
    ...items.map((r) => [
      r.department,
      r.code,
      r.section,
      r.date,
      r.start,
      r.end,
      r.room,
      r.teacher,
      r.instructor,
      r.status,
      r.topic,
    ]),
  ]);
}
export function deskCSV(items, workload) {
  const rows = workload
    ? [
        ["Faculty", "Classes", "Periods", "Weekly minutes", "Limit (hours)", "Status"],
        ...items.map((r) => [
          r.name,
          r.classes.join(", "),
          r.periods,
          r.minutes,
          r.hours,
          r.status,
        ]),
      ]
    : [
        ["Student", "From", "Through", "Status"],
        ...items.map((r) => [r.name, r.start, r.end, r.status]),
      ];
  return csvFile(rows);
}
export function csvFile(rows) {
  const quote = (v) => {
    const s = String(v ?? "");
    return '"' + (/^\s*[=+@-]/.test(s) ? "'" : "") + s.replaceAll('"', '""') + '"';
  };
  return new Blob([rows.map((row) => row.map(quote).join(",")).join("\r\n")], {
    type: "text/csv;charset=utf-8",
  });
}
