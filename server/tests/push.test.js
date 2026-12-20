import { test, expect } from "@jest/globals";
import { generateKeyPairSync, verify } from "node:crypto";
import { broadcastable, identity, provider, authorization } from "../services/push.js";
test("only important campus-wide notices trigger alerts", () => {
  expect(broadcastable({ important: true })).toBe(true);
  expect(broadcastable({})).toBe(false);
  for (const key of ["course", "department", "batch", "role"])
    expect(broadcastable({ important: true, [key]: "target" })).toBe(false);
});
test("restrict providers and sign for the exact origin", () => {
  for (const bad of [
    "http://fcm.googleapis.com/a",
    "https://example.org/x",
    "https://fcm.googleapis.com.example.org/a",
    "https://web.push.apple.com:9000/a",
  ])
    expect(provider(bad)).toBe(false);
  const endpoint = "https://fcm.googleapis.com/fcm/send/test";
  expect(provider(endpoint)).toBe(true);
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const id = identity({
    PUSH_CONTACT: "mailto:test@example.org",
    PUSH_PRIVATE_KEY: privateKey.export({ type: "pkcs8", format: "der" }).toString("base64"),
  });
  const [header, claims, sig] = authorization(id, endpoint).split("t=")[1].split(",")[0].split(".");
  expect(JSON.parse(Buffer.from(claims, "base64url")).aud).toBe("https://fcm.googleapis.com");
  expect(
    verify(
      "sha256",
      Buffer.from(header + "." + claims),
      { key: publicKey, dsaEncoding: "ieee-p1363" },
      Buffer.from(sig, "base64url"),
    ),
  ).toBe(true);
});
