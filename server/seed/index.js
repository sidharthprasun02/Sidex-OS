import mongoose from "mongoose";
import { config } from "../config/env.js";
import { seedAccounts } from "./accounts.js";
const settings = config();
if (settings.production || process.env.RENDER)
  throw new Error("Sample accounts are restricted to development databases.");
try {
  await mongoose.connect(settings.MONGODB_URI);
  await seedAccounts();
} finally {
  await mongoose.disconnect();
}
