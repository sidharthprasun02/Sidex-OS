import { current, portal } from "../config/tenant.js";
import { hasMail, sendMail } from "../services/mail.js";
import { User } from "../models/User.js";
import { hash, randomToken } from "./session.js";

export async function requestRecovery(email, config, send = fetch) {
  const now = new Date();
  const filter = { email, active: true };
  if (
    !hasMail(config) ||
    (config.MAIL_TEST_TO && email !== config.MAIL_TEST_TO) ||
    email.endsWith(".test")
  ) {
    await User.updateOne(filter, { $set: { resetRequestedAt: now } });
    return;
  }
  const token = randomToken();
  const resetHash = hash(token);
  const result = await User.updateOne(
    { ...filter, $or: [{ resetExpires: null }, { resetExpires: { $lte: now } }] },
    { $set: { resetRequestedAt: now, resetHash, resetExpires: new Date(+now + 900000) } },
  );
  if (!result.modifiedCount) return;
  // Keep the HTTP response independent of mailbox existence and provider latency.
  async function deliver() {
    try {
      const response = await sendMail(config, send, {
        kind: "reset",
        to: email,
        token,
        subject: "Reset your Sidex OS password",
        text: `Use this private link within 15 minutes to choose a new password:\n${current() ? portal(current().tenant) : config.CLIENT_ORIGIN}/reset-password#${token}\n\nIf you did not request this, ignore this email.`,
      });
      if (response.ok) return;
    } catch {
      // Never log request bodies, tokens or provider responses.
    }
    console.warn("Recovery email delivery failed");
    await User.updateOne({ email, resetHash }, { $unset: { resetHash: 1, resetExpires: 1 } });
  }
  void deliver().catch(() => console.warn("Recovery cleanup failed"));
}
