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

  it("tags a landing from the Dec 2026 Meta ad", () => {
    const click = adClickFromSearch(
      "?utm_source=facebook&utm_medium=paid_social&utm_campaign=no_trench_videos_dec26&fbclid=IwAR0abc"
    );
    expect(click).toMatchObject({ fbclid: "IwAR0abc", utmSource: "facebook", utmCampaign: "no_trench_videos_dec26" });
    expect(sourceFromAdClick(click)).toBe("meta-ads");
    // Facebook doesn't always add its click ID, so the link's own tags are enough.
    expect(sourceFromAdClick({ ...click, fbclid: undefined })).toBe("meta-ads");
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
