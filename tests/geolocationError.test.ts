import { describe, expect, it } from "vitest";
import { assertNoForbiddenEntities } from "@/lib/compliance/forbiddenGuard";
import {
  describeGeolocationError,
  isLikelyDesktopDevice,
} from "@/lib/geo/geolocationError";

describe("isLikelyDesktopDevice", () => {
  it("identifies Windows laptops/desktops vs iPhone, iPad Chrome, iPadOS desktop UA, and Android", () => {
    expect(
      isLikelyDesktopDevice({
        userAgent:
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        maxTouchPoints: 0,
        pointerCoarse: false,
      })
    ).toBe(true);

    expect(
      isLikelyDesktopDevice({
        userAgent:
          "Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
        maxTouchPoints: 5,
        pointerCoarse: true,
      })
    ).toBe(false);

    // iPadOS Safari / Chrome requesting desktop site uses Macintosh UA with touch points
    expect(
      isLikelyDesktopDevice({
        userAgent:
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
        maxTouchPoints: 5,
        pointerCoarse: true,
      })
    ).toBe(false);

    expect(
      isLikelyDesktopDevice({
        userAgent:
          "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
        maxTouchPoints: 5,
        pointerCoarse: true,
      })
    ).toBe(false);
  });
});

describe("describeGeolocationError", () => {
  it("gives explicit HTTPS, iPad Chrome OS Settings, and timeout/unavailable guidance", () => {
    const insecure = describeGeolocationError({ isSecureContext: false, code: 1 });
    expect(insecure).toContain("HTTPS");
    assertNoForbiddenEntities(insecure);

    const ipadChromeDenied = describeGeolocationError({
      code: 1,
      isSecureContext: true,
      userAgent:
        "Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
      maxTouchPoints: 5,
    });
    expect(ipadChromeDenied).toContain("Chrome");
    expect(ipadChromeDenied).toContain("การตั้งค่า");
    expect(ipadChromeDenied).toContain("ตำแหน่งที่ตั้งจริง");
    assertNoForbiddenEntities(ipadChromeDenied);

    const genericDenied = describeGeolocationError({
      code: 1,
      isSecureContext: true,
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0",
      maxTouchPoints: 0,
    });
    expect(genericDenied).toContain("ตั้งค่าข้างช่อง URL");
    assertNoForbiddenEntities(genericDenied);

    const unavailable = describeGeolocationError({ code: 2, isSecureContext: true });
    expect(unavailable).toContain("ไม่พบ");

    const timeout = describeGeolocationError({ code: 3, isSecureContext: true });
    expect(timeout).toContain("เวลานาน");
  });
});
