import { describe, expect, it } from "vitest";
import { drewSomething, interestActivityText, interestDrawingFields } from "./interest-form";
import type { MapAnnotation } from "./types";

const base: MapAnnotation = { center: { lat: 44.7, lng: -85.6 }, zoom: 19, markers: [], paths: [], polygons: [] };

describe("drewSomething", () => {
  it("is false for an empty map or none", () => {
    expect(drewSomething(null)).toBe(false);
    expect(drewSomething(base)).toBe(false);
    expect(drewSomething({ ...base, paths: [{ type: "bore-path", points: [{ lat: 1, lng: 1 }], color: "" }] })).toBe(false);
  });
  it("is true for a line, a marker or a note", () => {
    expect(
      drewSomething({ ...base, paths: [{ type: "bore-path", points: [{ lat: 1, lng: 1 }, { lat: 1.1, lng: 1 }], color: "" }] })
    ).toBe(true);
    expect(drewSomething({ ...base, markers: [{ type: "well", position: { lat: 1, lng: 1 } }] })).toBe(true);
    expect(drewSomething({ ...base, labels: [{ position: { lat: 1, lng: 1 }, text: "big oak" }] })).toBe(true);
    expect(drewSomething({ ...base, labels: [{ position: { lat: 1, lng: 1 }, text: "  " }] })).toBe(false);
  });
});

describe("interestActivityText", () => {
  it("says where it came from and what they sent", () => {
    expect(interestActivityText({ drew: false, photo: false })).toBe("Interest form from the website");
    expect(
      interestActivityText({ viaLabel: "TikTok ads", drew: true, photo: true, description: "water line to the barn" })
    ).toBe("Interest form from the website via TikTok ads (drew a map, attached a photo or plan): water line to the barn");
    expect(interestActivityText({ drew: false, photo: false, matchedBy: "phone" })).toBe(
      "Interest form from the website (same phone as this lead)"
    );
  });
});

describe("interestDrawingFields", () => {
  it("keeps only a real drawing and the photo", () => {
    expect(interestDrawingFields({ mapAnnotation: base, at: "t" })).toEqual({});
    const drawn = { ...base, markers: [{ type: "well" as const, position: { lat: 1, lng: 1 } }] };
    expect(interestDrawingFields({ mapAnnotation: drawn, photoUrl: "https://x", at: "t" })).toEqual({
      siteDrawing: drawn,
      siteDrawingAt: "t",
      photo: "https://x",
    });
  });
});
