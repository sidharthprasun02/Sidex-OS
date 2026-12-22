import { crc32 } from "node:zlib";
import { z } from "zod";
export const image = z
  .string()
  .max(95000)
  .regex(/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+=*$/)
  .refine((value) => {
    const bytes = Buffer.from(value.slice(22), "base64");
    if (bytes.length < 33 || bytes.length > 70000 || bytes.toString("ascii", 12, 16) !== "IHDR")
      return false;
    return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)].every((n) => n > 0 && n <= 1024);
  }, "Choose a PNG up to 70 KB and 1024 pixels per side.")
  .or(z.literal(""));

export const portrait = image.refine((value) => {
  if (!value) return true;
  const bytes = Buffer.from(value.slice(22), "base64");
  let data = false;
  for (let pos = 8; pos + 12 <= bytes.length;) {
    const length = bytes.readUInt32BE(pos);
    const type = bytes.toString("ascii", pos + 4, pos + 8);
    const end = pos + 8 + length;
    if (end + 4 > bytes.length || crc32(bytes.subarray(pos + 4, end)) !== bytes.readUInt32BE(end))
      return false;
    if (pos === 8 && (type !== "IHDR" || length !== 13)) return false;
    if (type === "IDAT" && length) data = true;
    if (type === "IEND") return data && length === 0 && end + 4 === bytes.length;
    pos = end + 4;
  }
  return false;
}, "Choose a complete PNG portrait.");
