import { tenantModel } from "../config/tenant.js";
import mongoose from "mongoose";
const schema = new mongoose.Schema(
  {
    faculty: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    hours: { type: Number, required: true, min: 1, max: 60 },
  },
  { timestamps: true, strict: "throw" },
);
schema.index({ hours: 1 });
export const Limit = tenantModel("TeachingLimit", schema, "erp_teaching_limit");
