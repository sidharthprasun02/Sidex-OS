import { execFileSync } from "node:child_process";
if (process.env.NODE_ENV === "production" || process.env.RENDER)
  throw Error("Local use only");
execFileSync(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "build",
    "--mode",
    "synthetic",
    "--outDir",
    "dist/synthetic",
  ],
  {
    cwd: new URL("./client/", import.meta.url),
    env: { ...process.env, VITE_API_URL: "/api", VITE_PLATFORM_ORIGIN: "" },
    stdio: "inherit",
  },
);
if (process.argv.includes("--test")) await import("./client/e2e/colleges.mjs");
else {
  const { colleges } = await import("./server/seed/colleges.js");
  const { campuses, stop } = await colleges(true);
  for (const { origin, credentials } of campuses) {
    console.log(
      origin,
      "Synthetic demo. Save these local credentials privately on first start.",
    );
    console.table(credentials);
  }
  for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, stop);
}
