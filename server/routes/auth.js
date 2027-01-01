import { support as platformSupport } from "./platform.js";
import { customize, publicBrand } from "./customization.js";
import { publishDue } from "../services/exams.js";
import { academicContext } from "../config/rules.js";
import { setup } from "./setup.js";
import { daily, comparison } from "../services/dashboard.js";
import { Router } from "express";
import { Session } from "../models/Session.js";
import { inbox } from "./inbox.js";
import { institution } from "./institution.js";
import { publicRegistry, registry } from "./registry.js";
import { desk } from "./desk.js";
import { lectures } from "./lectures.js";
import { support } from "./support.js";
import { identity, preference, provider } from "../services/push.js";
import { exportLimit } from "../middleware/requests.js";
import { exams } from "./exams.js";
import { facilities } from "./facilities.js";
import { campus } from "./campus.js";
import { careers } from "./careers.js";
import { family } from "./family.js";
import { documents } from "../services/student.js";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { validate, ok } from "../utils/http.js";
import { authenticate, authorize, checkPermission, requireChanged } from "../middleware/auth.js";
import { authController } from "../controllers/auth.js";
import { roles } from "../config/permissions.js";
import { registrar } from "./registrar.js";
import { teaching } from "./teaching.js";
import { academics } from "./academics.js";
import { academicReadiness } from "../services/academicReadiness.js";
import { university } from "./university.js";
import { services } from "./services.js";
import { track } from "../services/audit.js";
import { operations } from "./operations.js";
import { paymentRoutes } from "./payments.js";
import { overview, upcomingForStudent } from "../services/overview.js";

const email = z.string().trim().email().max(254).toLowerCase();
const secret = z
  .string()
  .min(1)
  .max(72)
  .refine((s) => Buffer.byteLength(s) <= 72, "Use at most 72 UTF-8 bytes.");
const password = secret.refine((s) => s.trim().length >= 12, "Use at least 12 characters.");
const body = (fields) => validate(z.object(fields).strict());
const limit = (limit) =>
  rateLimit({
    windowMs: 15 * 60000,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { success: false, error: { message: "Too many attempts. Try again in 15 minutes." } },
  });
export function routes(config, gateway) {
  const router = Router(),
    auth = authController(config),
    signedIn = authenticate(config);
  publicRegistry(router, config, limit);
  router.get("/public/branding", publicBrand);
  router.post("/auth/login", limit(10), body({ email, password: secret }), auth.login);
  router.post("/auth/refresh", limit(300), body({}), auth.refresh);
  router.post("/auth/logout", body({}), auth.logout);
  router.post("/auth/forgot-password", limit(5), body({ email }), auth.forgot);
  router.post(
    "/auth/reset-password",
    limit(10),
    body({ token: z.string().regex(/^[a-f0-9]{64}$/), password }),
    auth.reset,
  );
  router.get("/auth/me", signedIn, auth.me);
  router.post(
    "/auth/change-password",
    signedIn,
    limit(10),
    body({ currentPassword: secret, password }),
    auth.changePassword,
  );
  router.use(signedIn, requireChanged, exportLimit(), academicReadiness, track);
  router.post(
    "/users/student/recovery",
    authorize("super_admin"),
    checkPermission("users", "update"),
    limit(5),
    body({ email, currentPassword: secret }),
    auth.studentRecovery,
  );
  router.get("/auth/sessions", async (req, res) => {
    const filter = {
      user: req.user._id,
      version: req.user.credentialVersion,
      expiresAt: { $gt: new Date() },
    };
    const [current, others] = await Promise.all([
      Session.findOne({ ...filter, _id: req.sessionId })
        .select("createdAt expiresAt -_id")
        .lean(),
      Session.countDocuments({ ...filter, _id: { $ne: req.sessionId } }),
    ]);
    ok(res, { current, others });
  });
  router.post("/auth/sessions/revoke-others", limit(12), body({}), async (req, res) => {
    const result = await Session.deleteMany({
      user: req.user._id,
      _id: { $ne: req.sessionId },
      version: req.user.credentialVersion,
    });
    ok(res, { revoked: result.deletedCount });
  });
  if (config.MULTI_TENANT) platformSupport(router);
  customize(router, config);
  router.use(academicContext(publishDue));
  setup(router);
  router.use("/inbox", inbox);
  router.use("/institution", institution);
  router.use("/registry", registry(config));
  router.use("/desk", desk(config));
  router.use("/lectures", lectures);
  router.use("/support", support);
  router.get("/push", (req, res) => ok(res, { publicKey: identity()?.publicKey || null }));
  const subscription = body({
    endpoint: z.string().max(2048).refine(provider, "Unsupported push service."),
  });
  router.post("/push", limit(15), subscription, preference);
  router.delete("/push", limit(15), subscription, preference);
  if (config.disposableDemo === true && !config.production) {
    router.use((req, res, next) => {
      res.locals.demoCheckout = true;
      next();
    });
  }
  paymentRoutes(router, gateway, limit);
  router.use("/university", university);
  router.use(services, operations);
  router.use(academics);
  router.use(registrar);
  router.use(teaching);
  router.use(exams);
  router.use(facilities, campus);
  router.use(careers);
  router.use(family(config));
  router.get(
    "/documents",
    authorize("student"),
    checkPermission("documents", "read"),
    async (req, res) => {
      res.set("Cache-Control", "private, no-store");
      ok(res, await documents(req.user));
    },
  );
  router.get(
    "/dashboard",
    authorize(...roles),
    checkPermission("dashboard", "read"),
    async (req, res) => {
      const schedule = req.user.role === "student" ? upcomingForStudent(req.user) : null;
      const [summary, extra] = await Promise.all([
        overview(req.user, schedule),
        daily(req.user, config, schedule),
      ]);
      if (extra.admissions)
        summary.metrics["Pending approvals"] =
          (summary.metrics["Service requests"] || 0) +
          (summary.metrics["Admissions to review"] || 0) +
          (extra.leavePending || 0) +
          (extra.reversals || 0) +
          (extra.payments || []).reduce((n, r) => n + r.count, 0);
      ok(res, {
        ...summary,
        daily: extra,
        role: req.user.role,
        lastUpdated: req.user.updatedAt,
        sessionExpiresInMinutes: 15,
      });
    },
  );
  router.get(
    "/dashboard/comparison",
    authorize("super_admin", "admin", "hod"),
    checkPermission("dashboard", "read"),
    async (req, res) => ok(res, await comparison(req.user, req.query)),
  );
  router.get(
    "/settings",
    authorize("super_admin"),
    checkPermission("settings", "read"),
    (req, res) =>
      ok(res, {
        accessMinutes: 15,
        refreshDays: 7,
        firstLoginChange: true,
        secureCookies: config.production,
      }),
  );
  return router;
}
