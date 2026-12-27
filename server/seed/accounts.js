import bcrypt from "bcryptjs";
import { seedCatalog } from "./catalog.js";
import { randomBytes } from "node:crypto";
import { roles } from "../config/permissions.js";
import { User } from "../models/User.js";
const names = [
  "Alex Morgan",
  "Sam Rao",
  "Isha Shah",
  "Mira Sen",
  "Arya Das",
  "Noah Roy",
  "Anita Das",
];
export async function seedAccounts(report = console.log) {
  await User.init();
  for (const [i, role] of roles.entries()) {
    const email = role + "@campus.test";
    if (await User.exists({ email })) {
      console.log(role, email, "unchanged");
      continue;
    }
    const password = randomBytes(12).toString("base64url");
    await User.create({
      name: names[i],
      role,
      email,
      passwordHash: await bcrypt.hash(password, 12),
      mustChangePassword: role !== "super_admin",
    });
    report(role, email, password);
  }
  await seedCatalog();
}
