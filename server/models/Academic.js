import { Pass } from "../services/passes.js";
import { BankItem } from "./Learning.js";
import { SectionMove } from "./SectionMove.js";
import { createHash } from "node:crypto";
import { tenantModel, current } from "../config/tenant.js";
import mongoose from "mongoose";
import { Duty, Intake } from "./Duty.js";
import { initInstitution } from "./Institution.js";
mongoose.set("transactionAsyncLocalStorage", true);
import { User } from "./User.js";
import { initTeaching } from "./Teaching.js";
import { initOperations } from "./Operations.js";
import { Company, Opening, Application } from "./Careers.js";
import { Visit, Booking, Facility, Allocation } from "./Campus.js";
import { Elective } from "./Registry.js";
import { ServiceCase } from "./ServiceCase.js";
import { Appointment, FollowUp, Release, PlannerTemplate, Feedback, Grievance } from "./Support.js";
import { Registration, DocumentRequest, Admission, Certificate, Scheme } from "./Registry.js";
const { Schema } = mongoose;
const ref = (model) => ({
  type: Schema.Types.ObjectId,
  ref: model,
  required: true,
  index: model !== "User",
});
const text = { type: String, trim: true, required: true, maxlength: 100 };
const code = { ...text, uppercase: true, maxlength: 20, match: /^[A-Z0-9][A-Z0-9_-]*$/ };
const term = { type: Number, required: true, min: 1, max: 16, validate: Number.isInteger };
// User ObjectIds survive roll, cohort and credential changes. Freeze the result on issue.
export function numberFor(student) {
  const digest = createHash("sha256")
    .update((current()?.tenant._id || "single") + ":" + String(student))
    .digest("hex")
    .slice(0, 24)
    .toUpperCase();
  return "SID-" + digest.match(/.{6}/g).join("-");
}
function model(name, fields, indexes = []) {
  const schema = new Schema(fields, { timestamps: true, strict: "throw" });
  for (const index of indexes) schema.index(index, { unique: true });
  if (name === "StudentIdentity") schema.index({ serial: 1 }, { unique: true, sparse: true });
  if (name === "Enrollment") {
    schema.index({ "sectionHistory.from": 1, program: 1, batch: 1, semester: 1 });
    schema.index({ erpNumber: 1 }, { unique: true, sparse: true });
    schema.pre("validate", function () {
      if (this.isNew && this.student) this.erpNumber = numberFor(this.student);
      if (!this.isNew && this.isModified("rollNumber"))
        this.previousRolls.addToSet(this.$locals.originalRoll);
    });
    schema.post("init", function (doc) {
      doc.$locals.originalRoll = doc.rollNumber;
    });
  }
  if (name === "Enrollment")
    schema.index({ program: 1, batch: 1, semester: 1, section: 1, rollNumber: 1 });
  if (name === "Course") schema.index({ faculty: 1, code: 1 });
  return tenantModel(name, schema, "erp_" + name.toLowerCase());
}
export const Department = model("Department", { name: text, code }, [{ code: 1 }, { name: 1 }]);
export const Program = model(
  "Program",
  { name: text, code, department: ref("Department"), semesters: term },
  [{ code: 1 }],
);
const cohort = {
  batch: { type: Number, min: 1900, max: 2200, required: true, validate: Number.isInteger },
  department: ref("Department"),
  program: ref("Program"),
  semester: term,
  section: code,
};
export const Course = model(
  "Course",
  {
    elective: { type: Schema.Types.ObjectId, ref: "Elective", index: true },
    electiveTerm: Schema.Types.ObjectId,
    ...cohort,
    name: text,
    code,
    faculty: { ...ref("User"), index: true },
    credits: { type: Number, min: 1, max: 12, required: true, validate: Number.isInteger },
  },
  [{ program: 1, batch: 1, semester: 1, section: 1, code: 1 }],
);
export const AcademicTerm = model("AcademicTerm", { name: text, start: text, end: text }, [
  { name: 1 },
]);
export const Enrollment = model(
  "Enrollment",
  {
    ...cohort,
    student: ref("User"),
    elective: { type: Schema.Types.ObjectId, ref: "Elective", index: true },
    electiveSince: String,
    rollNumber: code,
    erpNumber: { type: String, immutable: true },
    previousRolls: [String],
    sectionSince: String,
    sectionHistory: {
      type: [
        {
          program: { type: Schema.Types.ObjectId, ref: "Program" },
          from: String,
          to: String,
          electiveSince: String,
          start: String,
          end: String,
          semester: Number,
          actor: ref("User"),
          reason: String,
          mapping: [{ source: ref("Course"), destination: ref("Course") }],
        },
      ],
      select: false,
      default: undefined,
    },
    term: { type: Schema.Types.ObjectId, ref: "AcademicTerm", index: true },
    transitions: [
      {
        from: Number,
        to: Number,
        term: ref("AcademicTerm"),
        actor: ref("User"),
        date: Date,
        archive: {
          type: new Schema(
            {
              program: ref("Program"),
              section: String,
              batch: Number,
              start: String,
              electiveSince: String,
              courses: [ref("Course")],
            },
            { _id: false },
          ),
          select: false,
        },
      },
    ],
  },
  [{ rollNumber: 1 }, { student: 1 }],
);
export const StudentIdentity = model(
  "StudentIdentity",
  {
    student: ref("User"),
    enrollment: ref("Enrollment"),
    photo: { type: String, maxlength: 95000 },
    start: text,
    end: text,
    serial: String,
    revoked: Boolean,
    updatedBy: ref("User"),
  },
  [{ student: 1 }],
);
const common = { user: ref("User"), phone: { type: String, default: "", maxlength: 20 } };
export const StudentProfile = model(
  "StudentProfile",
  { ...common, guardian: { type: String, maxlength: 100 } },
  [{ user: 1 }],
);
export const FacultyProfile = model("FacultyProfile", { ...common, designation: text }, [
  { user: 1 },
]);
export const AdminProfile = model("AdminProfile", { ...common, designation: text }, [{ user: 1 }]);
export const profileModel = (role) =>
  role === "student"
    ? StudentProfile
    : ["faculty", "hod"].includes(role)
      ? FacultyProfile
      : AdminProfile;
export const resources = {
  users: User,
  departments: Department,
  programs: Program,
  courses: Course,
  enrollments: Enrollment,
};
export const initAcademic = async () => {
  await initInstitution();
  await Promise.all([
    Elective.init(),
    ServiceCase.init(),
    Registration.init(),
    DocumentRequest.init(),
    Admission.init(),
    Certificate.init(),
    Scheme.init(),
  ]);
  await Promise.all([
    Appointment.init(),
    FollowUp.init(),
    Release.init(),
    PlannerTemplate.init(),
    Feedback.init(),
    Grievance.init(),
  ]);
  await initTeaching();
  await initOperations();
  await Promise.all([Company.init(), Opening.init(), Application.init()]);
  await Promise.all([
    Pass.init(),
    BankItem.init(),
    Visit.init(),
    Booking.init(),
    Facility.init(),
    Allocation.init(),
  ]);
  return Promise.all(
    [
      ...Object.values(resources),
      SectionMove,
      Duty,
      Intake,
      AcademicTerm,
      StudentIdentity,
      StudentProfile,
      FacultyProfile,
      AdminProfile,
    ].map((M) => M.init()),
  );
};
