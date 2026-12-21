import { current, capabilities, state } from "../config/tenant.js";
import { randomBytes, createHash } from "node:crypto";
import jwt from "jsonwebtoken";
import { Session } from "../models/Session.js";
import { permissions, managedRoles } from "../config/permissions.js";
export const randomToken = () => randomBytes(32).toString("hex");
export const hash = (value) => createHash("sha256").update(value).digest("hex");
export const lifetime = 7 * 86400000;
export const refreshName = () =>
  current() ? "campus_refresh_" + current().tenant._id : "campus_refresh";
export const cookie = (production) => ({
  httpOnly: true,
  secure: production,
  sameSite: production ? "none" : "lax",
  path: "/api/auth",
});
export const identity = (user) => ({
  id: user.id,
  ...(current()
    ? {
        disabled: current().tenant.disabled,
        institution: current().tenant._id,
        subscription: state(current().tenant),
        ...(user.role === "super_admin" ? { renewBy: current().tenant.expiry } : {}),
      }
    : {}),
  name: user.name,
  email: user.email,
  role: user.role,
  department: user.department ?? null,
  mustChangePassword: user.mustChangePassword,
  permissions: user.mustChangePassword ? {} : capabilities(permissions[user.role]),
  managedRoles: user.mustChangePassword ? [] : managedRoles[user.role] || [],
});
export async function issue(res, user, config, session = null, token = randomToken()) {
  if (!session)
    session = await Session.create({
      user: user.id,
      version: user.credentialVersion,
      digest: hash(token),
      expiresAt: new Date(Date.now() + lifetime),
    });
  const accessToken = jwt.sign(
    { sid: session.id, tenant: current()?.tenant._id },
    config.JWT_SECRET,
    {
      subject: user.id,
      algorithm: "HS256",
      expiresIn: "15m",
      issuer: "campus-api",
      audience: "campus-web",
    },
  );
  res.cookie(refreshName(), token, { ...cookie(config.production), expires: session.expiresAt });
  return { accessToken, user: identity(user) };
}
