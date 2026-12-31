import { allocate, validateBudget } from "../services/platformBudget.js";
import { Router } from "express";
import mongoose from "mongoose";
import { resolveTxt } from "node:dns/promises";
import { randomBytes } from "node:crypto";
import { rateLimit } from "express-rate-limit";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { fail, ok, validate } from "../utils/http.js";
import {
  control,
  current,
  modules,
  state,
  usage,
  originOf,
  tenantConnection,
} from "../config/tenant.js";
import { authorize } from "../middleware/auth.js";
export const contract = z
  .strictObject({
    plan: z.enum(["Starter", "Professional", "Enterprise", "Custom"]),
    status: z.enum(["active", "read-only", "suspended"]),
    studentLimit: z.int().min(0).max(10000000),
    facultyLimit: z.int().min(0).max(1000000),
    storageMB: z.int().positive().max(10000000),
    disabled: z.array(z.enum(modules)).max(modules.length),
    start: z.iso.date(),
    expiry: z.iso.date(),
    trial: z.iso.date().nullable(),
    grace: z.int().min(0).max(365),
  })
  .refine(
    (t) => t.expiry >= t.start && (!t.trial || (t.trial >= t.start && t.trial <= t.expiry)),
    "Check the subscription and trial dates.",
  );
export const registration = z.strictObject({
  name: z.string().trim().min(2).max(100),
  slug: z
    .string()
    .regex(/^[a-z][a-z0-9-]{1,38}[a-z0-9]$/)
    .refine((v) => !["www", "admin", "app", "api", "platform"].includes(v)),
  contract,
});
export async function platformIndexes() {
  await control("institutions").createIndex({ domain: 1 }, { unique: true });
  await control("institutions").createIndex({ verified: 1 }, { unique: true, sparse: true });
  await control("events").createIndex({ createdAt: -1 });
  await control("billing").createIndex({ institution: 1, reference: 1 }, { unique: true });
  await control("tickets").createIndex({ institution: 1, createdAt: -1 });
}
const audit = (actor, action, institution, detail) =>
  control("events").insertOne({ actor, action, institution, detail, createdAt: new Date() });
