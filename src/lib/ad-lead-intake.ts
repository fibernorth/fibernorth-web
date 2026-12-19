// Ad lead forms straight into the CRM (Bill, Dec 2026): a lead someone fills
// in on a Meta (Facebook / Instagram) or Google Ads lead form lands in the
// pipeline by itself, tagged with where it came from, owned by Maddy unless
// Settings says otherwise. Pure code; the routes are
// src/app/api/leads/meta and src/app/api/leads/google, the writes are in
// src/services/ad-lead-intake.ts.
//
// Same person twice (same phone or email as one lead already in the CRM):
// the new form goes on that lead instead of making a second one, like a
// website quote does. The same form delivered twice (a platform retry) is
// recognized by its id and changes nothing.

import { createHash, createHmac, timingSafeEqual } from "crypto";
import { phoneKey, type Lead, type LeadActivity, type LeadSource } from "@/lib/leads";

export type AdPlatform = "meta" | "google";

export const PLATFORM_SOURCE: Record<AdPlatform, LeadSource> = {
  meta: "meta-ads",
  google: "google-ads",
};

export const PLATFORM_LABEL: Record<AdPlatform, string> = {
  meta: "Meta ads",
  google: "Google ads",
};

/** Owner of new leads when Settings names nobody (Bill, Dec 18: Maddy owns the open leads). */
export const DEFAULT_LEAD_OWNER = "Maddy";

/** One lead form, the same shape whichever platform sent it. */
export interface AdLead {
  platform: AdPlatform;
  /** The platform's id for this one submission. */
  formLeadId: string;
  name: string;
  phone: string;
  email: string;
  city: string;
  address: string;
  /** Answers to the form's own questions, as "Question: answer". */
  answers: string[];
  campaign: string;
  adSet: string;
  creative: string;
  formId: string;
  /** When the person sent the form (ISO), blank when the platform didn't say. */
  submittedAt: string;
  /** A test lead from the platform's "send test data" button. */
  isTest: boolean;
}

/** Stable id for a form lead: "meta:<leadgen id>" / "google:<lead id>". */
export function adExternalId(platform: AdPlatform, formLeadId: string): string {
  return `${platform}:${formLeadId}`;
}

/** Firestore id for a lead made from a form (create() on it makes a retry harmless). */
export function adLeadDocId(externalId: string): string {
  return `ad_${createHash("sha256").update(externalId).digest("hex").slice(0, 24)}`;
}

const clip = (s: unknown, n: number) => (typeof s === "string" ? s.trim().replace(/\s+/g, " ").slice(0, n) : "");

/** "where_does_the_line_need_to_go?" -> "Where does the line need to go?" */
export function questionLabel(key: string): string {
  const s = key.replace(/[_]+/g, " ").replace(/\s+/g, " ").trim();
  return s ? s[0].toUpperCase() + s.slice(1) : "";
}

// ---- Google Ads lead form webhook -------------------------------------------
// Google posts one JSON body per lead to the webhook URL set on the lead form
// asset, with the key typed there in google_key. A test from the form's
// "Send test data" button has is_test: true.

export interface GoogleLeadBody {
  lead_id?: unknown;
  google_key?: unknown;
  is_test?: unknown;
  form_id?: unknown;
  campaign_id?: unknown;
  adgroup_id?: unknown;
  creative_id?: unknown;
  gcl_id?: unknown;
  lead_submit_time?: unknown;
  user_column_data?: unknown;
}

const GOOGLE_COLUMNS: Record<string, "name" | "first" | "last" | "phone" | "email" | "city" | "street" | "zip" | "skip"> = {
  FULL_NAME: "name",
  FIRST_NAME: "first",
  LAST_NAME: "last",
  PHONE_NUMBER: "phone",
  WORK_PHONE: "phone",
  EMAIL: "email",
  WORK_EMAIL: "email",
  CITY: "city",
  STREET_ADDRESS: "street",
  POSTAL_CODE: "zip",
  REGION: "skip",
  COUNTRY: "skip",
};

const idText = (v: unknown) => (typeof v === "number" || typeof v === "string" ? String(v).trim().slice(0, 100) : "");

export function parseGoogleLead(body: GoogleLeadBody): AdLead | null {
  const leadId = idText(body.lead_id);
  if (!leadId) return null;
  const f = { name: "", first: "", last: "", phone: "", email: "", city: "", street: "", zip: "" };
  const answers: string[] = [];
  const cols = Array.isArray(body.user_column_data) ? body.user_column_data.slice(0, 60) : [];
  for (const c of cols as Array<Record<string, unknown>>) {
    if (!c || typeof c !== "object") continue;
    const id = clip(c.column_id, 100).toUpperCase();
    const value = clip(c.string_value, 1000);
    if (!value) continue;
    const slot = GOOGLE_COLUMNS[id];
    if (slot === "skip") continue;
    if (slot) {
      if (!f[slot]) f[slot] = value;
      continue;
    }
    const label = clip(c.column_name, 200) || questionLabel(id.toLowerCase());
    answers.push(`${label}: ${value}`);
  }
  const name = f.name || [f.first, f.last].filter(Boolean).join(" ");
  const submitted = clip(body.lead_submit_time, 40);
  const at = submitted && Number.isFinite(Date.parse(submitted)) ? new Date(Date.parse(submitted)).toISOString() : "";
  return {
    platform: "google",
    formLeadId: leadId,
    name: name.slice(0, 200),
    phone: f.phone.slice(0, 40),
    email: f.email.toLowerCase().slice(0, 200),
    city: f.city.slice(0, 100),
    address: [f.street, f.city, f.zip].filter(Boolean).join(", ").slice(0, 300),
    answers,
    campaign: idText(body.campaign_id),
    adSet: idText(body.adgroup_id),
    creative: idText(body.creative_id),
    formId: idText(body.form_id),
    submittedAt: at,
    isTest: body.is_test === true || body.is_test === "true",
  };
}

