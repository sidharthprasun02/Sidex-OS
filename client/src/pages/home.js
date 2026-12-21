export const actions = {
  student: ["desk", "assignments", "documents", "insights"],
  faculty: ["attendance", "assignments", "marks", "desk"],
  hod: ["desk", "performance", "timetable", "courses"],
  admin: ["registry", "administration", "fees", "campus"],
  super_admin: ["users", "administration", "audit", "settings"],
  accountant: ["fees", "registry", "institution", "profile"],
  parent: ["notices", "inbox", "profile"],
};
export const focus = {
  student: ["Due work", "Outstanding", "Courses", "Pass rate"],
  faculty: ["Awaiting review", "Weekly periods", "Courses", "Pass rate"],
  hod: ["Courses", "Awaiting review", "Pass rate", "Notices"],
  super_admin: ["Unexpired sessions", "First login pending", "Enrollments", "Active faculty"],
  admin: ["Admissions to review", "Service requests", "Enrollments", "Outstanding"],
  accountant: ["Net today", "Collected", "Outstanding", "Scholarships"],
};
export function classStatus(start, end, time) {
  return time < start ? "Upcoming" : time < end ? "In progress" : "Finished";
}
export function indiaClock(now) {
  const stamp = new Date(now + 19800000).toISOString();
  return { date: stamp.slice(0, 10), time: stamp.slice(11, 16) };
}
