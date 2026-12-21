import "dotenv/config";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { User } from "../models/User.js";
import { AdminProfile } from "../models/Academic.js";

const email = z.email().max(254).parse(process.argv[2]).toLowerCase();
if (process.env.RENDER || !process.stdout.isTTY)
  throw new Error("Run once in a private local terminal.");
const password = randomBytes(20).toString("base64url");
try {
  const tenant = process.argv[3];
  if (process.env.MULTI_TENANT === "true") {
    if (!tenant || !/^([a-f0-9]{24})$/.test(tenant))
      throw Error("Supply a registered institution ID");
    const client = new mongoose.mongo.MongoClient(process.env.MONGODB_URI);
    try {
      if (
        !client.db().databaseName.startsWith("sidex_control_") ||
        !(await client.db().collection("platform_institutions").findOne({ _id: tenant }))
      )
        throw Error("Institution not registered");
    } finally {
      await client.close();
    }
  }
  await mongoose.connect(
    process.env.MONGODB_URI,
    process.env.MULTI_TENANT === "true" ? { dbName: "sidex_" + tenant } : {},
  );
  await Promise.all([User.init(), AdminProfile.init()]);
  const passwordHash = await bcrypt.hash(password, 12);
  await mongoose.connection.transaction(async (session) => {
    if (await User.exists({}).session(session)) throw new Error("Database already initialized.");
    const user = new User({
      email,
      name: "Campus Administrator",
      role: "super_admin",
      passwordHash,
    });
    await user.save({ session });
    await new AdminProfile({ user: user._id, designation: "Super Admin" }).save({ session });
  });
  console.log("Temporary password (change at login)", password);
} catch (error) {
  console.error("Bootstrap failed. Check Atlas access and use an empty ERP database.", error.name);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
