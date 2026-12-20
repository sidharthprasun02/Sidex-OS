const express = require("express");
const cors = require("cors");
const router = require("./routes/userRouter");

module.exports = function createApp(store, secret, origin) {
  const app = express();
  app.disable("x-powered-by");
  if (process.env.RENDER) app.set("trust proxy", 1);
  app.use(cors({origin: origin.split(",").map(s => s.trim())}));
  app.use("/courses", express.json({limit:"128kb"}));
  app.use(express.json({limit:"12kb"}));
  app.get("/health", (_, res) => {
    const ready = store.ready();
    res.status(ready ? 200 : 503).json({ready});
  });
  app.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    req.body ??= {};
    next();
  });
  app.use(router(store, secret));
  app.use((error, req, res, next) => {
    if (error.code === 11000) return res.status(409).json({message:"Account details already in use."});
    if (error.status === 400 || error.status === 413)
      return res.status(error.status).json({message:"Invalid request."});
    console.error("Request failed", error.name);
    res.status(500).json({message:"Service unavailable. Try again later."});
  });
  return app;
};
