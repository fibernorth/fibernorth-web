// Server-side lead writes (Admin SDK). Every history line is appended with
// FieldValue.arrayUnion so two writers (the card, the sheet sync, a customer
// accepting a quote, the voice assistant) never erase each other's entries,
// and stage / contact-date rules are decided inside a transaction against
// the fresh document instead of the browser's copy.

import { FieldValue, type Firestore } from "firebase-admin/firestore";
import {
  DISQUALIFY_REASONS,
  LeadSaveRefused,
  STAGE_LABELS,
  isLeadStage,
  leadSaveRules,
  reopenPatch,
  todayISO,
  type Lead,
  type LeadActivity,
  type LeadStage,
} from "@/lib/leads";
import { cadencePatch } from "@/lib/cadence";
import { OWNER_MAX } from "@/lib/lead-owner";
import type { Proposal, QuoteRequest } from "@/lib/types";
import { leadQuoteFields, leadQuotePatch, readLeadQuotes } from "@/lib/proposal-server";
import type { QuoteForRollup } from "@/lib/proposal";
import { LEAD_CLOSED_MARK, quotesClosedByLead, quotesReopenedByLead } from "@/lib/quote-options";
import { historyTooBig, planHistoryArchive } from "@/lib/history-size";

/** Fields the lead card and the assistant may change. */
export const EDITABLE_LEAD_FIELDS = new Set<string>([
  "name",
  "phone",
  "email",
  "address",
  "serviceType",
  "source",
  "stage",
  "nextAction",
  "nextActionAt",
  "lastContactAt",
  "contactEveryDays",
  "contactName",
  "appointmentAt",
  "appointmentTime",
  "objection",
  "cashCollected",
  "saleAmount",
  "notes",
  "disqualifyReason",
  "disqualifiedAt",
  "jobDoneAt",
  "paidAt",
  "jobScheduledAt",
  "jobEndAt",
  "jobEventId",
  "jobEventLink",
  "referredBy",
  "parentLeadId",
  "isAccount",
  "notDuplicateOf",
  "owner",
  "referralFeePct",
  "referralFeeStatus",
  "referralFeePaidAt",
]);

/** Fields that hold a calendar day (YYYY-MM-DD) or blank. */
const DAY_FIELDS = new Set([
  "nextActionAt",
  "lastContactAt",
  "appointmentAt",
  "jobDoneAt",
  "paidAt",
  "jobScheduledAt",
  "jobEndAt",
  "referralFeePaidAt",
]);

