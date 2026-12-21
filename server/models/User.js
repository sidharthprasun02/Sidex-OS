import { tenantModel } from "../config/tenant.js";
import mongoose from "mongoose";
import { roles } from "../config/permissions.js";
const schema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
      match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    role: { type: String, enum: roles, required: true, index: true },
    department: { type: mongoose.Schema.Types.ObjectId, ref: "Department" },
    passwordHash: { type: String, required: true, select: false },
    mustChangePassword: { type: Boolean, default: true },
    active: { type: Boolean, default: true },
    credentialVersion: { type: Number, default: 0, select: false },
    resetRequestedAt: Date,
    resetHash: { type: String, select: false },
    resetExpires: Date,
  },
  { timestamps: true, strict: "throw" },
);
schema.index({ resetHash: 1 }, { sparse: true });
schema.index({ department: 1, role: 1, active: 1 });
export const User = tenantModel("User", schema, "erp_users");
