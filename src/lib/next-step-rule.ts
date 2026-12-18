// Every contact Maddy logs on an open lead needs a next step with a date,
// so no lead drops off the list after a call. The follow-up schedule
// (cadence) still picks the step itself where it runs; this only stops a
// contact from being logged with nothing next.

import { nextCadenceStep } from "@/lib/cadence";
import { DUE_STAGES, autoStageFor, isInbound, type Lead, type LeadActivity, type LeadStage } from "@/lib/leads";

/** Logged work that needs a next step after it. Notes and system lines don't. */
export const NEEDS_NEXT_TYPES: ReadonlyArray<LeadActivity["type"]> = ["call", "attempt", "text", "email", "walk", "letter"];

export const NEXT_STEP_MISSING = "Set the next step and when (today or later) below, then log it.";

export type NextStepCheck =
  /** Fine to log. `send` is the typed next step to save with it, when there is one. */
  | { ok: true; send: { nextAction: string; nextActionAt: string } | null }
  | { ok: false; why: string };

type LeadForCheck = Pick<Lead, "stage"> &
  Partial<
    Pick<
      Lead,
      "nextAction" | "nextActionAt" | "jobDoneAt" | "activity" | "source" | "phone" | "email" | "quote" | "createdAt" | "leadAt" | "parentLeadId" | "isAccount"
    >
  >;

/**
 * Whether a contact can be logged on this lead with the Next action / When
 * the card shows (`typed`, prefilled from the lead).
 * - Notes, messages from them (they get "Reply to them" today), closed
 *   leads and finished jobs: always fine.
 * - A changed Next action or When: needs both, dated today or later, and is
 *   saved with the contact.
 * - Unchanged: fine when the follow-up schedule will set the next step, or
 *   the lead already has one dated after today. Otherwise not.
 */
export function nextStepForLog(
  lead: LeadForCheck,
  entry: LeadActivity,
  typed: { text: string; date: string },
  today: string
): NextStepCheck {
  if (!NEEDS_NEXT_TYPES.includes(entry.type) || isInbound(entry)) return { ok: true, send: null };
  if (lead.jobDoneAt || !DUE_STAGES.includes(lead.stage as LeadStage)) return { ok: true, send: null };

  const text = typed.text.trim();
  const date = typed.date;
  const edited = text !== (lead.nextAction || "").trim() || date !== (lead.nextActionAt || "");
  if (edited) {
    if (!text || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date < today) return { ok: false, why: NEXT_STEP_MISSING };
    return { ok: true, send: { nextAction: text, nextActionAt: date } };
  }
  const stageAfter = autoStageFor(lead.stage, entry) ?? lead.stage;
  const after = { ...lead, stage: stageAfter, activity: [...(lead.activity || []), entry] };
  if (nextCadenceStep(after, today)) return { ok: true, send: null };
  if ((lead.nextAction || "").trim() && (lead.nextActionAt || "") > today) return { ok: true, send: null };
  return { ok: false, why: NEXT_STEP_MISSING };
}
