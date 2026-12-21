import { tenantModel } from "../config/tenant.js";
import mongoose from "mongoose";
import { z } from "zod";
import { AcademicTerm, Department, Program, Course, Enrollment } from "../models/Academic.js";
import { Slot } from "../models/Teaching.js";
import { Invoice } from "../models/Operations.js";
import { User } from "../models/User.js";
import { mutate } from "../services/registrar.js";
import { authorize, checkPermission } from "../middleware/auth.js";
import { validate, fail, ok } from "../utils/http.js";

export const Setup = tenantModel(
  "PortalSetup",
  new mongoose.Schema(
    {
      _id: String,
      name: String,
      code: String,
      branding: mongoose.Schema.Types.Mixed,
      fees: [{ _id: false, label: String, amount: Number }],
      skipped: [String],
      revision: Number,
      review: String,
      launched: Date,
    },
    { timestamps: true },
  ),
);
const key = "institution";
const optional = ["timetable", "fees"];
const changes = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("fees"),
    lines: z
      .array(
        z.strictObject({
          label: z.string().trim().min(1).max(64),
          amount: z.number().int().positive().max(1000000000),
        }),
      )
      .min(1)
      .max(12)
      .refine(
        (lines) => lines.reduce((s, l) => s + l.amount, 0) <= 1000000000,
        "Total exceeds the invoice limit.",
      ),
  }),
  z.strictObject({
    action: z.literal("profile"),
    name: z.string().trim().min(2).max(100),
    code: z
      .string()
      .trim()
      .regex(/^[a-zA-Z0-9_-]{2,20}$/),
  }),
  z.strictObject({ action: z.literal("skip"), step: z.enum(optional), skip: z.boolean() }),
  z.strictObject({ action: z.literal("review") }),
  z.strictObject({ action: z.literal("launch") }),
]);
async function status() {
  const s = (await Setup.findById(key).lean()) || {};
  const checks = {
    session: [AcademicTerm, {}],
    departments: [Department, {}],
    programs: [Program, {}],
    faculty: [User, { role: "faculty", active: true }],
    courses: [Course, {}],
    students: [User, { role: "student", active: true }],
    enrollment: [Enrollment, {}],
    timetable: [Slot, {}],
    fees: [Invoice, {}],
  };
  const done = { profile: Boolean(s.name && s.code) };
  for (const [k, [model, filter]] of Object.entries(checks))
    done[k] = Boolean(await model.exists(filter));
  if (s.fees?.length) done.fees = true;
  const skipped = s.skipped || [];
  const ready = Object.keys(done).every((k) => done[k] || skipped.includes(k));
  const signature = JSON.stringify([s.name, s.code, done, skipped]);
  done.review = ready && signature === s.review;
  done.launch = done.review && Boolean(s.launched);
  return {
    signature,
    view: {
      fees: s.fees || [],
      name: s.name || "",
      code: s.code || "",
      revision: s.revision || 0,
      skipped,
      ready,
      done,
      launched: done.launch ? s.launched : null,
    },
  };
}
export function setup(router) {
  router.get(
    "/setup/fees",
    authorize("super_admin", "admin", "accountant"),
    checkPermission("fees", "create"),
    async (req, res) => ok(res, (await Setup.findById(key).lean())?.fees || []),
  );
  const access = [authorize("super_admin", "admin"), checkPermission("administration", "read")];
  router.get("/setup", ...access, async (req, res) => ok(res, (await status()).view));
  router.patch(
    "/setup",
    ...access,
    checkPermission("administration", "update"),
    validate(z.strictObject({ revision: z.number().int().nonnegative(), change: changes })),
    async (req, res) => {
      const { revision, change: c } = req.body;
      await mutate(async () => {
        const { view, signature } = await status();
        if (view.revision !== revision) fail(409, "Setup changed. Refresh before continuing.");
        const update = { revision: revision + 1 };
        if (c.action === "fees")
          Object.assign(update, {
            fees: c.lines,
            skipped: view.skipped.filter((k) => k !== "fees"),
            review: null,
            launched: null,
          });
        if (c.action === "profile")
          Object.assign(update, { name: c.name, code: c.code, review: null, launched: null });
        if (c.action === "skip") {
          if (c.skip && view.done[c.step]) fail(409, "Step already complete.");
          update.skipped = view.skipped.filter((k) => k !== c.step);
          if (c.skip) update.skipped.push(c.step);
          update.review = null;
          update.launched = null;
        }
        if (c.action === "review") {
          if (!view.ready || view.done.review) fail(409, "Check the setup steps before reviewing.");
          update.review = signature;
          update.launched = null;
        }
        if (c.action === "launch") {
          if (!view.done.review || view.done.launch)
            fail(409, "Review setup before launching once.");
          update.launched = new Date();
        }
        await Setup.updateOne({ _id: key }, { $set: update }, { upsert: true });
        return { id: key + "-" + c.action };
      });
      ok(res, (await status()).view);
    },
  );
}
