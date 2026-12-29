const read = ["read"];
const manage = ["read", "create", "update", "delete"];
const finance = [...manage, "review", "report", "reverse"];
const teach = ["read", "create", "update"];
const base = {
  profile: ["read", "update"],
  dashboard: read,
  notices: read,
  timetable: read,
  courses: read,
};
const academic = { ...base, attendance: read, marks: read, assignments: read };
const community = ["read", "clubs", "events", "alumni"];
const employee = [...community, "leave", "payslips"];
const office = {
  services: ["read", "finance"],
  institution: [...employee, "review", "assets", "organize", "moderate", "report"],
  registry: ["read", "review", "documents", "issue", "fund"],
  support: ["read", "report", "resolve", "summary"],
  desk: ["read", "verify", "review", "report", "capacity", "cover", "identity"],
  careers: ["read", "manage", "review"],
  family: ["read", "link", "revoke"],
  campus: ["read", "manage", "allocate"],
  exams: ["read", "schedule", "publish", "hold", "report"],
  administration: teach,
  performance: read,
  ...academic,
  users: manage,
  students: manage,
  faculty: manage,
  departments: manage,
  programs: manage,
  courses: manage,
  enrollments: manage,
  fees: [...finance, "authorizeReversal", "approveLetter"],
  notices: manage,
  audit: read,
};
export const academicEscalation = [
  "Faculty",
  "HOD",
  "Dean",
  "Registrar",
  "Vice Chancellor",
  "Chancellor",
];
export const delegatedDuties = {
  appeals: { base: "admin", institution: true, action: "appeals" },
  counsellor: { base: "faculty", institution: true, action: "appointments" },
  warden: { base: "faculty", institution: true, action: "leave" },
  gate: { base: "faculty", institution: true, action: "crossing" },
  librarian: { base: "faculty", institution: true, action: "archive" },
  dean: {
    base: "faculty",
    action: "reviewAttendance",
    mandate: "Review overrides in assigned departments",
  },
  registrar: {
    base: "admin",
    institution: true,
    action: "reviewAttendance",
    mandate: "Review academic record amendments across the institution",
  },
  vice_chancellor: {
    base: "admin",
    institution: true,
    action: "attendanceSummary",
    mandate: "Monitor institution-wide attendance interventions",
  },
  chancellor: {
    base: "admin",
    institution: true,
    action: "attendanceSummary",
    mandate: "Review institution-wide intervention counts",
  },
  finance_enrolment: { base: "accountant", action: "enrol" },
  acting_hod: { base: "faculty", action: "override" },
};
export const permissions = {
  super_admin: {
    ...office,
    institution: [...office.institution, "payroll", "release"],
    support: [...office.support, "plan"],
    desk: [...office.desk, "issue"],
    questions: ["read", "review"],
    exams: [...office.exams, "score", "submit", "approve", "resolve"],
    admins: manage,
    heads: manage,
    settings: ["read", "update"],
    timetable: manage,
    attendance: manage,
    marks: manage,
    assignments: manage,
  },
  admin: office,
  hod: {
    institution: [...employee, "review"],
    support: ["read", "report", "plan", "summary"],
    desk: ["read", "verify", "review", "report", "capacity", "cover"],
    questions: ["read", "review"],
    exams: ["read", "schedule", "approve", "resolve", "report"],
    performance: read,
    ...academic,
    users: manage,
    departments: read,
    programs: read,
    enrollments: ["read", "transfer"],
    faculty: manage,
    courses: manage,
    timetable: manage,
    attendance: ["read", "override", "review"],
    reports: read,
    students: read,
    notices: manage,
  },
  faculty: {
    services: ["read"],
    institution: [...employee, "verifyAchievement"],
    support: ["read", "report"],
    desk: ["read", "verify", "issue", "report", "complete"],
    questions: ["read", "create"],
    exams: ["read", "score", "submit", "report"],
    ...academic,
    performance: read,
    attendance: [...teach, "request"],
    marks: teach,
    assignments: manage,
    notices: manage,
  },
  student: {
    services: ["read", "request"],
    institution: [...community, "profile", "joinClub"],
    registry: ["read", "documents"],
    support: ["read", "submit"],
    desk: ["read", "apply", "card", "checkin"],
    insights: read,
    careers: ["read", "apply", "respond"],
    campus: ["read", "request"],
    questions: ["read"],
    exams: ["read", "request"],
    ...academic,
    documents: read,
    enrollments: read,
    fees: ["read", "request"],
    assignments: ["read", "submit"],
  },
  accountant: {
    services: ["read", "finance"],
    institution: [...employee, "payroll"],
    registry: ["read", "fund"],
    profile: base.profile,
    dashboard: read,
    fees: finance,
    students: read,
    notices: read,
  },
  parent: { profile: base.profile, dashboard: read, notices: read, family: read },
};
export const roles = Object.keys(permissions);
export const managedRoles = {
  super_admin: ["admin", "hod", "faculty", "student", "accountant", "parent"],
  admin: ["faculty", "student", "parent"],
  hod: ["faculty"],
};
export function can(role, resource, action) {
  const rules = permissions[role];
  return !!rules && Object.hasOwn(rules, resource) && rules[resource].includes(action);
}
