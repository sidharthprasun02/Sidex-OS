import { platformIndexes } from "./routes/platform.js";
import mongoose from "mongoose";
import { alertsEnabled } from "./services/mail.js";
import { startNotifications } from "./services/notifications.js";
import { config } from "./config/env.js";
import { createApp } from "./app.js";
import { User } from "./models/User.js";
import { Session } from "./models/Session.js";
import { initAcademic } from "./models/Academic.js";
const settings = config();
try {
  await mongoose.connect(settings.MONGODB_URI, {
    maxPoolSize: settings.MONGO_POOL_SIZE,
    ...(settings.MULTI_TENANT ? { autoCreate: false, autoIndex: false } : {}),
  });
  if (settings.MULTI_TENANT) {
    if (!mongoose.connection.name.startsWith("sidex_control_"))
      throw Error("Separate platform database required");
    await platformIndexes();
  } else await Promise.all([User.init(), Session.init(), initAcademic()]);
  if (settings.NOTIFICATION_MODE === "worker" && !alertsEnabled(settings))
    throw Error("Worker requires configured mail delivery");
  const server =
    settings.NOTIFICATION_MODE === "worker"
      ? null
      : createApp(settings).listen(settings.PORT, "0.0.0.0", () =>
          console.log("API listening on", settings.PORT),
        );
  if (settings.NOTIFICATION_MODE !== "external") startNotifications(settings);
  for (const signal of ["SIGINT", "SIGTERM"])
    process.once(signal, () =>
      server
        ? server.close(async () => {
            await mongoose.disconnect();
          })
        : mongoose.disconnect().then(() => process.exit(0)),
    );
} catch (error) {
  console.error("Startup failed. Check database connectivity and indexes.", error.name);
  process.exit(1);
}
