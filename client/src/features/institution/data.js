export const labels = {
  report: "Executive overview",
  events: "Events",
  alumni: "Alumni directory",
  profile: "My alumni profile",
  moderate: "Profile review",
  leave: "My leave",
  review: "Leave review",
  payslips: "My payslips",
  payroll: "Payroll",
  assets: "Assets",
};
const salary = ["basic", "allowance", "deduction"];
export const createForms = {
  payroll: ["Prepare payslip", "email", "month", ...salary],
  leave: ["Request leave", "start", "end", "reason"],
  events: ["Create event", "name", "venue", "date", "time", "capacity"],
  assets: ["Register asset", "tag", "name", "location", "cost"],
  profile: ["Submit alumni profile", "year", "headline", "bio"],
};
export const editSalary = ["Edit draft", ...salary];
export const fields = {
  email: ["Employee email", "email", 254],
  month: ["Pay month", "month"],
  basic: ["Basic pay (₹)", "cash"],
  allowance: ["Allowances (₹)", "cash"],
  deduction: ["Deductions (₹)", "cash"],
  reference: ["Payment reference", "text", 60, 3],
  start: ["From", "date"],
  end: ["Through", "date"],
  reason: ["Reason", "textarea", 240, 5],
  decision: ["Reply to employee", "textarea", 240],
  tag: ["Asset tag", "text", 40],
  name: ["Name", "text", 100],
  location: ["Location", "text", 100],
  cost: ["Purchase cost (₹)", "cash"],
  venue: ["Venue", "text", 100],
  date: ["Date", "date"],
  time: ["Start time (IST)", "time"],
  capacity: ["Seats", "number", 5000],
  year: ["Graduation year", "number", Number(new Date().getFullYear()), 1900],
  headline: ["Current role or area of work", "text", 120],
  bio: ["About you", "textarea", 350, 10],
};
export function values(form) {
  const result = {};
  for (const [key, value] of form) {
    const type = fields[key][1];
    result[key === "time" ? "start" : key] =
      type === "cash"
        ? Math.round(Number(value) * 100)
        : type === "number"
          ? Number(value)
          : value.trim();
  }
  return result;
}
const leave = ["Pending", "Approved", "Declined", "Cancelled"];
export const filters = {
  payroll: ["Draft", "Released", "Paid"],
  payslips: ["Released", "Paid"],
  assets: ["Available", "Assigned", "Maintenance", "Retired"],
  events: ["Scheduled", "Cancelled"],
  leave,
  review: leave,
  moderate: ["Pending", "Published", "Declined", "Hidden"],
};
export const sortKeys = {
  events: "date",
  assets: "tag",
  payslips: "month",
  payroll: "month",
  leave: "start",
  review: "start",
  alumni: "year",
  moderate: "year",
  profile: "createdAt",
};
export const metrics = {
  students: "Active students",
  employees: "Active employees",
  billed: "Fees billed",
  aid: "Scholarship credits",
  collected: "Fees collected",
  outstanding: "Outstanding fees",
  payroll: "Paid payroll for current pay month",
  assets: "Assets in service or maintenance",
  assigned: "Assigned assets",
  cost: "Asset purchase cost excluding retirements",
  leave: "Pending leave requests",
  events: "Events today and later",
  registrations: "Registrations for those events",
  alumni: "Published alumni profiles",
};
export const financial = ["billed", "aid", "collected", "outstanding", "payroll", "cost"];
export function rows(stats) {
  return Object.entries(metrics)
    .filter(([k]) => Object.hasOwn(stats, k))
    .map(([key, name]) => [
      name,
      financial.includes(key) ? (stats[key] / 100).toFixed(2) : stats[key],
      financial.includes(key) ? "INR" : "Count",
    ]);
}