export function isValidDay(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T12:00:00Z`);
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/**
 * Keep only fields the card and the assistant may change, with the right
 * shapes. Throws LeadSaveRefused for an unknown stage or a badly formed date,
 * so a bad value is refused instead of saved.
 */
export function cleanLeadPatch(patch: Record<string, unknown>): Partial<Lead> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) {
    if (!EDITABLE_LEAD_FIELDS.has(k) || v === undefined) continue;
    if (k === "contactEveryDays") {
      const n = Number(v);
      out[k] = Number.isFinite(n) && n > 0 ? Math.min(Math.round(n), 3650) : 0;
    } else if (k === "referralFeePct") {
      const n = Number(v);
      out[k] = Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n * 100) / 100 : 10;
    } else if (k === "referralFeeStatus") out[k] = v === "paid" ? "paid" : "owed";
    else if (k === "isAccount") out[k] = v === true;
    else if (k === "owner") out[k] = typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, OWNER_MAX) : "";
    else if (k === "notDuplicateOf")
      out[k] = Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === "string" && x && !x.includes("/")).map((x) => (x as string).slice(0, 200)))].slice(0, 50) : [];
    else if (k === "referredBy" || k === "parentLeadId") out[k] = typeof v === "string" && !v.includes("/") ? v.slice(0, 200) : "";
    else if (k === "stage") {
      if (!isLeadStage(v)) throw new LeadSaveRefused(`Unknown stage "${String(v).slice(0, 40)}"`);
      out[k] = v;
    } else if (DAY_FIELDS.has(k)) {
      const d = v === null ? "" : typeof v === "string" ? v.trim() : null;
      if (d === null || (d !== "" && !isValidDay(d))) {
        throw new LeadSaveRefused(`${k} must be a date like 2026-10-02`);
      }
      out[k] = d;
    } else if (k === "jobEventLink") {
      const u = typeof v === "string" ? v.trim() : "";
      out[k] = /^https:\/\/(www\.)?(google\.com|calendar\.google\.com)\//.test(u) ? u.slice(0, 500) : "";
    } else if (k === "jobEventId") {
      out[k] = typeof v === "string" ? v.trim().slice(0, 300) : "";
    } else if (k === "appointmentTime") {
      const t = v === null ? "" : typeof v === "string" ? v.trim() : null;
      if (t === null || (t !== "" && !/^([01]\d|2[0-3]):[0-5]\d$/.test(t))) {
        throw new LeadSaveRefused("appointmentTime must be a time like 14:30");
      }
      out[k] = t;
    } else if (k === "disqualifiedAt") {
      const t = v === null ? "" : typeof v === "string" ? v.trim() : "";
      out[k] = t === "" || !isNaN(new Date(t).getTime()) ? t.slice(0, 40) : new Date().toISOString();
    } else if (k === "disqualifyReason") {
      const r = v === null ? "" : String(v).trim();
      out[k] = r === "" || (DISQUALIFY_REASONS as readonly string[]).includes(r) ? r : "other";
    } else if (typeof v === "string") out[k] = v.slice(0, 5000);
    else if (v === null) out[k] = "";
    else continue; // only strings / numbers belong in these fields
  }
  return out as Partial<Lead>;
}

/** Fields whose changes get their own history line ("Phone: a → b"). */
export const TRACKED_LEAD_FIELDS: Record<string, string> = {
  name: "Name",
  phone: "Phone",
  email: "Email",
  address: "Address",
  contactName: "Contact person",
  serviceType: "What they want",
  source: "Source",
  objection: "Objection",
  cashCollected: "Cash collected",
  saleAmount: "Total sale",
  notes: "Notes",
  contactEveryDays: "Contact every (days)",
  lastContactAt: "Last contact",
  referralFeePct: "Referral fee %",
  referralFeeStatus: "Referral fee",
};

const OTHER_FIELD_LABELS: Record<string, string> = {
  appointmentAt: "Walk date",
  appointmentTime: "Walk time",
  nextAction: "Next action",
  nextActionAt: "Next action date",
  stage: "Stage",
};

export function leadFieldLabel(k: string): string {
  return TRACKED_LEAD_FIELDS[k] ?? OTHER_FIELD_LABELS[k] ?? k;
}

/** A field's value as the card's form shows it, for comparing with a base value. */
export function leadFieldText(k: string, v: unknown): string {
  if (v === undefined || v === null) return "";
  if (k === "contactEveryDays") return v ? String(v) : "";
  return String(v);
}

function shownValue(k: string, v: unknown): string {
  const t = leadFieldText(k, v).trim();
  if (!t) return "(blank)";
  const max = k === "notes" ? 60 : 120;
  return t.length > max ? `${t.slice(0, max)}…` : t;
}

/** One history line per tracked field the patch really changes. */
export function fieldChangeLines(fresh: Partial<Lead>, patch: Partial<Lead>, ts: string, by?: string): LeadActivity[] {
  const out: LeadActivity[] = [];
  const f = fresh as Record<string, unknown>;
  const p = patch as Record<string, unknown>;
  for (const k of Object.keys(TRACKED_LEAD_FIELDS)) {
    if (!(k in p)) continue;
    if (leadFieldText(k, f[k]).trim() === leadFieldText(k, p[k]).trim()) continue;
    out.push({
      ts,
      type: "system",
      text: `${TRACKED_LEAD_FIELDS[k]}: ${shownValue(k, f[k])} → ${shownValue(k, p[k])}`,
      ...(by ? { by } : {}),
    });
  }
  return out;
}

/** Who last changed a field, from its change line in the history. */
function lastChangedBy(fresh: Lead, k: string): string {
  const label = leadFieldLabel(k);
  const lines = (fresh.activity || []).filter((a) => a.by && a.text.startsWith(`${label}:`));
  lines.sort((a, b) => String(a.ts).localeCompare(String(b.ts)));
  return lines.length ? String(lines[lines.length - 1].by) : "";
}

/**
 * Fields the save would overwrite although they changed since the form was
 * opened: the stored value is neither the form's base value nor the value
 * being saved. Returns the refusal message, or "" when there is none.
 */
export function staleFieldMessage(fresh: Lead, patch: Partial<Lead>, base: Record<string, string> | undefined): string {
  if (!base) return "";
  const f = fresh as unknown as Record<string, unknown>;
  const p = patch as Record<string, unknown>;
  const stale = Object.keys(base).filter((k) => {
    if (!(k in p)) return false;
    const stored = leadFieldText(k, f[k]);
    return stored !== base[k] && stored !== leadFieldText(k, p[k]);
  });
  if (!stale.length) return "";
  const parts = stale.map((k) => {
    const who = lastChangedBy(fresh, k);
    return `${leadFieldLabel(k)} is now "${shownValue(k, f[k])}"${who ? ` (changed by ${who})` : ""}`;
  });
  return `Not saved: someone changed this lead after you opened it. ${parts.join("; ")}. Your typed values are still in the form; check them and save again.`;
}

/** The card's base values (control key `base` on the patch), cleaned. */
export function cleanBase(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!EDITABLE_LEAD_FIELDS.has(k)) continue;
    if (typeof v === "string") out[k] = v.slice(0, 5000);
    else if (typeof v === "number" && Number.isFinite(v)) out[k] = String(v);
    else if (v === null) out[k] = ""; // the field was blank when the save was made
  }
  return Object.keys(out).length ? out : undefined;
}

export interface SaveLeadOptions {
  /**
   * Email of the person making the save. Goes on the history line and on
   * the "Phone: a → b" lines for changed fields.
   */
  by?: string;
  /**
   * The value each edited field had when the form was opened. A field whose
   * stored value has changed since (and isn't already what's being saved)
   * refuses the whole save with a message naming it.
   */
  base?: Record<string, string>;
  /** false for writes that must not gate the sheet write-back (imports). */
  touched?: boolean;
  /**
   * The stage the card showed when this save was made. A stage change is
   * refused when the lead has moved since (a save queued offline must not
   * undo a customer's acceptance).
   */
  expectStage?: string;
  /** Reopen a closed-out lead: the stage is decided here, from the lead. */
  reopen?: boolean;
}

/**
 * Save a patch and (optionally) one history line on a lead. Returns what was
 * written. Throws "Lead not found" when the lead is gone, and
 * LeadSaveRefused when the stage rules say no.
 */
export async function saveLeadServer(
  db: Firestore,
  leadId: string,
  patch: Partial<Lead> | ((fresh: Lead) => Partial<Lead>),
  activity?: LeadActivity,
  opts: SaveLeadOptions = {}
): Promise<Partial<Lead>> {
  const ref = db.collection("leads").doc(leadId);
  const now = new Date().toISOString();
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new Error("Lead not found");
    const fresh = { id: snap.id, ...snap.data() } as Lead;
    const today = todayISO();
    let p = typeof patch === "function" ? patch(fresh) : patch;
    const by = opts.by ? opts.by.toLowerCase() : undefined;
    let entry = activity && by && !activity.by ? { ...activity, by } : activity;
    if (opts.reopen) {
      // Already open (a replayed or double-tapped Reopen): nothing to do.
      if (fresh.stage !== "lost" && fresh.stage !== "not_a_lead") return {};
      p = reopenPatch(fresh, today);
      const label = STAGE_LABELS[p.stage as LeadStage] ?? p.stage;
      entry = {
        ts: activity?.ts || now,
        type: "stage",
        text: `Reopened (back to ${label})`,
        ...(activity?.via ? { via: activity.via } : {}),
        ...(by ? { by } : {}),
      };
    }
    const stale = staleFieldMessage(fresh, p, opts.base);
    if (stale) throw new LeadSaveRefused(stale);
    if (
      opts.expectStage &&
      p.stage !== undefined &&
      fresh.stage !== opts.expectStage &&
      fresh.stage !== p.stage
    ) {
      const label = STAGE_LABELS[fresh.stage as LeadStage] ?? fresh.stage;
      throw new LeadSaveRefused(`Stage not changed: this lead is ${label} now (it changed after this save was made).`);
    }
    const rules = leadSaveRules(fresh, p, entry, today, now);
    const out = rules.patch;
    // Job done (or taken back): the job's quote moves to Finished (or back).
    // Read before any write, as transactions require.
    // Marking paid can mark the job done too (out.jobDoneAt from the rules).
    const doneNow = Boolean(p.jobDoneAt || out.jobDoneAt) && !fresh.jobDoneAt;
    const undone = "jobDoneAt" in p && !p.jobDoneAt && Boolean(fresh.jobDoneAt);
    const quoteRefs = doneNow || undone ? await jobQuoteRefs(tx, db, leadId, undone) : [];
    // Marked Lost or Not a lead: its open quotes close (they stop counting
    // as open money, and the customer's links say closed). Reopening the
    // lead reopens exactly those. Read before any write.
    const nextStage = String(("stage" in out ? out.stage : p.stage) ?? fresh.stage ?? "");
    const closing = isClosedStage(nextStage) && !isClosedStage(fresh.stage);
    const reopening = !isClosedStage(nextStage) && isClosedStage(fresh.stage);
    const leadQuotes = closing || reopening ? await readLeadQuotes(tx, db, leadId, fresh.quoteId) : [];
    const all = leadQuotes as QuoteRequest[];
    const touchedQuotes = closing ? quotesClosedByLead(all) : reopening ? quotesReopenedByLead(all) : [];
    const proposals = touchedQuotes.some((q) => q.proposalId)
      ? new Map(
          (await tx.get(db.collection("proposals").where("leadId", "==", leadId))).docs.map((d) => [d.id, d] as const)
        )
      : new Map<string, FirebaseFirestore.QueryDocumentSnapshot>();
    const quoteWrites = quoteCloseWrites(db, touchedQuotes, proposals, closing, nextStage, now);
    if (Object.keys(quoteWrites.changed).length) {
      Object.assign(out, leadQuotePatch(leadQuoteFields(leadQuotes, quoteWrites.changed, today)));
    }
    // Follow-up schedule: the next suggested step becomes the next action,
    // unless Bill set his own for a later day (src/lib/cadence.ts).
    Object.assign(out, cadencePatch(fresh, p, out, entry, today));
    const write: Record<string, unknown> = { ...out, updatedAt: now };
    if (opts.touched !== false) write.touched = true;
    const notes = by ? rules.notes.map((n) => (n.by ? n : { ...n, by })) : rules.notes;
    const lines = [...(entry ? [entry] : []), ...notes, ...fieldChangeLines(fresh, p, now, by)];
    if (touchedQuotes.length) {
      const n = touchedQuotes.length;
      lines.push({
        ts: now,
        type: "system",
        text: closing
          ? `${n} open quote${n === 1 ? "" : "s"} closed with the lead (Reopen brings ${n === 1 ? "it" : "them"} back)`
          : `${n} quote${n === 1 ? "" : "s"} reopened with the lead`,
        ...(by ? { by } : {}),
      });
    }
    if (lines.length && historyTooBig(fresh.activity, lines)) {
      // The history is near the 1 MiB document limit: move the oldest lines
      // to leads/{id}/historyArchive and write back the rest. Safe inside
      // the transaction, which read the whole array. Lines already there are
      // skipped, as arrayUnion would.
      const existing = fresh.activity || [];
      const seen = new Set(existing.map((e) => JSON.stringify(e)));
      const merged = [...existing, ...lines.filter((l) => !seen.has(JSON.stringify(l)))];
      const plan = planHistoryArchive(merged);
      for (const chunk of plan.chunks) {
        tx.set(db.collection(`leads/${leadId}/historyArchive`).doc(), {
          entries: chunk,
          from: chunk[0]?.ts || "",
          to: chunk[chunk.length - 1]?.ts || "",
          archivedAt: now,
        });
      }
      write.activity = plan.keep;
    } else if (lines.length) {
      write.activity = FieldValue.arrayUnion(...lines);
    }
    tx.update(ref, write);
    for (const w of quoteWrites.writes) tx.update(w.ref, w.data);
    for (const q of quoteRefs) {
      tx.update(q, doneNow ? { jobDoneAt: p.jobDoneAt || out.jobDoneAt, updatedAt: now } : { jobDoneAt: FieldValue.delete(), updatedAt: now });
    }
    return out;
  });
}

function isClosedStage(stage: unknown): boolean {
  return stage === "lost" || stage === "not_a_lead";
}

/**
 * The quote and proposal updates for closing a lead's open quotes (or
 * reopening the ones it closed), and the quotes as they will read after, for
 * the lead's quote badge.
 */
function quoteCloseWrites(
  db: Firestore,
  quotes: QuoteRequest[],
  proposals: Map<string, FirebaseFirestore.QueryDocumentSnapshot>,
  close: boolean,
  stage: string,
  now: string
): { writes: Array<{ ref: FirebaseFirestore.DocumentReference; data: Record<string, unknown> }>; changed: Record<string, QuoteForRollup> } {
  const writes: Array<{ ref: FirebaseFirestore.DocumentReference; data: Record<string, unknown> }> = [];
  const changed: Record<string, QuoteForRollup> = {};
  const label = STAGE_LABELS[stage as LeadStage] ?? stage;
  for (const q of quotes) {
    const pd = q.proposalId ? proposals.get(q.proposalId) : undefined;
    const ref = db.collection("quoteRequests").doc(q.id);
    if (close) {
      const patch = {
        statusBeforeClose: q.estimateStatus || ("draft" as const),
        estimateStatus: "declined" as const,
        optionClosedAt: now,
        optionClosedBy: `lead marked ${label}`,
        optionClosedFor: LEAD_CLOSED_MARK,
        updatedAt: now,
      };
      writes.push({ ref, data: patch });
      changed[q.id] = { ...q, ...patch };
      const ps = pd ? String((pd.data() as Proposal).status) : "";
      if (pd && ["sent", "viewed", "declined"].includes(ps)) {
        writes.push({ ref: pd.ref, data: { statusBeforeClose: ps, status: "declined", closedAt: now } });
      }
    } else {
      const back = q.statusBeforeClose || "sent";
      writes.push({
        ref,
        data: {
          estimateStatus: back,
          optionClosedAt: FieldValue.delete(),
          optionClosedBy: FieldValue.delete(),
          optionClosedFor: FieldValue.delete(),
          statusBeforeClose: FieldValue.delete(),
          updatedAt: now,
        },
      });
      changed[q.id] = { ...q, estimateStatus: back, optionClosedAt: undefined, optionClosedBy: undefined, optionClosedFor: undefined } as QuoteRequest;
      if (pd && pd.get("closedAt")) {
        writes.push({
          ref: pd.ref,
          data: { status: pd.get("statusBeforeClose") || "sent", closedAt: FieldValue.delete(), statusBeforeClose: FieldValue.delete() },
        });
      }
    }
  }
  return { writes, changed };
}

/**
 * The quotes a finished job closes out: the lead's accepted quotes, else its
 * newest sent one that wasn't turned down. For an undo, the ones marked done.
 */
async function jobQuoteRefs(
  tx: FirebaseFirestore.Transaction,
  db: Firestore,
  leadId: string,
  undo: boolean
): Promise<FirebaseFirestore.DocumentReference[]> {
  const snap = await tx.get(db.collection("quoteRequests").where("leadId", "==", leadId));
  const docs = snap.docs.map((d) => ({ ref: d.ref, q: d.data() as Partial<QuoteRequest> }));
  if (undo) return docs.filter((d) => d.q.jobDoneAt).map((d) => d.ref);
  const accepted = docs.filter((d) => d.q.estimateStatus === "accepted");
  if (accepted.length) return accepted.map((d) => d.ref);
  const sent = docs
    .filter((d) => d.q.version && d.q.estimateStatus !== "declined" && d.q.status !== "closed")
    .sort((a, b) => String(b.q.sentAt || b.q.createdAt || "").localeCompare(String(a.q.sentAt || a.q.createdAt || "")));
  return sent.length ? [sent[0].ref] : [];
}

/** Append history lines (plus any plain fields) without rewriting the array. */
export function activityAppend(...entries: LeadActivity[]): FieldValue {
  return FieldValue.arrayUnion(...entries);
}

/**
 * Leads already Lost or Not a lead whose quotes are still open (closed out
 * before closing a lead closed its quotes): close them now, the same way, so
 * Reopen brings them back. One transaction per lead. Returns how many quotes
 * were closed on how many leads.
 */
export async function closeDeadLeadQuotes(db: Firestore, by?: string): Promise<{ leads: number; quotes: number }> {
  const dead = [
    ...(await db.collection("leads").where("stage", "==", "lost").get()).docs,
    ...(await db.collection("leads").where("stage", "==", "not_a_lead").get()).docs,
  ];
  let leads = 0;
  let quotes = 0;
  for (const d of dead) {
    const n = await db.runTransaction(async (tx) => {
      const snap = await tx.get(d.ref);
      if (!snap.exists) return 0;
      const lead = { id: snap.id, ...snap.data() } as Lead;
      if (!isClosedStage(lead.stage)) return 0;
      const all = (await readLeadQuotes(tx, db, lead.id, lead.quoteId)) as QuoteRequest[];
      const closing = quotesClosedByLead(all);
      if (!closing.length) return 0;
      const proposals = new Map(
        (await tx.get(db.collection("proposals").where("leadId", "==", lead.id))).docs.map((p) => [p.id, p] as const)
      );
      const now = new Date().toISOString();
      const w = quoteCloseWrites(db, closing, proposals, true, String(lead.stage), now);
      for (const x of w.writes) tx.update(x.ref, x.data);
      const n = closing.length;
      tx.update(d.ref, {
        ...leadQuotePatch(leadQuoteFields(all, w.changed, todayISO())),
        activity: FieldValue.arrayUnion({
          ts: now,
          type: "system",
          text: `${n} open quote${n === 1 ? "" : "s"} closed (the lead was already ${STAGE_LABELS[lead.stage as LeadStage] ?? lead.stage}; Reopen brings ${n === 1 ? "it" : "them"} back)`,
          ...(by ? { by } : {}),
        }),
        updatedAt: now,
      });
      return n;
    });
    if (n) {
      leads += 1;
      quotes += n;
    }
  }
  return { leads, quotes };
}

/**
 * Finished jobs whose quote was never stamped done (jobs marked done before
 * that was automatic): stamp it with the lead's done day, so the quote reads
 * Finished everywhere. Returns how many quotes were stamped.
 */
export async function stampFinishedJobQuotes(db: Firestore): Promise<number> {
  const won = await db.collection("leads").where("stage", "==", "won").get();
  let stamped = 0;
  for (const d of won.docs) {
    if (!d.get("jobDoneAt")) continue;
    stamped += await db.runTransaction(async (tx) => {
      const snap = await tx.get(d.ref);
      const done = snap.exists ? String(snap.get("jobDoneAt") || "") : "";
      if (!done || snap.get("stage") !== "won") return 0;
      const refs = await jobQuoteRefs(tx, db, d.id, false);
      const snaps = await Promise.all(refs.map((r) => tx.get(r)));
      const missing = snaps.filter((s) => s.exists && !s.get("jobDoneAt"));
      const now = new Date().toISOString();
      for (const s of missing) tx.update(s.ref, { jobDoneAt: done, updatedAt: now });
      return missing.length;
    });
  }
  return stamped;
}
