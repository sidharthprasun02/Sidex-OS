import { Users, Building2, BookOpen, GraduationCap, NotebookTabs } from "lucide-react";
import { roles } from "../../utils/roles";
import { z } from "zod";
const code = z
  .string()
  .trim()
  .regex(/^[a-z0-9][a-z0-9_-]{0,19}$/i, "Enter a code using letters, numbers, - or _.");
const ref = z.string().regex(/^[a-f0-9]{24}$/, "Choose a record.");
const name = z.string().trim().min(2).max(100);
const term = z.coerce.number().int().min(1).max(16);
const cohort = {
  program: ref,
  semester: term,
  section: code,
  batch: z.coerce.number().int().min(1900).max(2200),
};
const roleName = (r) => roles[r]?.[0] || r;
const dept = (r) => r.department?.name || "—";
export const registry = {
  users: {
    label: "People",
    single: "account",
    icon: Users,
    hint: "Manage college accounts and issue temporary passwords.",
    sort: ["name", "email", "role", "createdAt"],
    columns: {
      Name: (r) => r.name,
      Email: (r) => r.email,
      Role: (r) => roleName(r.role),
      Department: dept,
      Status: (r) => (!r.active ? "Disabled" : r.mustChangePassword ? "Invited" : "Active"),
    },
    schema: z
      .object({
        name,
        email: z.string().trim().email().max(254),
        role: z.enum(Object.keys(roles)),
        department: ref.nullable(),
        phone: z
          .string()
          .trim()
          .regex(/^(?:\+?[0-9 ()-]{7,19})?$/, "Check the phone number."),
        guardian: z.string().trim().max(100),
        designation: z.string().trim().max(100),
      })
      .refine((d) => !academic(d.role) || !!d.department, {
        message: "Choose a department.",
        path: ["department"],
      }),
  },
  departments: {
    label: "Departments",
    single: "department",
    icon: Building2,
    hint: "Organize programs and faculty by academic department.",
    sort: ["name", "code", "createdAt"],
    columns: { Department: (r) => r.name, Code: (r) => r.code },
    schema: z.object({ code, name }),
  },
  programs: {
    label: "Programs",
    single: "program",
    icon: GraduationCap,
    hint: "Set degree programs and their duration in semesters.",
    sort: ["name", "code", "createdAt"],
    columns: {
      Program: (r) => r.name,
      Code: (r) => r.code,
      Department: dept,
      Semesters: (r) => r.semesters,
    },
    schema: z.object({ name, code, department: ref, semesters: term }),
  },
  courses: {
    label: "Courses",
    single: "course",
    icon: BookOpen,
    hint: "Each course belongs to a program, batch, semester and section.",
    sort: ["name", "code", "semester", "section", "createdAt"],
    columns: {
      Course: (r) => r.name,
      Code: (r) => r.code,
      Program: (r) => r.program?.code,
      Batch: (r) => r.batch,
      "Semester / section": (r) => r.semester + " · " + r.section,
      Faculty: (r) => r.faculty?.name,
      Credits: (r) => r.credits,
    },
    schema: z.object({
      ...cohort,
      code,
      name,
      faculty: ref,
      credits: z.coerce.number().int().min(1).max(12),
    }),
  },
  enrollments: {
    label: "Enrollment",
    single: "enrollment",
    icon: NotebookTabs,
    hint: "The program, batch, semester and section determine a student’s current courses.",
    sort: ["rollNumber", "batch", "semester", "section", "createdAt"],
    columns: {
      Student: (r) => r.student?.name,
      "Roll number": (r) => r.rollNumber,
      Session: (r) => r.term?.name || "—",
      Program: (r) => r.program?.code,
      Batch: (r) => r.batch,
      Semester: (r) => r.semester,
      Section: (r) => r.section,
    },
    schema: z.object({
      ...cohort,
      student: ref,
      batch: z.coerce.number().int().min(1900).max(2200),
      rollNumber: code,
    }),
  },
};
export const academic = (role) => ["student", "faculty", "hod"].includes(role);
export const menu = Object.entries(registry).map(([key, item]) => [
  "/" + key,
  item.label,
  item.icon,
  key,
]);
export const title = (s) =>
  ({ createdAt: "Date created", rollNumber: "Roll number" })[s] || s[0].toUpperCase() + s.slice(1);
export function initial(row, user) {
  const role = row?.role || user.managedRoles?.[0];
  return {
    name: row?.name || "",
    email: row?.email || "",
    code: row?.code || "",
    role,
    department: row?.department?._id || (user.role === "hod" ? user.department : null),
    guardian: row?.profile?.guardian || "",
    designation: row?.profile?.designation || "",
    phone: row?.profile?.phone || "",
    semesters: row?.semesters ?? 8,
    semester: row?.semester ?? 1,
    section: row?.section || "A",
    program: row?.program?._id || "",
    faculty: row?.faculty?._id || "",
    student: row?.student?._id || "",
    credits: row?.credits ?? 3,
    batch: row?.batch ?? new Date().getFullYear(),
    rollNumber: row?.rollNumber || "",
  };
}
