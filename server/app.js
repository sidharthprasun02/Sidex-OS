import { platform } from "./routes/platform.js";
import { paymentProvider, webhook } from "./routes/payments.js";
import { isolate, resolveTenant } from "./config/tenant.js";
import express from "express";
import helmet from "helmet";
import cors from "cors";
import morgan from "morgan";
import cookieParser from "cookie-parser";
import mongoose from "mongoose";
import { routes } from "./routes/auth.js";
import { errors, ok, fail } from "./utils/http.js";
import { validatePayload, validateQuery } from "./middleware/requests.js";
export function createApp(config) {
  const app = express();
  const gateway = paymentProvider(config);
  if (gateway && mongoose.connection.name !== "sidex_payment_sandbox")
    throw Error("Use sidex_payment_sandbox for test payments.");
  const origins = [config.CLIENT_ORIGIN, config.LEGACY_CLIENT_ORIGIN].filter(Boolean);
  app.disable("x-powered-by");
  if (process.env.RENDER) app.set("trust proxy", 1);
  app.use(helmet());
  if (process.env.NODE_ENV !== "test") app.use(morgan(":method :status :response-time ms"));
  app.use(
    cors({
      origin: config.MULTI_TENANT
        ? (origin, done) => {
            if (!origin || origin === config.PLATFORM_ORIGIN) return done(null, true);
            resolveTenant(origin).then((t) => done(null, !!t), done);
          }
        : origins,
      credentials: true,
      methods: ["GET", "POST", "PATCH", "DELETE"],
    }),
  );
  app.get("/health", (req, res) => {
    if (mongoose.connection.readyState !== 1) fail(503, "Database unavailable.");
    ok(res, { ready: true });
  });
  webhook(app, gateway);
  app.use(
    "/api",
    (req, res, next) => {
      res.set("Cache-Control", "no-store");
      if (
        req.originalUrl.includes("?") &&
        !(
          req.method === "GET" &&
          /^\/(services|dashboard\/comparison|lessons|questions|lectures|inbox|institution(\/clubs)?|registry(\/registration)?|university\/placements|support(\/(releases|appointments))?|desk|insights|careers|family|campus(\/visits|\/beds)?|exams|performance|terms|fees(\/plans)?|notices|audit|assignments|submissions|users|departments|programs|courses|enrollments|attendance(\/mine|\/history)?|marks(\/mine)?|timetable)$/.test(
            req.path,
          )
        )
      )
        fail(400, "Unexpected query parameters.");
      if (req.method !== "GET" && req.method !== "HEAD") {
        if (config.MULTI_TENANT ? !req.get("Origin") : !origins.includes(req.get("Origin")))
          fail(403, "Invalid request origin.");
        if (!req.is("application/json")) fail(415, "Send JSON.");
      }
      next();
    },
    validateQuery,
    express.json({
      limit: "210kb",
      inflate: false,
      type: (req) =>
        (req.method === "POST" && req.path === "/fees/plans/issue") ||
        (req.method === "PATCH" &&
          ["/api/settings/institution", "/api/desk/identity"].includes(req.originalUrl)),
    }),
    express.json({
      limit: "64kb",
      inflate: false,
      type: (req) =>
        req.method === "POST" && /^\/assignments(\/[a-f0-9]{24}\/submit)?$/i.test(req.path),
    }),
    express.json({ limit: "12kb", inflate: false }),
    validatePayload,
    cookieParser(),
  );
  if (config.MULTI_TENANT) {
    app.use("/api/platform", platform(config));
    app.use("/api", isolate(config));
  }
  app.use("/api", routes(config, gateway));
  app.use(() => fail(404, "Endpoint unavailable."));
  app.use(errors);
  return app;
}
