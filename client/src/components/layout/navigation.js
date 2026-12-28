const groups = [
  ["Overview", ["/", "/inbox", "/performance", "/insights"]],
  [
    "Academics",
    ["/administration", "/courses", "/timetable", "/attendance", "/assignments", "/desk"],
  ],
  ["Examinations", ["/exams", "/marks"]],
  ["Students", ["/registry", "/enrollments", "/documents", "/family"]],
  ["Faculty & HR", ["/institution", "/departments"]],
  ["Finance", ["/fees"]],
  ["Campus", ["/campus"]],
  ["Placements", ["/careers"]],
  ["Communication", ["/notices", "/support", "/services"]],
  ["Administration", ["/programs", "/users", "/audit", "/settings"]],
  ["Directory", []],
  ["Account", ["/profile", "/access"]],
];
const shortcuts = {
  student: ["/", "/timetable", "/attendance", "/assignments"],
  faculty: ["/", "/attendance", "/marks", "/timetable"],
  hod: ["/", "/timetable", "/performance", "/support"],
  parent: ["/family", "/notices", "/profile"],
  accountant: ["/", "/fees", "/registry", "/institution"],
};
const synonyms = {
  "/services": "hostel leave gate pass mentor exam query library receipt review",
  "/inbox": "email reminders notifications alerts",
  "/institution": "events alumni",
  "/registry": "scholarships",
  "/support": "feedback",
  "/campus": "library hostel transport bus book",
  "/desk": "qr id lectures substitute cover workload",
  "/fees": "payment receipt scholarship invoice",
  "/exams": "admit card exam seat",
  "/profile": "install mobile offline alerts",
  "/documents": "student id marksheet",
};
export function navigation(links, role, can) {
  const allowed = links.filter(
    ([path, , , key]) => can("read", key) && !(role === "parent" && path === "/"),
  );
  const grouped = groups
    .map(([title, paths]) => [
      title,
      allowed.filter(
        ([path]) =>
          paths.includes(path) ||
          (title === "Directory" && !groups.some(([, all]) => all.includes(path))),
      ),
    ])
    .filter(([, items]) => items.length);
  const quick = (shortcuts[role] || ["/", "/registry", "/institution", "/notices"])
    .map((path) => allowed.find(([url]) => url === path))
    .filter(Boolean);
  return { allowed, grouped, quick };
}
const tasks = {
  institution: {
    payroll: "payroll salary",
    payslips: "payslip",
    leave: "staff leave",
    assets: "assets inventory",
  },
  registry: { review: "admission applications", documents: "certificate" },
  support: {
    plan: "timetable builder",
    submit: "grievances",
    resolve: "grievances",
    report: "defaulters attendance",
  },
  desk: { checkin: "check in", report: "workload", apply: "leave", review: "leave" },
};
export function matches(links, query, can = () => false) {
  const terms = query.toLowerCase().trim().split(/\s+/);
  return links.filter(([path, label, , key]) => {
    const available = Object.entries(tasks[key] || {})
      .filter(([action]) => can(action, key))
      .map(([, words]) => words);
    const text = [label, path, synonyms[path], ...available].join(" ").toLowerCase();
    return terms.every((term) => text.includes(term));
  });
}
