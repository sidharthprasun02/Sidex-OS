import mongoose from "mongoose";
import { randomBytes, createHash } from "node:crypto";
import { z } from "zod";
import { tenantModel } from "../config/tenant.js";
import { fail } from "../utils/http.js";
import { User } from "../models/User.js";
import { identityFor } from "./identity.js";
const schema = new mongoose.Schema(
  {
    purpose: { type: String, enum: ["Interview", "Exit", "Return"], required: true },
    subject: mongoose.Schema.Types.ObjectId,
    owner: mongoose.Schema.Types.ObjectId,
    revision: Number,
    digest: String,
    expires: { type: Date, expires: 0 },
  },
  { strict: "throw", timestamps: true },
);
schema.index({ purpose: 1, subject: 1 }, { unique: true });
export const Pass = tenantModel("MovementPass", schema, "campus_access_passes");
export const passCode = z
  .string()
  .trim()
  .regex(/^SX-(Interview|Exit|Return)-[A-Za-z0-9_-]{32}$/);
const digest = (value) => createHash("sha256").update(value).digest("hex");
export async function issuePass(user, row, purpose) {
  await identityFor(user, true);
  const code = "SX-" + purpose + "-" + randomBytes(24).toString("base64url");
  const expires = new Date(Date.now() + 120000);
  await Pass.findOneAndUpdate(
    { purpose, subject: row._id },
    { $set: { owner: user._id, revision: row.__v, digest: digest(code), expires } },
    { upsert: true, runValidators: true },
  );
  return { id: row.id, code, expires };
}
export async function usePass(row, purpose, code) {
  if (!code) fail(400, "Scan the student's current code.");
  const consumed = await Pass.findOneAndDelete({
    purpose,
    subject: row._id,
    owner: row.student,
    revision: row.__v,
    digest: digest(code),
    expires: { $gt: new Date() },
  });
  if (!consumed) fail(409, "Invalid or expired code. Ask for a new code.");
  const user = await User.findOne({ _id: row.student, role: "student", active: true });
  if (!user) fail(409, "Student unavailable.");
  await identityFor(user, true);
}
