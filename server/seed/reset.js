import mongoose from "mongoose";
import { config } from "../config/env.js";
import { User } from "../models/User.js";
import { hash, randomToken } from "../services/session.js";
const settings = config();
const email = process.argv[2]?.trim().toLowerCase();
if (!email) throw new Error("Provide a verified account email.");
try {
  await mongoose.connect(settings.MONGODB_URI);
  const token = randomToken();
  const result = await User.updateOne(
    { email, active: true, resetRequestedAt: { $gt: new Date(Date.now() - 3600000) } },
    {
      $set: { resetHash: hash(token), resetExpires: new Date(Date.now() + 15 * 60000) },
      $unset: { resetRequestedAt: 1 },
    },
  );
  if (!result.modifiedCount) throw new Error("No recent request for this account.");
  console.log(settings.CLIENT_ORIGIN + "/reset-password#" + token);
} finally {
  await mongoose.disconnect();
}
