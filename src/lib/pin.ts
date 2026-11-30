import crypto from "node:crypto";

/** Numeric delivery PIN of the configured length (setting pin_length). */
export function generatePin(length: number): string {
  const n = Math.max(3, Math.min(8, length));
  let out = "";
  for (let i = 0; i < n; i++) out += crypto.randomInt(0, 10).toString();
  return out;
}

export function randomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("hex");
}

export function sha256(s: string): string {
  return crypto.createHash("sha256").update(s).digest("hex");
}