// ---- Meta Lead Ads ------------------------------------------------------------
// Meta's webhook only says a lead exists ("leadgen" change with its id); the
// answers are read from the Graph API with the Page's token.

export interface MetaLeadgenChange {
  leadgenId: string;
  pageId: string;
  formId: string;
  adId: string;
}

/** The leadgen ids in one webhook delivery (a delivery can carry several). */
export function metaLeadgenChanges(body: unknown): MetaLeadgenChange[] {
  const out: MetaLeadgenChange[] = [];
  const b = body as { object?: unknown; entry?: unknown };
  if (!b || b.object !== "page" || !Array.isArray(b.entry)) return out;
  for (const e of b.entry.slice(0, 100) as Array<{ changes?: unknown }>) {
    if (!e || !Array.isArray(e.changes)) continue;
    for (const c of e.changes.slice(0, 100) as Array<{ field?: unknown; value?: Record<string, unknown> }>) {
      if (!c || c.field !== "leadgen" || !c.value) continue;
      const leadgenId = idText(c.value.leadgen_id);
      if (!leadgenId || !/^\d+$/.test(leadgenId)) continue;
      if (out.some((x) => x.leadgenId === leadgenId)) continue;
      out.push({
        leadgenId,
        pageId: idText(c.value.page_id),
        formId: idText(c.value.form_id),
        adId: idText(c.value.ad_id),
      });
    }
  }
  return out;
}

/** The lead as the Graph API returns it (GET /{leadgen-id}). */
export interface MetaGraphLead {
  id?: unknown;
  created_time?: unknown;
  field_data?: unknown;
  form_id?: unknown;
  ad_id?: unknown;
  ad_name?: unknown;
  adset_name?: unknown;
  campaign_name?: unknown;
  is_organic?: unknown;
}

const META_FIELDS: Record<string, "name" | "first" | "last" | "phone" | "email" | "city" | "street" | "zip" | "skip"> = {
  full_name: "name",
  first_name: "first",
  last_name: "last",
  phone_number: "phone",
  phone: "phone",
  email: "email",
  work_email: "email",
  city: "city",
  street_address: "street",
  zip_code: "zip",
  post_code: "zip",
  postal_code: "zip",
  state: "skip",
  province: "skip",
  country: "skip",
};

export function parseMetaLead(lead: MetaGraphLead, change?: Partial<MetaLeadgenChange>): AdLead | null {
  const id = idText(lead.id) || change?.leadgenId || "";
  if (!id) return null;
  const f = { name: "", first: "", last: "", phone: "", email: "", city: "", street: "", zip: "" };
  const answers: string[] = [];
  const data = Array.isArray(lead.field_data) ? lead.field_data.slice(0, 60) : [];
  for (const d of data as Array<{ name?: unknown; values?: unknown }>) {
    if (!d || typeof d.name !== "string") continue;
    const values = Array.isArray(d.values) ? d.values.map((v) => clip(v, 1000)).filter(Boolean) : [];
    const value = values.join(", ");
    if (!value) continue;
    const key = d.name.trim().toLowerCase();
    const slot = META_FIELDS[key];
    if (slot === "skip") continue;
    if (slot) {
      if (!f[slot]) f[slot] = value;
      continue;
    }
    answers.push(`${questionLabel(d.name)}: ${value}`);
  }
  const name = f.name || [f.first, f.last].filter(Boolean).join(" ");
  const created = clip(lead.created_time, 40);
  const at = created && Number.isFinite(Date.parse(created)) ? new Date(Date.parse(created)).toISOString() : "";
  return {
    platform: "meta",
    formLeadId: id,
    name: name.slice(0, 200),
    phone: f.phone.slice(0, 40),
    email: f.email.toLowerCase().slice(0, 200),
    city: f.city.slice(0, 100),
    address: [f.street, f.city, f.zip].filter(Boolean).join(", ").slice(0, 300),
    answers,
    campaign: clip(lead.campaign_name, 200),
    adSet: clip(lead.adset_name, 200),
    creative: clip(lead.ad_name, 200) || idText(lead.ad_id) || change?.adId || "",
    formId: idText(lead.form_id) || change?.formId || "",
    submittedAt: at,
    isTest: false,
  };
}

