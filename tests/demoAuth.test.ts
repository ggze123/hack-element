import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DELETE as deleteDemoAuth, POST as postDemoAuth } from "@/app/api/demo-auth/route";
import {
  createDemoSessionToken,
  DEMO_AUTH_COOKIE_NAME,
  resetDemoAuthRateLimitForTest,
  verifyDemoPasscode,
  verifyDemoSessionCookie,
} from "@/lib/server/demoAuth";

describe("demoAuth & /api/demo-auth gate", () => {
  const originalPasscode = process.env.DEMO_PASSCODE;
  const originalSessionSecret = process.env.DEMO_SESSION_SECRET;

  beforeEach(() => {
    resetDemoAuthRateLimitForTest();
    process.env.DEMO_PASSCODE = "123456";
    process.env.DEMO_SESSION_SECRET = "unit-test-secret";
  });

  afterEach(() => {
    resetDemoAuthRateLimitForTest();
    if (originalPasscode === undefined) delete process.env.DEMO_PASSCODE;
    else process.env.DEMO_PASSCODE = originalPasscode;
    if (originalSessionSecret === undefined) delete process.env.DEMO_SESSION_SECRET;
    else process.env.DEMO_SESSION_SECRET = originalSessionSecret;
  });

  it("verifies 6-digit passcode and rejects malformed or wrong inputs", () => {
    expect(verifyDemoPasscode("123456")).toBe(true);
    expect(verifyDemoPasscode(" 123456 ")).toBe(true);
    expect(verifyDemoPasscode("654321")).toBe(false);
    expect(verifyDemoPasscode("12345")).toBe(false);
    expect(verifyDemoPasscode("1234567")).toBe(false);
    expect(verifyDemoPasscode("abcdef")).toBe(false);
    expect(verifyDemoPasscode(null)).toBe(false);
  });

  it("validates signed session tokens and rejects expired or tampered cookies", () => {
    const nowMs = 1_760_000_000_000;
    const token = createDemoSessionToken(nowMs);
    expect(verifyDemoSessionCookie(token, nowMs)).toBe(true);
    expect(verifyDemoSessionCookie(token, nowMs + 1000 * 60 * 60 * 11)).toBe(true);
    expect(verifyDemoSessionCookie(token, nowMs + 1000 * 60 * 60 * 13)).toBe(false);

    const [exp, sig] = token.split(".");
    const tamperedSig = `${sig.slice(0, -1)}${sig.endsWith("a") ? "b" : "a"}`;
    expect(verifyDemoSessionCookie(`${exp}.${tamperedSig}`, nowMs)).toBe(false);
    expect(verifyDemoSessionCookie("invalid-cookie", nowMs)).toBe(false);
    expect(verifyDemoSessionCookie(undefined, nowMs)).toBe(false);
  });

  it("sets HttpOnly session cookie on valid POST, rejects wrong code with 401, clears on DELETE, and rate-limits after 10 failures", async () => {
    const wrongReq = new Request("http://localhost:3000/api/demo-auth", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "198.51.100.10" },
      body: JSON.stringify({ passcode: "999999" }),
    });
    const wrongRes = await postDemoAuth(wrongReq);
    expect(wrongRes.status).toBe(401);
    expect(wrongRes.headers.get("Cache-Control")).toBe("no-store");
    expect(wrongRes.headers.get("Set-Cookie")).toBeNull();

    const okReq = new Request("http://localhost:3000/api/demo-auth", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "198.51.100.10" },
      body: JSON.stringify({ passcode: "123456" }),
    });
    const okRes = await postDemoAuth(okReq);
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("Cache-Control")).toBe("no-store");
    const setCookie = okRes.headers.get("Set-Cookie") ?? "";
    expect(setCookie).toContain(`${DEMO_AUTH_COOKIE_NAME}=`);
    expect(setCookie).toContain("HttpOnly");

    const delRes = await deleteDemoAuth();
    expect(delRes.status).toBe(200);
    expect(delRes.headers.get("Cache-Control")).toBe("no-store");
    const clearedCookie = delRes.headers.get("Set-Cookie") ?? "";
    expect(clearedCookie).toContain(`${DEMO_AUTH_COOKIE_NAME}=`);
    expect(clearedCookie).toContain("Max-Age=0");

    // 10 consecutive failures from same IP trigger 429 on the 11th attempt
    for (let i = 0; i < 10; i += 1) {
      const failRes = await postDemoAuth(
        new Request("http://localhost:3000/api/demo-auth", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-forwarded-for": "203.0.113.55" },
          body: JSON.stringify({ passcode: "000000" }),
        })
      );
      expect(failRes.status).toBe(401);
    }

    const lockedRes = await postDemoAuth(
      new Request("http://localhost:3000/api/demo-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "203.0.113.55" },
        body: JSON.stringify({ passcode: "123456" }),
      })
    );
    expect(lockedRes.status).toBe(429);
  });

  it("rejects cookies forged with DEFAULT_DEMO_PASSCODE_SCRYPT_HEX or DEMO_PASSCODE when DEMO_SESSION_SECRET is unset", () => {
    delete process.env.DEMO_SESSION_SECRET;
    process.env.DEMO_PASSCODE = "654321";
    const nowMs = 1_760_000_000_000;
    const expStr = String(Math.floor(nowMs / 1000) + 3600);

    // Valid token signed by current ephemeral process secret passes
    const valid = createDemoSessionToken(nowMs);
    expect(verifyDemoSessionCookie(valid, nowMs)).toBe(true);

    // Forged with old public fallback scrypt hash or raw DEMO_PASSCODE must fail
    const { createHash } = require("node:crypto") as typeof import("node:crypto");
    for (const weakSecret of [
      "d55fc7c83f70c9cd65a42f89abd6dbd7574c6174313d53d79d4d68e20d1a7fc1",
      "654321",
    ]) {
      const key = createHash("sha256").update(`thunfire-demo-cookie-v1:${weakSecret}`, "utf8").digest();
      const sig = createHmac("sha256", key).update(expStr).digest("hex");
      expect(verifyDemoSessionCookie(`${expStr}.${sig}`, nowMs)).toBe(false);
    }
  });

  it("uses rightmost x-forwarded-for IP so prepended spoofed headers cannot bypass rate limiting", async () => {
    for (let i = 0; i < 10; i += 1) {
      const failRes = await postDemoAuth(
        new Request("http://localhost:3000/api/demo-auth", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-forwarded-for": `10.0.0.${i}, 198.51.100.77`,
          },
          body: JSON.stringify({ passcode: "000000" }),
        })
      );
      expect(failRes.status).toBe(401);
    }

    const lockedRes = await postDemoAuth(
      new Request("http://localhost:3000/api/demo-auth", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "10.0.0.250, 198.51.100.77",
        },
        body: JSON.stringify({ passcode: "123456" }),
      })
    );
    expect(lockedRes.status).toBe(429);
  });
});
