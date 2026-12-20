import { test } from "@jest/globals";
import express from "express";
import request from "supertest";
import { exportLimit } from "../middleware/requests.js";

test("report quotas are shared across exports and isolated by account", async () => {
  const app = express();
  app.use((req, res, next) => {
    req.user = { _id: req.get("test-user") };
    next();
  });
  app.use(exportLimit(), (req, res) => res.sendStatus(200));
  const get = (path, id = "one") => request(app).get(path).set("test-user", id);
  for (let i = 0; i < 12; i++) await get("/fees/report").expect(200);
  await get("/exams/42/report").expect(429);
  await get("/attendance?report=all").expect(429);
  await get("/attendance").expect(200);
  await get("/fees/report", "two").expect(200);
});