/** True when a Meta webhook delivery was signed with our app secret (X-Hub-Signature-256). */
export function metaSignatureOk(raw: string, header: string, appSecret: string): boolean {
  if (!appSecret || !header.startsWith("sha256=")) return false;
  const expected = "sha256=" + createHmac("sha256", appSecret).update(raw, "utf8").digest("hex");
  if (header.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(header), Buffer.from(expected));
}

// ---- Into the CRM -------------------------------------------------------------

export type LeadForAdMatch = Pick<Lead, "id"> &
  Partial<Pick<Lead, "phone" | "email" | "stage" | "isAccount" | "parentLeadId" | "externalId" | "externalIds" | "disqualifyReason">>;

export type AdLeadPlan =
  | { kind: "duplicate"; id: string }
  | { kind: "reject"; reason: string }
  | { kind: "match"; id: string; by: "phone" | "email"; patch: Record<string, unknown>; lines: LeadActivity[]; addKey: string }
  | { kind: "create"; id: string; doc: Omit<Lead, "id"> };

/** Where the lead came from, in a few words: "Meta ads, Barn power / Dave ad". */
export function adOrigin(a: AdLead): string {
  const parts = [a.campaign, a.creative].filter(Boolean);
  return parts.length ? `${PLATFORM_LABEL[a.platform]}, ${parts.join(" / ")}` : PLATFORM_LABEL[a.platform];
}

export function planAdLead(
  a: AdLead,
  leads: LeadForAdMatch[],
  opts: { now: string; today: string; owner: string }
): AdLeadPlan {
  const ext = adExternalId(a.platform, a.formLeadId);
  const already = leads.find((l) => l.externalId === ext || (l.externalIds || []).includes(ext));
  if (already) return { kind: "duplicate", id: already.id };
  if (!a.name && !a.phone && !a.email) return { kind: "reject", reason: "No name, phone or email on the form" };

  const label = PLATFORM_LABEL[a.platform];
  const origin = adOrigin(a);
  const answersText = a.answers.join("\n").slice(0, 3000);

  // Same person already in the CRM: one clear match only (like a website quote).
  const p = phoneKey(a.phone);
  const e = a.email.trim().toLowerCase();
  const hits = leads.filter(
    (l) => (p && phoneKey(l.phone || "") === p) || (e && (l.email || "").trim().toLowerCase() === e)
  );
  const hit = hits.length === 1 && !hits[0].isAccount && !hits[0].parentLeadId ? hits[0] : null;
  if (hit) {
    const by = p && phoneKey(hit.phone || "") === p ? "phone" : "email";
    const stage = String(hit.stage || "new");
    // A lost lead filling in a new form is worth a call again; one closed as
    // spam stays closed (its history still shows the form).
    const reopen = stage === "lost" || (stage === "not_a_lead" && hit.disqualifyReason !== "spam");
    const lines: LeadActivity[] = [
      {
        ts: opts.now,
        type: "system",
        text: `New lead form from ${origin} (same ${by} as this lead)${answersText ? `: ${answersText.slice(0, 500)}` : ""}`,
      },
    ];
    if (reopen) lines.push({ ts: opts.now, type: "system", text: `Reopened by a new ${label} lead form` });
    const closedStill = stage === "not_a_lead" && !reopen;
    const patch: Record<string, unknown> = {
      ...(reopen ? { stage: "new", disqualifyReason: "", disqualifiedAt: "" } : {}),
      ...(closedStill ? {} : { nextAction: `Call back (new ${label} form)`, nextActionAt: opts.today, nextActionAuto: false }),
      updatedAt: opts.now,
    };
    return { kind: "match", id: hit.id, by, patch, lines, addKey: ext };
  }

  const activity: LeadActivity[] = [{ ts: opts.now, type: "system", text: `Lead form from ${origin}` }];
  const doc: Omit<Lead, "id"> = {
    name: a.name,
    phone: a.phone,
    email: a.email,
    address: a.address || a.city,
    ...(a.city ? { city: a.city } : {}),
    serviceType: "",
    source: PLATFORM_SOURCE[a.platform],
    externalId: ext,
    externalIds: [ext],
    sourceNotes: answersText,
    ...(a.campaign ? { campaign: a.campaign } : {}),
    ...(a.adSet ? { adSet: a.adSet } : {}),
    ...(a.creative ? { creative: a.creative } : {}),
    ...(a.formId ? { adFormId: a.formId } : {}),
    leadAt: a.submittedAt || opts.now,
    stage: "new",
    nextAction: "Call back",
    nextActionAt: opts.today,
    nextActionAuto: false,
    ...(opts.owner ? { owner: opts.owner } : {}),
    notes: "",
    activity,
    touched: false,
    createdAt: opts.now,
    updatedAt: opts.now,
  };
  return { kind: "create", id: adLeadDocId(ext), doc };
}

/** Owner for a new lead: the one set in Settings, else Maddy. */
export function ownerForNewLead(setting: unknown): string {
  const s = typeof setting === "string" ? setting.trim().slice(0, 60) : "";
  return s || DEFAULT_LEAD_OWNER;
}
