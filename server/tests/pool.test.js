import { test, expect } from "@jest/globals";
import { config } from "../config/env.js";

const local = {
  MONGODB_URI: "mongodb://127.0.0.1:27017/disposable",
  JWT_SECRET: "x".repeat(48),
  CLIENT_ORIGIN: "http://127.0.0.1:5173",
};

test("pool size defaults to the existing limit and accepts explicit bounded sizes", () => {
  expect(config(local).MONGO_POOL_SIZE).toBe(10);
  for (const size of [1, 18, 30]) {
    expect(config({ ...local, MONGO_POOL_SIZE: String(size) }).MONGO_POOL_SIZE).toBe(size);
  }
});

test("invalid pool sizes fail before connecting", () => {
  for (const value of ["", "0", "-1", "1.5", "31", "large"]) {
    expect(() => config({ ...local, MONGO_POOL_SIZE: value })).toThrow("MONGO_POOL_SIZE");
  }
});
