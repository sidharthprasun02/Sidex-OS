import { z } from "zod";
import { roles } from "./permissions.js";
export const id = z.string().regex(/^[a-f0-9]{24}$/i, "Choose a valid record.");
const code = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9_-]{0,19}$/, "Use 1–20 letters, numbers, underscores or hyphens.");
const name = z
  .string()
  .trim()
  .min(2)
  .max(100)
  .regex(/^[^<>\p{Cc}]+$/u);
const term = z.number().int().min(1).max(16);
const cohort = { program: id, semester: term, section: code };
const person = {
  name,
  email: z.string().trim().toLowerCase().max(254).email(),
  role: z.enum(roles),
  department: id.nullable(),
  phone: z
    .string()
    .trim()
    .regex(/^(?:\+?[0-9 ()-]{7,19})?$/)
    .default(""),
  guardian: z.string().trim().max(100).default(""),
  designation: z.string().trim().max(100).default(""),
};
export const forms = {
  users: z
    .strictObject(person)
    .refine(
      (d) => !!d.department === ["faculty", "student", "hod"].includes(d.role),
      "Choose a department for academic accounts only.",
    ),
  departments: z.strictObject({ code, name }),
  programs: z.strictObject({ code, name, department: id, semesters: term }),
  courses: z.strictObject({
    batch: z.number().int().min(1900).max(2200),
    ...cohort,
    name,
    code,
    faculty: id,
    credits: z.number().int().min(1).max(12),
  }),
  enrollments: z.strictObject({
    ...cohort,
    student: id,
    batch: z.number().int().min(1900).max(2200),
    rollNumber: code,
  }),
};
export const searches = {
  users: ["name", "email", "role"],
  departments: ["name", "code"],
  programs: ["name", "code"],
  courses: ["name", "code", "section"],
  enrollments: ["rollNumber", "section", "erpNumber"],
};
const fields = {
  users: { role: z.enum(roles), active: z.enum(["true", "false"]) },
  departments: { code },
  programs: { semesters: z.coerce.number().int().min(1).max(16) },
  courses: { faculty: id, batch: z.coerce.number().int().min(1900).max(2200) },
  enrollments: { student: id, batch: z.coerce.number().int().min(1900).max(2200) },
};
export function queryFor(resource) {
  const cohort = ["courses", "enrollments"].includes(resource);
  const filters = { ...fields[resource] };
  if (resource !== "departments") filters.department = id;
  if (cohort)
    Object.assign(filters, {
      program: id,
      semester: z.coerce.number().int().min(1).max(16),
      section: code,
    });
  const keys = [
    ...searches[resource],
    "createdAt",
    ...(cohort ? ["semester"] : []),
    ...(resource === "enrollments" ? ["batch"] : []),
  ];
  return z
    .strictObject(filters)
    .partial()
    .extend({
      page: z.coerce.number().int().min(1).max(100000).default(1),
      size: z.coerce.number().int().min(1).max(50).default(10),
      sort: z.enum(keys).default(keys[0]),
      order: z.enum(["asc", "desc"]).default("asc"),
      q: z.string().trim().max(80).default(""),
    });
}
