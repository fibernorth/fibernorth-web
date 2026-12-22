// The website interest form (fibernorth.com/contact). It used to be a quote
// request and made a draft quote for every visitor; now it only makes (or
// adds to) a lead, so the office calls first and quotes later. The map the
// person drew and any photo they attached live on the lead until a quote is
// started from it (createQuoteForLead copies them onto the first quote).

import type { MapAnnotation } from "@/lib/types";

/** True when the person actually drew or marked something on the map. */
export function drewSomething(a: Partial<MapAnnotation> | null | undefined): boolean {
  if (!a || typeof a !== "object") return false;
  const paths = Array.isArray(a.paths) ? a.paths : [];
  const markers = Array.isArray(a.markers) ? a.markers : [];
  const polygons = Array.isArray(a.polygons) ? a.polygons : [];
  const labels = Array.isArray(a.labels) ? a.labels : [];
  return (
    paths.some((p) => Array.isArray(p?.points) && p.points.length >= 2) ||
    markers.length > 0 ||
    polygons.some((p) => Array.isArray(p?.points) && p.points.length >= 3) ||
    labels.some((l) => (l?.text || "").trim() !== "")
  );
}

/** The history line on the lead: "Interest form from the website via TikTok ads (drew a map, attached a photo): ..." */
export function interestActivityText(opts: {
  viaLabel?: string;
  drew: boolean;
  photo: boolean;
  description?: string;
  matchedBy?: "phone" | "email" | string;
}): string {
  const extras = [opts.drew ? "drew a map" : "", opts.photo ? "attached a photo or plan" : ""].filter(Boolean);
  let t = "Interest form from the website";
  if (opts.viaLabel) t += ` via ${opts.viaLabel}`;
  if (opts.matchedBy) t += ` (same ${opts.matchedBy} as this lead)`;
  if (extras.length) t += ` (${extras.join(", ")})`;
  const d = (opts.description || "").trim();
  if (d) t += `: ${d.slice(0, 300)}`;
  return t;
}

/** Drawing and photo fields for the lead. Nothing drawn or attached = no keys. */
export function interestDrawingFields(opts: {
  mapAnnotation: MapAnnotation | null | undefined;
  photoUrl?: string;
  at: string;
}): { siteDrawing?: MapAnnotation; siteDrawingAt?: string; photo?: string } {
  const out: { siteDrawing?: MapAnnotation; siteDrawingAt?: string; photo?: string } = {};
  if (opts.mapAnnotation && drewSomething(opts.mapAnnotation)) {
    out.siteDrawing = opts.mapAnnotation;
    out.siteDrawingAt = opts.at;
  }
  if (opts.photoUrl) out.photo = opts.photoUrl;
  return out;
}
