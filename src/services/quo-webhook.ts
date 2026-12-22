// Texts and calls to the Quo sales line, logged on the lead. Quo posts each
// event to /api/quo/webhook; for a lead texting or calling us this writes the
// history line through the normal save rules (it counts as them responding)
// and puts "Reply to their text" / "Call them back" on Due for today.
//
// quoSeen/{webhook-id}: one doc per delivery, created before the lead is
// written, so Quo's retries never log the same text twice. Numbers that match
// no lead are only recorded there (leadIds []).

import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { initializeAdminApp } from "@/services/firebase-admin";
import { saveLeadServer } from "@/services/lead-writes";
import { pickTargets } from "@/lib/gmail-replies";
import { phoneKey, todayISO } from "@/lib/leads";
import { buildPhoneIndex, quoEventEntry, quoPatch, type LeadForPhoneMatch } from "@/lib/quo";

function db(): Firestore {
  return getFirestore(initializeAdminApp());
}

function isAlreadyExists(e: unknown): boolean {
  const code = (e as { code?: unknown })?.code;
  return code === 6 || code === "already-exists" || /ALREADY_EXISTS|already exists/i.test(String((e as Error)?.message || ""));
}

export type QuoWebhookResult = { logged: number; skipped?: "duplicate" | "ignored" | "no_lead" };

export async function handleQuoEvent(webhookId: string, event: unknown, now: Date = new Date()): Promise<QuoWebhookResult> {
  const nowIso = now.toISOString();
  const ev = quoEventEntry(event, nowIso);
  if (!ev) return { logged: 0, skipped: "ignored" };

  const d = db();
  const snap = await d.collection("leads").select("phone", "email", "stage", "isAccount", "updatedAt", "name").get();
  const leads = snap.docs.map((doc) => ({ id: doc.id, ...(doc.data() as Omit<LeadForPhoneMatch, "id">) }) as LeadForPhoneMatch);
  const targets = pickTargets(buildPhoneIndex(leads).get(phoneKey(ev.phone)) || []);

  const seenRef = d.collection("quoSeen").doc(webhookId);
  try {
    await seenRef.create({ at: nowIso, type: ev.entry.type, leadIds: targets.map((t) => t.id) });
  } catch (e) {
    if (isAlreadyExists(e)) return { logged: 0, skipped: "duplicate" };
    throw e;
  }
  if (!targets.length) return { logged: 0, skipped: "no_lead" };

  let logged = 0;
  try {
    for (const t of targets) {
      try {
        await saveLeadServer(d, t.id, (lead) => quoPatch(lead, ev, todayISO(now)), ev.entry);
        logged++;
      } catch (e) {
        // Moved to the trash since the list was read: nothing to log on.
        if (!(e instanceof Error && e.message === "Lead not found")) throw e;
      }
    }
  } catch (e) {
    // Let Quo's retry log it.
    await seenRef.delete().catch(() => {});
    throw e;
  }
  return { logged };
}
