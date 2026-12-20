import mongoose from "mongoose";
import { startNotifications } from "./services/notifications.js";
import { config } from "./config/env.js";
import { createApp } from "./app.js";
import { User } from "./models/User.js";
import { Session } from "./models/Session.js";
import { initAcademic } from "./models/Academic.js";
const settings = config();
try {
  await mongoose.connect(settings.MONGODB_URI, { maxPoolSize: 10 });
  await Promise.all([User.init(), Session.init(), initAcademic()]);
  const server = createApp(settings).listen(settings.PORT, "0.0.0.0", () =>
    console.log("API listening on", settings.PORT),
  );
  startNotifications(settings);
  for (const signal of ["SIGINT", "SIGTERM"])
    process.once(signal, () =>
      server.close(async () => {
        await mongoose.disconnect();
      }),
    );
} catch (error) {
  console.error("Startup failed. Check database connectivity and indexes.", error.name);
  process.exit(1);
}
