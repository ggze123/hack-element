import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

export const DEMO_AUTH_COOKIE_NAME = "thunfire_demo_auth";
export const DEMO_SESSION_TTL_SEC = 60 * 60 * 12;

const DEMO_HASH_SALT = "thunfire-demo-gate-v1";
const DEFAULT_DEMO_PASSCODE_SCRYPT_HEX =
  "d55fc7c83f70c9cd65a42f89abd6dbd7574c6174313d53d79d4d68e20d1a7fc1";
const EPHEMERAL_SESSION_SECRET = randomBytes(32).toString("hex");

const MAX_FAILED_ATTEMPTS = 10;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const MAX_RATE_ENTRIES = 500;

interface RateLimitEntry {
  fails: number;
  resetAtMs: number;
}

const failedAttemptsByIp = new Map<string, RateLimitEntry>();

export function resetDemoAuthRateLimitForTest(): void {
  failedAttemptsByIp.clear();
}

export function isDemoAuthRateLimited(ip: string, nowMs: number = Date.now()): boolean {
  const entry = failedAttemptsByIp.get(ip);
  if (!entry) return false;
  if (nowMs >= entry.resetAtMs) {
    failedAttemptsByIp.delete(ip);
    return false;
  }
  return entry.fails >= MAX_FAILED_ATTEMPTS;
}

export function recordDemoAuthFailure(ip: string, nowMs: number = Date.now()): void {
  const existing = failedAttemptsByIp.get(ip);
  if (existing && nowMs < existing.resetAtMs) {
    existing.fails += 1;
    failedAttemptsByIp.delete(ip);
    failedAttemptsByIp.set(ip, existing);
    return;
  }
  if (failedAttemptsByIp.size >= MAX_RATE_ENTRIES) {
    const oldestKey = failedAttemptsByIp.keys().next().value;
    if (oldestKey !== undefined) failedAttemptsByIp.delete(oldestKey);
  }
  failedAttemptsByIp.set(ip, { fails: 1, resetAtMs: nowMs + RATE_LIMIT_WINDOW_MS });
}

export function clearDemoAuthFailures(ip: string): void {
  failedAttemptsByIp.delete(ip);
}

function sha256(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

function getSessionSigningKey(): Buffer {
  const secret = process.env.DEMO_SESSION_SECRET?.trim() || EPHEMERAL_SESSION_SECRET;
  return sha256(`thunfire-demo-cookie-v1:${secret}`);
}

/**
 * Verifies a 6-digit passcode against DEMO_PASSCODE (if configured) or the scrypt hash.
 */
export function verifyDemoPasscode(given: unknown): boolean {
  if (typeof given !== "string") return false;
  const trimmed = given.trim();
  if (!/^\d{6}$/.test(trimmed)) return false;

  const envOverride = process.env.DEMO_PASSCODE?.trim();
  if (envOverride) {
    return timingSafeEqual(sha256(trimmed), sha256(envOverride));
  }

  const derived = scryptSync(trimmed, DEMO_HASH_SALT, 32);
  const expected = Buffer.from(DEFAULT_DEMO_PASSCODE_SCRYPT_HEX, "hex");
  return derived.length === expected.length && timingSafeEqual(derived, expected);
}

/**
 * Issues a signed session token (`expSec.hmacHex`) valid for 12 hours.
 */
export function createDemoSessionToken(nowMs: number = Date.now()): string {
  const expSec = Math.floor(nowMs / 1000) + DEMO_SESSION_TTL_SEC;
  const expStr = String(expSec);
  const sigHex = createHmac("sha256", getSessionSigningKey()).update(expStr).digest("hex");
  return `${expStr}.${sigHex}`;
}

/**
 * Validates the signed session cookie in constant time and checks expiration.
 */
export function verifyDemoSessionCookie(
  cookieValue: string | undefined | null,
  nowMs: number = Date.now()
): boolean {
  if (typeof cookieValue !== "string" || !cookieValue.includes(".")) return false;
  const parts = cookieValue.split(".");
  if (parts.length !== 2) return false;

  const [expStr, sigHex] = parts;
  if (!expStr || !/^\d+$/.test(expStr)) return false;
  if (!sigHex || !/^[0-9a-f]{64}$/i.test(sigHex)) return false;

  const expSec = Number(expStr);
  if (!Number.isSafeInteger(expSec) || expSec <= Math.floor(nowMs / 1000)) {
    return false;
  }

  const expectedHex = createHmac("sha256", getSessionSigningKey()).update(expStr).digest("hex");
  const actualBuf = Buffer.from(sigHex.toLowerCase(), "hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");
  return actualBuf.length === expectedBuf.length && timingSafeEqual(actualBuf, expectedBuf);
}
