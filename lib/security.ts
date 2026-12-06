import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { Query } from "./db";

const derive = promisify(scrypt);
export const token = () => randomBytes(32).toString("base64url");
export const hash = (value: string) => createHash("sha256").update(value).digest("hex");
export class Problem extends Error {
  constructor(public code: string, public status = 400) { super(code); }
}
export function requireValue<T>(value: T | null | undefined | false, code = "invalid", status = 400): T {
  if (value === undefined || value === null || value === false) throw new Problem(code,status);
  return value;
}
export function safeEqual(a: string, b: string) {
  const left = Buffer.from(a), right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left,right);
}
export async function passwordHash(password: string) {
  const salt = randomBytes(16).toString("hex");
  const key = await derive(password,salt,64) as Buffer;
  return salt + ":" + key.toString("hex");
}
export async function verifyPassword(password: string, stored?: string | null) {
  const [salt, expected] = (stored || "00000000000000000000000000000000:").split(":");
  const key = await derive(password,salt,64) as Buffer;
  return Boolean(stored && safeEqual(key.toString("hex"),expected));
}
export async function limit(q: Query,key: string,count: number, period = 60_000) {
  const bucket = Math.floor(Date.now()/period)*period;
  const result = await q<{count:number}>(
    "INSERT INTO rate_limits(key,bucket) VALUES($1,$2) ON CONFLICT(key,bucket) DO UPDATE SET count=rate_limits.count+1 RETURNING count",
    [hash(key),bucket]
  );
  return result.rows[0].count <= count;
}
