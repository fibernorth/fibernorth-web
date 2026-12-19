import { NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { getFirestore } from "firebase-admin/firestore";
import { initializeAdminApp } from "@/services/firebase-admin";
import { rateLimit } from "@/lib/rate-limit";
import { parseGoogleLead, type GoogleLeadBody } from "@/lib/ad-lead-intake";
import { intakeAdLead, loadAdLeadSettings, noteAdLeadStatus } from "@/services/ad-lead-intake";

// Google Ads lead form webhook: each lead someone sends on a lead form asset
// becomes a lead in the CRM (source Google ads, owner from Settings).
//
// Setup in Google Ads: the lead form asset -> "Lead delivery option" ->
// Webhook URL https://fibernorth.com/api/leads/google and the key saved under
// Admin -> Settings -> Ad lead forms. "Send test data" checks the link
// without making a lead.

export const dynamic = "force-dynamic";

const RATE = { limit: 120, windowMs: 10 * 60_000 };

function keyMatches(given: string, expected: string): boolean {
  if (!given || !expected || given.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

export async function POST(request: Request) {
  const db = getFirestore(initializeAdminApp());
  let body: GoogleLeadBody;
  try {
    body = (await request.json()) as GoogleLeadBody;
  } catch {
    return NextResponse.json({ error: "Bad JSON" }, { status: 400 });
  }
  const settings = await loadAdLeadSettings(db);
  if (!settings.googleKey) {
    return NextResponse.json({ error: "Google lead forms aren't set up. Save the key under Admin -> Settings." }, { status: 409 });
  }
  const given = typeof body?.google_key === "string" ? body.google_key : "";
  if (!keyMatches(given, settings.googleKey)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const limited = await rateLimit({ bucket: "ad-leads-google", key: settings.googleKey, ...RATE });
  if (limited.limited) {
    return NextResponse.json({ error: "Too many requests. Try again later." }, { status: 429 });
  }

  const lead = parseGoogleLead(body);
  if (!lead) return NextResponse.json({ error: "No lead_id" }, { status: 400 });
  if (lead.isTest) {
    await noteAdLeadStatus(db, "google", { test: true });
    return NextResponse.json({ ok: true, test: true });
  }
  try {
    const out = await intakeAdLead(db, lead, settings);
    await noteAdLeadStatus(db, "google", { result: out.result, ...(out.result === "rejected" ? { error: out.reason } : {}) });
    return NextResponse.json({ ok: true, ...out });
  } catch (e) {
    console.error("Google lead form intake failed:", e);
    await noteAdLeadStatus(db, "google", { error: e instanceof Error ? e.message : "Intake failed" });
    return NextResponse.json({ error: "Could not save the lead" }, { status: 500 });
  }
}