export const institution = (config, input, id = new mongoose.Types.ObjectId().toString()) => {
  const domain = input.slug + "." + config.PLATFORM_BASE;
  if ("https://" + domain === config.PLATFORM_ORIGIN) fail(400, "Reserved host.");
  return {
    _id: id,
    domain,
    name: input.name,
    ...input.contract,
    revision: 0,
    createdAt: new Date(),
  };
};
export function support(router) {
  router.post(
    "/platform-support",
    authorize("super_admin"),
    validate(z.strictObject({ subject: z.string().trim().min(5).max(240) })),
    async (req, res) => {
      const t = current().tenant;
      await control("tickets").insertOne({
        institution: t._id,
        subject: req.body.subject,
        status: "Open",
        createdAt: new Date(),
      });
      await audit("Institution admin", "Opened support request", t._id);
      ok(res, { saved: true }, 201);
    },
  );
  router.get("/platform-support", authorize("super_admin"), async (req, res) =>
    ok(
      res,
      await control("tickets")
        .find({ institution: current().tenant._id })
        .sort({ createdAt: -1 })
        .limit(20)
        .toArray(),
    ),
  );
}
export function platform(config) {
  const router = Router();
  validateBudget(config);
  const actor = config.PLATFORM_EMAIL;
  router.use((req, res, next) => {
    if (originOf(req) !== config.PLATFORM_ORIGIN) fail(403, "Platform origin required.");
    next();
  });
  router.post(
    "/login",
    rateLimit({
      limit: 6,
      windowMs: 900000,
      handler: () => fail(429, "Wait before trying again."),
    }),
    validate(z.strictObject({ email: z.email(), password: z.string().min(1).max(72) })),
    async (req, res) => {
      if (
        !(await bcrypt.compare(req.body.password, config.PLATFORM_PASSWORD_HASH)) ||
        req.body.email !== actor
      )
        fail(401, "Invalid platform credentials.");
      await audit(actor, "Signed in");
      ok(res, {
        token: jwt.sign({ sub: actor }, config.PLATFORM_SECRET, {
          audience: "antimatra-platform",
          issuer: "sidex-control",
          expiresIn: "15m",
        }),
      });
    },
  );
  router.use((req, res, next) => {
    try {
      jwt.verify(req.get("Authorization")?.match(/^Bearer (\S+)$/)?.[1], config.PLATFORM_SECRET, {
        algorithms: ["HS256"],
        issuer: "sidex-control",
        audience: "antimatra-platform",
        subject: actor,
      });
    } catch {
      fail(401, "Sign in to the platform again.");
    }
    next();
  });
  router.get("/", async (req, res) => {
    const items = await control("institutions").find().sort({ name: 1 }).toArray();
    for (const t of items) {
      t.state = state(t);
      t.renewalDays = Math.ceil((Date.parse(t.expiry) - Date.now()) / 86400000);
    }
    const recent = (name) => control(name).find().sort({ createdAt: -1 }).limit(100).toArray();
    ok(res, {
      items,
      events: await recent("events"),
      tickets: await recent("tickets"),
      billing: await recent("billing"),
      database: mongoose.connection.readyState === 1,
      base: config.PLATFORM_BASE,
    });
  });
  router.post("/institutions", validate(registration), async (req, res) => {
    const t = institution(config, req.body);
    await allocate(config, t, async () => {
      if (await control("institutions").findOne({ domain: t.domain }))
        fail(409, "Subdomain is already registered.");
      await tenantConnection(t._id);
      await control("institutions").insertOne(t);
    });
    await audit(actor, "Registered", t._id, t.domain);
    ok(res, { id: t._id }, 201);
  });
  router.param("id", async (req, res, next) => {
    if (!/^[a-f0-9]{24}$/.test(req.params.id)) fail(400, "Invalid institution.");
    req.org = await control("institutions").findOne({ _id: req.params.id });
    if (!req.org) fail(404, "Institution unavailable.");
    next();
  });
  router.get("/:id/usage", async (req, res) => ok(res, await usage(req.org)));
  async function update(t, patch, action, unset = {}) {
    const r = await control("institutions").updateOne(
      { _id: t._id, revision: t.revision },
      { $set: patch, $inc: { revision: 1 }, $unset: unset },
    );
    if (!r.matchedCount) fail(409, "Reload the institution.");
    await audit(actor, action, t._id, patch.challenge ? patch.challenge.domain : patch);
  }
  router.patch(
    "/:id",
    validate(z.strictObject({ revision: z.int().nonnegative(), contract })),
    async (req, res) => {
      if (req.body.revision !== req.org.revision) fail(409, "Reload the institution.");
      const save = () => update(req.org, req.body.contract, "Updated subscription");
      if (req.body.contract.storageMB > req.org.storageMB)
        await allocate(config, { ...req.org, storageMB: req.body.contract.storageMB }, save, true);
      else await save();
      ok(res, { saved: true });
    },
  );
  router.post(
    "/:id/billing",
    validate(
      z.strictObject({
        reference: z.string().trim().min(2).max(64),
        amount: z.int().positive().max(1000000000000),
        kind: z.enum(["Invoice", "Payment", "Credit"]),
        currency: z.enum(Intl.supportedValuesOf("currency")),
      }),
    ),
    async (req, res) => {
      await control("billing").insertOne({
        institution: req.org._id,
        ...req.body,
        createdAt: new Date(),
      });
      await audit(actor, "Recorded " + req.body.kind, req.org._id, req.body.reference);
      ok(res, { saved: true }, 201);
    },
  );
  router.post(
    "/:id/ticket",
    validate(
      z.strictObject({
        ticket: z.string().regex(/^[a-f0-9]{24}$/),
        status: z.enum(["Open", "In progress", "Resolved"]),
      }),
    ),
    async (req, res) => {
      const r = await control("tickets").updateOne(
        { _id: new mongoose.Types.ObjectId(req.body.ticket), institution: req.org._id },
        { $set: { status: req.body.status } },
      );
      if (!r.matchedCount) fail(404, "Unknown request.");
      await audit(actor, "Ticket " + req.body.status, req.org._id, req.body.ticket);
      ok(res, { saved: true });
    },
  );
  router.post(
    "/:id/domain",
    validate(
      z.strictObject({
        domain: z
          .string()
          .trim()
          .toLowerCase()
          .max(253)
          .regex(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/),
      }),
    ),
    async (req, res) => {
      const { domain } = req.body;
      if (
        domain === config.PLATFORM_BASE ||
        domain.endsWith("." + config.PLATFORM_BASE) ||
        "https://" + domain === config.PLATFORM_ORIGIN
      )
        fail(400, "Reserved host.");
      const challenge = {
        domain,
        token: "sidex=" + randomBytes(24).toString("hex"),
        expires: new Date(Date.now() + 86400000),
      };
      await update(req.org, { challenge }, "Requested domain verification");
      ok(res, challenge);
    },
  );
  router.post("/:id/verify", validate(z.strictObject({})), async (req, res) => {
    const c = req.org.challenge;
    if (!c || c.expires <= new Date()) fail(409, "Request a fresh challenge.");
    const records = await (config.lookupTxt || resolveTxt)("_sidex." + c.domain).catch(() => []);
    if (!records.some((parts) => parts.join("") === c.token))
      fail(409, "TXT verification pending.");
    await update(req.org, { verified: c.domain }, "Verified domain", { challenge: 1 });
    ok(res, { saved: true });
  });
  router.delete("/:id/domain", validate(z.strictObject({})), async (req, res) => {
    await update(req.org, {}, "Removed custom domain", { verified: 1, challenge: 1 });
    ok(res, { saved: true });
  });
  router.use(() => fail(404, "Unknown platform endpoint."));
  return router;
}
