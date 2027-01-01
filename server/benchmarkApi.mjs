// Forked only by the disposable benchmark. No external database or listen address.
import { once } from "node:events";
import { monitorEventLoopDelay } from "node:perf_hooks";
import mongoose from "mongoose";
import { createApp } from "./app.js";
import { initAcademic } from "./models/Academic.js";
import { tenantConnection } from "./config/tenant.js";
import { mutationStats } from "./services/registrar.js";

if (!process.send) throw Error("Use benchmark.mjs --isolated --mixed");
process.once("disconnect", () => process.exit());
const [{ uri, config, colleges, servicePool, minutes }] = await once(process, "message");
if (!uri.startsWith("mongodb://127.0.0.1:")) throw Error("Local fixture required");
const app = createApp(config);
await mongoose.connect(uri, {
  maxPoolSize: servicePool ?? 50,
  ...(colleges.length ? { autoCreate: false, autoIndex: false } : {}),
});
if (colleges.length) await Promise.all(colleges.map((t) => tenantConnection(t._id)));
else await initAcademic();
const listener = app.listen({ host: "127.0.0.1", port: 0, backlog: 2048 });
await once(listener, "listening");
const loop = monitorEventLoopDelay({ resolution: 10 });
const waits = new Uint32Array(60001);
let timer, peak, base, retries;
const minutePeaks = Array(minutes).fill(0);
const rss = () => Math.ceil(process.memoryUsage.rss() / 1048576);
mongoose.connection.getClient().on("connectionCheckedOut", (e) => {
  if (timer) waits[Math.min(60000, Math.round(e.durationMS))]++;
});
process.on("message", async (command) => {
  if (command === "start") {
    retries = mutationStats.retries;
    peak = base = rss();
    const start = performance.now();
    timer = setInterval(() => {
      const i = Math.min(minutes - 1, Math.floor((performance.now() - start) / 60000));
      const current = rss();
      minutePeaks[i] = Math.max(minutePeaks[i], current);
      peak = Math.max(peak, current);
    }, 100);
    loop.enable();
    process.send("ready");
  } else if (command === "end") {
    clearInterval(timer);
    loop.disable();
    let rank = Math.ceil(waits.reduce((a, b) => a + b, 0) * 0.95);
    process.send({
      apiPoolSize: servicePool ?? 50,
      minutePeaks,
      apiBaseMiB: base,
      apiPeakMiB: Math.max(peak, rss()),
      apiEndMiB: rss(),
      loopP95Ms: Math.round(loop.percentile(95) / 1e6),
      poolWaitP95: waits.findIndex((n) => (rank -= n) <= 0),
      retries: mutationStats.retries - retries,
    });
  } else if (command === "close") {
    listener.close();
    await mongoose.disconnect();
    process.disconnect();
  }
});
process.send(listener.address().port);
