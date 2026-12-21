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
