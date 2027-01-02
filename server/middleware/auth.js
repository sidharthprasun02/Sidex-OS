import { batch, batchLimit } from "../utils/coalesce.js";
import { current } from "../config/tenant.js";
import jwt from "jsonwebtoken";
import { createHash, createSecretKey } from "node:crypto";
import { Session } from "../models/Session.js";
import { User } from "../models/User.js";
import { can } from "../config/permissions.js";
import { fail } from "../utils/http.js";

const lookup = batch(async (claims) => {
  const [sessions, users] = await Promise.all([
    Session.find({
      _id: { $in: [...new Set(claims.map((c) => c.sid))] },
      expiresAt: { $gt: new Date() },
    })
      .select("user version expiresAt")
      .batchSize(batchLimit)
      .lean(),
    User.find({
      _id: { $in: [...new Set(claims.map((c) => c.sub))] },
      active: true,
    })
      .select("+credentialVersion")
      .batchSize(batchLimit)
      .lean(),
  ]);
  const bySession = new Map(sessions.map((s) => [String(s._id), s]));
  const byUser = new Map(users.map((u) => [String(u._id), u]));
  return claims.map((c) => {
    const s = bySession.get(c.sid),
      u = byUser.get(c.sub);
    if (
      !s ||
      !u ||
      String(s.user) !== c.sub ||
      s.version !== u.credentialVersion ||
      s.expiresAt <= new Date()
    )
      return null;
    return u;
  });
});
export const authenticate = (config) => {
  const key = createSecretKey(Buffer.from(config.JWT_SECRET, "utf8"));
  // Reuse signature checks only within a short window and the same
  // signing context. Session, user and tenant checks still run every time.
  const verified = new Map();
  let second;
  return async (req, res, next) => {
    let claims;
    try {
      const token = req.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
      const now = Math.floor(Date.now() / 1000);
      if (second === undefined || now < second || now - second >= 30) {
        verified.clear();
        second = now;
      }
      const digest =
        token && /^[\x21-\x7e]{1,1024}$/.test(token)
          ? createHash("sha256").update(token).digest("hex")
          : null;
      claims = verified.get(digest);
      if (claims && (claims.exp <= now || claims.nbf > now)) claims = null;
      if (!claims) {
        claims = jwt.verify(token, key, {
          clockTimestamp: now,
          algorithms: ["HS256"],
          issuer: "campus-api",
          audience: "campus-web",
        });
        if (digest && verified.size < 1024 && Number.isFinite(claims.exp) && claims.exp > now)
          verified.set(digest, claims);
      }
    } catch {
      fail(401, "Please sign in again.");
    }
    if (claims.tenant !== current()?.tenant._id) fail(401, "Sign in to this institution.");
    if (![claims.sid, claims.sub].every((x) => typeof x === "string" && /^[a-f0-9]{24}$/.test(x)))
      fail(401, "Invalid session.");
    const user = await lookup(claims);
    if (!user) fail(401, "Session expired.");
    // These read-only endpoints use plain fields. Keep document defaults
    // and methods for account operations, writes and legacy records.
    req.user =
      req.method === "GET" &&
      user.role === "student" &&
      user.mustChangePassword === false &&
      ["/dashboard", "/fees", "/marks/mine"].includes(req.path)
        ? { ...user, id: claims.sub }
        : User.hydrate(user);
    req.sessionId = claims.sid;
    next();
  };
};
export function requireChanged(req, res, next) {
  if (req.user.mustChangePassword) fail(403, "Change your temporary password first.");
  next();
}
export const authorize =
  (...roles) =>
  (req, res, next) => {
    if (!req.user) fail(401, "Sign in required.");
    if (!roles.includes(req.user.role)) fail(403, "Role not permitted.");
    next();
  };
export const checkPermission = (resource, action) => (req, res, next) => {
  if (!req.user) fail(401, "Sign in required.");
  if (!can(req.user.role, resource, action)) fail(403, "Permission denied.");
  next();
};
export function rowScope(user, resource) {
  if (["super_admin", "admin", "accountant"].includes(user.role)) return {};
  if (user.role === "hod") {
    if (!user.department) fail(403, "Department assignment required.");
    return { department: user.department };
  }
  if (user.role === "faculty")
    return resource === "courses" ? { faculty: user._id } : { owner: user._id };
  if (user.role === "student")
    return resource === "courses" ? { students: user._id } : { student: user._id };
  fail(403, "Unknown role.");
}
