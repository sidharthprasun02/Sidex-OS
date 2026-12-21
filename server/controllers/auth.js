import bcrypt from "bcryptjs";
import { requestRecovery } from "../services/recovery.js";
import { mutate } from "../services/registrar.js";
import { User } from "../models/User.js";
import { Session } from "../models/Session.js";
import { refreshName, randomToken, hash, identity, issue, cookie } from "../services/session.js";
import { ok, fail } from "../utils/http.js";
const dummy = bcrypt.hashSync(randomToken(), 12);
function refreshDigest(req) {
  const raw = req.cookies[refreshName()];
  return typeof raw === "string" && /^[a-f0-9]{64}$/.test(raw) ? hash(raw) : null;
}
export function authController(config) {
  const clear = (res) => res.clearCookie(refreshName(), cookie(config.production));
  async function change(filter, password, res) {
    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.findOneAndUpdate(
      filter,
      {
        $set: { passwordHash, mustChangePassword: false },
        $inc: { credentialVersion: 1 },
        $unset: { resetHash: 1, resetExpires: 1, resetRequestedAt: 1 },
      },
      { returnDocument: "after" },
    ).select("+credentialVersion");
    if (!user) fail(400, "Invalid or expired credentials.");
    await Session.deleteMany({ user: user.id, version: { $lt: user.credentialVersion } });
    clear(res);
    ok(res, { message: "Password updated. Sign in again." });
  }
  return {
    async login(req, res) {
      const { email, password } = req.body;
      const user = await User.findOne({ email, active: true }).select(
        "+passwordHash +credentialVersion",
      );
      const valid = await bcrypt.compare(password, user?.passwordHash ?? dummy);
      if (!user || !valid) fail(401, "Incorrect email or password.");
      const previous = refreshDigest(req);
      if (previous) await Session.deleteOne({ digest: previous });
      ok(res, await issue(res, user, config));
    },
    async refresh(req, res) {
      const digest = refreshDigest(req);
      if (!digest) fail(401, "Sign in required.");
      const token = randomToken();
      const session = await Session.findOneAndUpdate(
        { digest, expiresAt: { $gt: new Date() } },
        { $set: { digest: hash(token) } },
        { returnDocument: "after" },
      );
      if (!session) fail(401, "Session expired.");
      const user = await User.findOne({
        _id: session.user,
        credentialVersion: session.version,
        active: true,
      }).select("+credentialVersion");
      if (!user) fail(401, "Session expired.");
      ok(res, await issue(res, user, config, session, token));
    },
    async logout(req, res) {
      const digest = refreshDigest(req);
      if (digest) await Session.deleteOne({ digest });
      clear(res);
      ok(res, { message: "Signed out." });
    },
    me(req, res) {
      ok(res, identity(req.user));
    },
    async changePassword(req, res) {
      const user = await User.findById(req.user.id).select("+passwordHash +credentialVersion");
      if (!user || !(await bcrypt.compare(req.body.currentPassword, user.passwordHash)))
        fail(400, "Incorrect current password.");
      if (req.body.currentPassword === req.body.password) fail(400, "Choose a different password.");
      await change(
        { _id: user.id, active: true, credentialVersion: req.user.credentialVersion },
        req.body.password,
        res,
      );
    },
    async forgot(req, res) {
      await requestRecovery(req.body.email, config);
      ok(res, {
        message:
          "If registered, check your inbox for a link valid for 15 minutes. If no email arrives, contact the college office to verify your identity.",
      });
    },
    async studentRecovery(req, res) {
      const actor = await User.findOne({
        _id: req.user.id,
        active: true,
        role: "super_admin",
        credentialVersion: req.user.credentialVersion,
      }).select("+passwordHash");
      if (!actor || !(await bcrypt.compare(req.body.currentPassword, actor.passwordHash)))
        fail(403, "Confirm your current password.");
      const token = randomToken();
      const result = await mutate(async () => {
        const student = await User.findOneAndUpdate(
          {
            email: req.body.email,
            active: true,
            role: "student",
            resetRequestedAt: { $gt: new Date(Date.now() - 3600000) },
          },
          {
            $set: { resetHash: hash(token), resetExpires: new Date(Date.now() + 900000) },
            $unset: { resetRequestedAt: 1 },
          },
        );
        if (!student) fail(404, "No recent student recovery request.");
        return { id: student.id };
      });
      ok(res, { ...result, token });
    },
    async reset(req, res) {
      await change(
        { resetHash: hash(req.body.token), resetExpires: { $gt: new Date() }, active: true },
        req.body.password,
        res,
      );
    },
  };
}
