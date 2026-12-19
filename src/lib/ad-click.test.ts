import { describe, expect, it } from "vitest";
import { adClickFromSearch, sourceFromAdClick } from "@/lib/ad-click";

describe("adClickFromSearch", () => {
  it("reads click IDs and UTMs from the landing URL", () => {
    const now = new Date("2026-12-16T12:00:00Z");
    expect(adClickFromSearch("?gclid=abc123&utm_source=google&utm_medium=cpc", now)).toEqual({
      gclid: "abc123",
      utmSource: "google",
      utmMedium: "cpc",
      at: "2026-12-16T12:00:00.000Z",
    });
  });

  it("returns null for a plain visit", () => {
    expect(adClickFromSearch("")).toBeNull();
    expect(adClickFromSearch("?page=2")).toBeNull();
  });
});

describe("sourceFromAdClick", () => {
  it("tags Google ad clicks", () => {
    expect(sourceFromAdClick({ gclid: "x" })).toBe("google-ads");
    expect(sourceFromAdClick({ gbraid: "x" })).toBe("google-ads");
    expect(sourceFromAdClick({ wbraid: "x" })).toBe("google-ads");
    expect(sourceFromAdClick({ utmSource: "google", utmMedium: "cpc" })).toBe("google-ads");
  });

  it("tags Meta ad clicks", () => {
    expect(sourceFromAdClick({ fbclid: "x" })).toBe("meta-ads");
    expect(sourceFromAdClick({ utmSource: "facebook", utmMedium: "paid" })).toBe("meta-ads");
  });

  it("tags TikTok ad clicks", () => {
    expect(sourceFromAdClick({ ttclid: "x" })).toBe("tiktok-ads");
    expect(sourceFromAdClick({ utmSource: "tiktok", utmMedium: "paid" })).toBe("tiktok-ads");
    expect(sourceFromAdClick({ utmSource: "tiktok" })).toBe("tiktok-ads");
    // A post on FiberNorth's own TikTok profile isn't an ad.
    expect(sourceFromAdClick({ utmSource: "tiktok", utmMedium: "social" })).toBeNull();
    expect(adClickFromSearch("?ttclid=abc")?.ttclid).toBe("abc");
  });

  it("leaves everything else as a plain website lead", () => {
    expect(sourceFromAdClick(undefined)).toBeNull();
    expect(sourceFromAdClick({ utmSource: "google", utmMedium: "organic" })).toBeNull();
    expect(sourceFromAdClick({ utmSource: "direct-mail", utmMedium: "letter" })).toBeNull();
  });
});
