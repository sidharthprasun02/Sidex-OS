import { tenantModel } from "../config/tenant.js";
import mongoose from "mongoose";
const ref = (name) => ({ type: mongoose.Schema.Types.ObjectId, ref: name, required: true });
const lesson = new mongoose.Schema(
  {
    course: ref("Course"),
    author: ref("User"),
    title: { type: String, required: true, maxlength: 120 },
    notes: { type: String, required: true, maxlength: 3000 },
    attachment: String,
    resource: {
      type: String,
      enum: ["Reading", "Video", "Online class", "Past paper", "Syllabus"],
      default: "Reading",
    },
    session: String,
    outcome: String,
    programOutcome: String,
    specificOutcome: String,
    goal: { type: Number, min: 1, max: 100 },
    actions: {
      type: [
        {
          by: ref("User"),
          at: { type: Date, default: Date.now },
          note: String,
          stage: String,
          evidence: String,
        },
      ],
      select: false,
      default: [],
    },
    quiz: Boolean,
    questions: [
      { _id: false, prompt: String, options: [String], correct: Number, feedback: String },
    ],
  },
  { timestamps: true },
);
lesson.index({ course: 1, createdAt: -1 });
const attempt = new mongoose.Schema(
  { lesson: ref("Lesson"), student: ref("User"), answers: [Number], score: Number },
  { timestamps: true },
);
attempt.index({ lesson: 1, student: 1 }, { unique: true });
const Lesson = tenantModel("Lesson", lesson),
  Attempt = tenantModel("LessonAttempt", attempt);

export { Lesson, Attempt };

const bank = new mongoose.Schema(
  {
    course: ref("Course"),
    author: ref("User"),
    kind: { type: String, enum: ["Practice", "Restricted"], required: true },
    prompt: String,
    key: String,
    unit: String,
    topic: String,
    outcome: String,
    difficulty: String,
    type: String,
    marks: Number,
    year: Number,
    regulation: String,
    diagram: String,
    solution: { type: String, select: false },
    stage: { type: String, enum: ["Draft", "Approved", "Returned"], default: "Draft" },
    reviewer: mongoose.Schema.Types.ObjectId,
    note: String,
    history: { type: [mongoose.Schema.Types.Mixed], select: false, default: [] },
  },
  { timestamps: true, strict: "throw", optimisticConcurrency: true },
);
bank.index({ course: 1, key: 1 }, { unique: true });
bank.index({ course: 1, kind: 1, stage: 1, createdAt: -1 });
export const BankItem = tenantModel("BankItem", bank, "erp_bank_items");
