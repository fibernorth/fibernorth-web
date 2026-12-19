import { NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "crypto";
import { getFirestore } from "firebase-admin/firestore";
import { initializeAdminApp } from "@/services/firebase-admin";
import { metaLeadgenChanges, metaSignatureOk, parseMetaLead, type MetaGraphLead, type MetaLeadgenChange } from "@/lib/ad-lead-intake";
import { intakeAdLead, loadAdLeadSettings, noteAdLeadStatus, type IntakeResult } from "@/services/ad-lead-intake";

// Meta Lead Ads webhook (Meta's own lead delivery, no browser and no sheet):
// Meta calls this when someone sends an Instant Form on a FiberNorth ad, and
// the answers are read from the Graph API with the Page's token. Each one
// becomes a lead (source Meta ads, owner from Settings). The marketing
// firm's sheet sync still runs; when the same person's row comes in there it
// is matched to this lead by phone or email, not made twice.
//
// GET  Meta's subscribe check (hub.verify_token must match Settings)
// POST lead deliveries, signed with the app secret (X-Hub-Signature-256)

export const dynamic = "force-dynamic";

const GRAPH_VERSION = "v23.0";
const FULL_FIELDS = "id,created_time,field_data,form_id,ad_id,ad_name,adset_name,campaign_name,is_organic";
const BASIC_FIELDS = "id,created_time,field_data,form_id,ad_id,is_organic";

function same(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const mode = url.searchParams.get("hub.mode") || "";
  const token = url.searchParams.get("hub.verify_token") || "";
  const challenge = url.searchParams.get("hub.challenge") || "";
  const settings = await loadAdLeadSettings(getFirestore(initializeAdminApp()));
  if (mode === "subscribe" && challenge && same(token, settings.metaVerifyToken)) {
    return new Response(challenge.slice(0, 200), { status: 200, headers: { "content-type": "text/plain" } });
  }
  return NextResponse.json({ error: "Forbidden" }, { status: 403 });
}

async function readLead(id: string, token: string, appSecret: string): Promise<MetaGraphLead> {
  const proof = createHmac("sha256", appSecret).update(token).digest("hex");
  const get = async (fields: string) => {
    const res = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(id)}?fields=${fields}&appsecret_proof=${proof}`,
      { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }
    );
    const json = (await res.json().catch(() => ({}))) as MetaGraphLead & { error?: { message?: string } };
    return { ok: res.ok && !json.error, json };
  };
  const full = await get(FULL_FIELDS);
  if (full.ok) return full.json;
  // The ad and campaign names need more access than some tokens have; the
  // answers are what matter.
  const basic = await get(BASIC_FIELDS);
  if (basic.ok) return basic.json;
  throw new Error(`Meta wouldn't give lead ${id}: ${basic.json.error?.message || "no answer"}`);
}

export async function POST(request: Request) {
  const db = getFirestore(initializeAdminApp());
  const settings = await loadAdLeadSettings(db);
  if (!settings.metaAppSecret || !settings.metaPageToken) {
    return NextResponse.json({ error: "Meta lead forms aren't set up. Save the app secret and Page token under Admin -> Settings." }, { status: 409 });
  }
  const raw = await request.text();
  if (!metaSignatureOk(raw, request.headers.get("x-hub-signature-256") || "", settings.metaAppSecret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Bad JSON" }, { status: 400 });
  }

  const changes: MetaLeadgenChange[] = metaLeadgenChanges(body);
  const results: Array<IntakeResult & { leadgenId: string }> = [];
  let failed = 0;
  for (const c of changes) {
    try {
      const lead = parseMetaLead(await readLead(c.leadgenId, settings.metaPageToken, settings.metaAppSecret), c);
      if (!lead) continue;
      const out = await intakeAdLead(db, lead, settings);
      results.push({ ...out, leadgenId: c.leadgenId });
      await noteAdLeadStatus(db, "meta", { result: out.result, ...(out.result === "rejected" ? { error: out.reason } : {}) });
    } catch (e) {
      failed += 1;
      console.error("Meta lead intake failed:", e);
      await noteAdLeadStatus(db, "meta", { error: e instanceof Error ? e.message : "Intake failed" });
    }
  }
  // A failure answers 500 so Meta sends the delivery again; a lead that did
  // save is recognized by its id on the retry and not made twice.
  if (failed) return NextResponse.json({ error: "Some leads could not be saved", results }, { status: 500 });
  return NextResponse.json({ ok: true, results });
}
