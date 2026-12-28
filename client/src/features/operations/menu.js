import { BookOpenCheck, ReceiptText, Megaphone, History } from "lucide-react";
export const opsMenu = [
  ["/assignments", "Assignments", BookOpenCheck, "assignments"],
  ["/fees", "Fees", ReceiptText, "fees"],
  ["/notices", "Notices", Megaphone, "notices"],
  ["/audit", "Audit log", History, "audit"],
];
export const options = {
  assignments: {
    filters: ["Upcoming", "Open", "Closed"],
    sorts: { due: "Deadline", title: "Title" },
    hint: "Classwork, submissions and feedback.",
  },
  fees: {
    filters: ["Paid", "Pending", "Overdue", "Pending cheques", "Transfers", "Scholarships"],
    sorts: { amount: "Amount", due: "Due date", title: "Fee" },
    hint: "Balances, transfer verification and scholarships. Filter by Transfers or Scholarships to find pending requests.",
  },
  notices: {
    filters: ["General", "Course", "Important"],
    sorts: { title: "Title" },
    hint: "Announcements for your campus and classes.",
  },
  audit: {
    filters: [
      "fees",
      "services",
      "questions",
      "registration",
      "terms",
      "administration",
      "exams",
      "campus",
      "careers",
      "family",
      "notifications",
      "assignments",
      "submissions",
      "notices",
      "departments",
      "courses",
      "users",
      "programs",
      "enrollments",
      "desk",
      "attendance",
      "marks",
      "timetable",
    ],
    sorts: { resource: "Area", name: "Person" },
    hint: "Changes to college records.",
  },
  submissions: {
    filters: [
      "Pending",
      "Reviewed",
      "Re-evaluation requested",
      "Resubmission required",
      "Late submitted",
    ],
    sorts: { score: "Score" },
  },
};
export const money = (n) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(n / 100);
export const date = (d) =>
  new Date(d).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
