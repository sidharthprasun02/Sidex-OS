import { tenantModel } from "../config/tenant.js";
import mongoose from "mongoose";
const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true, required: true },
    digest: { type: String, unique: true, required: true, select: false },
    version: { type: Number, required: true },
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { timestamps: true },
);
schema.index({ user: 1, version: 1, expiresAt: 1 });
export const Session = tenantModel("Session", schema, "erp_sessions");
