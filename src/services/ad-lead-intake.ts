// Writes for ad lead forms (Meta, Google): settings, the lead itself, the
// "call within the hour" alerts, and the last-received status shown in
// Admin -> Settings. Planning is in src/lib/ad-lead-intake.ts.
//
// integrationSecrets/adLeads (owner-only, set in Settings):
//   googleKey        key typed on the Google Ads lead form's webhook
//   metaVerifyToken  token typed when subscribing the Meta webhook
//   metaAppSecret    the Meta app's secret (checks each delivery's signature)
//   metaPageToken    a Page access token with leads_retrieval (reads the answers)
//   defaultOwner     who new leads go to (blank = Maddy)
// integrationStatus/adLeads: when each platform last sent a lead, counts, last error.

import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { todayISO } from "@/lib/leads";
import { adOrigin, ownerForNewLead, planAdLead, type AdLead, type AdPlatform, type LeadForAdMatch } from "@/lib/ad-lead-intake";
import { sendLeadSlack, sendNewLeadAlert } from "@/services/notifications";

export interface AdLeadSettings {
  googleKey: string;
  metaVerifyToken: string;
  metaAppSecret: string;
  metaPageToken: string;
  defaultOwner: string;
}

export async function loadAdLeadSettings(db: Firestore): Promise<AdLeadSettings> {
  const snap = await db.collection("integrationSecrets").doc("adLeads").get();
  const d = (snap.data() ?? {}) as Record<string, unknown>;
  const s = (k: string) => (typeof d[k] === "string" ? (d[k] as string).trim() : "");
  return {
    googleKey: s("googleKey"),
    metaVerifyToken: s("metaVerifyToken"),
    metaAppSecret: s("metaAppSecret"),
    metaPageToken: s("metaPageToken"),
    defaultOwner: s("defaultOwner"),
  };
}

export type IntakeResult =
  | { result: "created"; id: string }
  | { result: "matched"; id: string; by: string }
  | { result: "duplicate"; id: string }
  | { result: "rejected"; reason: string };

const alreadyExists = (e: unknown) => {
  const code = (e as { code?: unknown })?.code;
  return code === 6 || code === "already-exists";
};

/** One form into the CRM. Safe to call twice for the same form. */
export async function intakeAdLead(db: Firestore, a: AdLead, settings: Pick<AdLeadSettings, "defaultOwner">): Promise<IntakeResult> {
  const now = new Date().toISOString();
  const today = todayISO();
  const col = db.collection("leads");
  const snap = await col
    .select("phone", "email", "stage", "isAccount", "parentLeadId", "externalId", "externalIds", "disqualifyReason", "private", "name")
    .get();
  const leads = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LeadForAdMatch, "id">) })) as Array<
    LeadForAdMatch & { private?: boolean; name?: string }
  >;
  const plan = planAdLead(a, leads, { now, today, owner: ownerForNewLead(settings.defaultOwner) });

  if (plan.kind === "duplicate") return { result: "duplicate", id: plan.id };
  if (plan.kind === "reject") return { result: "rejected", reason: plan.reason };

  const origin = adOrigin(a);
  const notes = a.answers.join("\n");
  if (plan.kind === "match") {
    await col.doc(plan.id).update({
      ...plan.patch,
      externalIds: FieldValue.arrayUnion(plan.addKey),
      activity: FieldValue.arrayUnion(...plan.lines),
    });
    const lead = leads.find((l) => l.id === plan.id);
    await Promise.allSettled([
      sendNewLeadAlert(
        { id: plan.id, name: a.name || lead?.name || "", phone: a.phone, wants: "", town: a.city, source: `${origin}, existing lead`, notes },
        { privateLead: lead?.private === true }
      ),
    ]);
    return { result: "matched", id: plan.id, by: plan.by };
  }

  try {
    await col.doc(plan.id).create(plan.doc);
  } catch (e) {
    if (!alreadyExists(e)) throw e;
    // A retry or a second delivery got there first.
    return { result: "duplicate", id: plan.id };
  }
  await Promise.allSettled([
    sendLeadSlack({ id: plan.id, name: a.name, phone: a.phone, source: origin, notes }),
    sendNewLeadAlert({ id: plan.id, name: a.name, phone: a.phone, wants: "", town: a.city, source: origin, notes }),
  ]);
  return { result: "created", id: plan.id };
}

/** Last-received status for Settings. Never throws. */
export async function noteAdLeadStatus(
  db: Firestore,
  platform: AdPlatform,
  update: { result?: IntakeResult["result"]; test?: boolean; error?: string }
): Promise<void> {
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = {};
  if (update.test) patch[`${platform}LastTestAt`] = now;
  if (update.result && update.result !== "rejected") {
    patch[`${platform}LastLeadAt`] = now;
    patch[`${platform}LastResult`] = update.result;
  }
  if (update.error) {
    patch[`${platform}LastError`] = update.error.slice(0, 300);
    patch[`${platform}LastErrorAt`] = now;
  }
  if (!Object.keys(patch).length) return;
  try {
    await db.collection("integrationStatus").doc("adLeads").set(patch, { merge: true });
  } catch {
    // status is best effort
  }
}

