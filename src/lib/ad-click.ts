// Ad click attribution (Bill, Dec 2026): every lead that came from a Google,
// Meta or TikTok ad click is tagged with that source in the CRM, so the Leads page
// and the cost-per-lead numbers show where real leads came from.
//
// The browser keeps the click IDs from the landing URL for 90 days (the same
// window Google Ads uses), and the quote forms send them with the request.
// The gclid is also stored on the lead so real leads can later be uploaded
// to Google Ads as offline conversions if that's ever wanted.

import type { LeadSource } from "@/lib/leads";

export interface AdClick {
  gclid?: string;
  gbraid?: string;
  wbraid?: string;
  fbclid?: string;
  /** TikTok ad click id. */
  ttclid?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  /** Landing time, ISO. */
  at?: string;
}

const STORAGE_KEY = "fn_ad_click";
const KEEP_MS = 90 * 24 * 60 * 60 * 1000;
const PARAMS: [keyof AdClick, string][] = [
  ["gclid", "gclid"],
  ["gbraid", "gbraid"],
  ["wbraid", "wbraid"],
  ["fbclid", "fbclid"],
  ["ttclid", "ttclid"],
  ["utmSource", "utm_source"],
  ["utmMedium", "utm_medium"],
  ["utmCampaign", "utm_campaign"],
];

/** Reads ad click IDs from a landing URL's query string. Null when there are none. */
export function adClickFromSearch(search: string, now: Date = new Date()): AdClick | null {
  const params = new URLSearchParams(search);
  const click: AdClick = {};
  for (const [key, param] of PARAMS) {
    const value = params.get(param)?.trim();
    if (value) (click as Record<string, string>)[key] = value.slice(0, 300);
  }
  if (Object.keys(click).length === 0) return null;
  click.at = now.toISOString();
  return click;
}

/** Browser only: remembers this landing's ad click, if the URL has one. */
export function rememberAdClick(): void {
  try {
    const click = adClickFromSearch(window.location.search);
    if (click) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(click));
  } catch {
    // Storage can be off (private mode); attribution is best effort.
  }
}

/** Browser only: the remembered ad click, if it is under 90 days old. */
export function readAdClick(now: Date = new Date()): AdClick | undefined {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return undefined;
    const click = JSON.parse(raw) as AdClick;
    const at = click.at ? Date.parse(click.at) : NaN;
    if (!Number.isFinite(at) || now.getTime() - at > KEEP_MS) return undefined;
    return click;
  } catch {
    return undefined;
  }
}

/** The CRM lead source an ad click points to, or null for a plain website lead. */
export function sourceFromAdClick(click: AdClick | null | undefined): LeadSource | null {
  if (!click) return null;
  if (click.gclid || click.gbraid || click.wbraid) return "google-ads";
  const src = (click.utmSource || "").toLowerCase();
  const medium = (click.utmMedium || "").toLowerCase();
  const paid = ["cpc", "ppc", "paid", "paidsearch", "paid_search", "paid-social", "paid_social", "paidsocial"].includes(medium);
  if (src === "google" && paid) return "google-ads";
  if (click.ttclid) return "tiktok-ads";
  if (src === "tiktok" && (paid || !medium)) return "tiktok-ads";
  if (click.fbclid) return "meta-ads";
  if (["facebook", "fb", "instagram", "ig", "meta"].includes(src) && paid) return "meta-ads";
  return null;
}
