import { rateLimit } from "express-rate-limit";
import { fail } from "../utils/http.js";

const reserved = new Set(["__proto__", "prototype", "constructor"]);
export function validatePayload(req, res, next) {
  const entries = [[req.body, 0]];
  while (entries.length) {
    const [value, depth] = entries.pop();
    if (!value || typeof value !== "object") continue;
    for (const key of Object.keys(value)) {
      if (reserved.has(key) || key.startsWith("$") || key.includes(".") || key.includes("\0"))
        fail(400, "Invalid request field.");
      const item = value[key];
      if (depth === 12) fail(400, "Request nesting exceeds the allowed depth.");
      if (item && typeof item === "object") entries.push([item, depth + 1]);
    }
  }
  next();
}
export function validateQuery(req, res, next) {
  const seen = new Set();
  for (const key of new URLSearchParams(req.originalUrl.split("?").slice(1).join("?")).keys()) {
    if (!/^[a-z][a-z0-9_]*$/i.test(key) || reserved.has(key) || seen.has(key))
      fail(400, "Invalid or duplicate query field.");
    seen.add(key);
  }
  next();
}
export const exportLimit = () =>
  rateLimit({
    windowMs: 60000,
    limit: 12,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    keyGenerator: (req) => String(req.user._id),
    skip: (req) =>
      !(
        /^\/fees\/report\/?$/i.test(req.path) ||
        /^\/campus\/library\/report\/?$/i.test(req.path) ||
        /^\/institution\/events\/[^/]+\/roster\/?$/i.test(req.path) ||
        /^\/exams\/[^/]+\/report\/?$/i.test(req.path) ||
        req.query.report === "all"
      ),
    message: {
      success: false,
      error: { message: "Report limit reached. Try again in one minute." },
    },
  });
