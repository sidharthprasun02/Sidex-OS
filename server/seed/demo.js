import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import { randomBytes } from "node:crypto";
import { seedAccounts } from "./accounts.js";
import { seedTeaching } from "./teaching.js";
import { seedOperations } from "./operations.js";
import { config } from "../config/env.js";
import { createApp } from "../app.js";
if (process.env.NODE_ENV === "production" || process.env.RENDER)
  throw new Error("Local demo only.");
const db = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
const settings = config({
  PORT: process.env.DEMO_PORT || 4100,
  CLIENT_ORIGIN: "http://127.0.0.1:5174",
  MONGODB_URI: db.getUri(),
  JWT_SECRET: randomBytes(48).toString("hex"),
});
await mongoose.connect(settings.MONGODB_URI);
await seedAccounts();
await seedTeaching();
await seedOperations();
const server = createApp({ ...settings, disposableDemo: true }).listen(
  settings.PORT,
  "127.0.0.1",
  () => console.log("Demo API ready on", settings.PORT),
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () =>
    server.close(async () => {
      await mongoose.disconnect();
      await db.stop();
    }),
  );
