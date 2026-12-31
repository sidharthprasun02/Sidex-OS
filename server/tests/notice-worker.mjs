// A real process exits at the mock provider boundary, before the DB checkpoint.
import mongoose from "mongoose";
import { writeSync } from "node:fs";
import { dispatch } from "../services/notifications.js";
const [, , uri, mode] = process.argv;
if (
  !/^mongodb:\/\/127\.0\.0\.1:\d+\/sidex_payment_sandbox\?/.test(uri) ||
  !["crash", "recover"].includes(mode)
)
  throw Error("Disposable replica only");
await mongoose.connect(uri, { autoIndex: false, autoCreate: false });
try {
  await dispatch(
    { CLIENT_ORIGIN: "http://localhost", RESEND_API_KEY: "mock", MAIL_FROM: "mock@college.test" },
    async (_, options) => {
      writeSync(1, options.headers["Idempotency-Key"] + "\n");
      if (mode === "crash") process.exit(73);
      return { ok: true };
    },
  );
} finally {
  await mongoose.disconnect();
}
