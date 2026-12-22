// Follow-up schedule: suggested next touches for a lead. Nothing here sends
// anything. It works out what Bill should do next and when, the lead card
// shows it with a one-tap button, and when he logs a touch the next step
// becomes the lead's next action (unless he set his own for a later day).
//
// Three tracks:
// - New leads (hand-added, website, ads): day 0 call and text, day 1 call,
//   day 3 text. Stops once he has talked to them (stage leaves "new" /
//   "attempted", New (tried to contact)).
//   Letter lists (campground / contractor) are prospects on their own
//   mailing cadence and are left out.
// - Quoted leads, counted from the day the quote went out: day 2 text,
//   day 5 call, day 12 email, and the day before the quote expires.
// - Won jobs marked done: ask for a Google review 2 days later.
//
// Which step is next comes from the lead's history: each logged touch
// (call, attempt, text, email, walk, a quote re-send) after the start covers
// the first open step whose window it falls in, and a late touch also covers
// any step that was due on or before it, so a missed day doesn't pile up.
//
// Pure: no Firebase, no clock. Pass today (Detroit YYYY-MM-DD).

import { quoteFirstExpiredDay } from "@/lib/proposal";
import { addDays, DUE_STAGES, isInbound, localDateOf, type Lead, type LeadActivity, type LeadStage } from "@/lib/leads";
import { addBusinessDays, nextBusinessDay, prevBusinessDay } from "@/lib/business-days";

export type CadenceKind = "call" | "text" | "email" | "call+text";
export type CadenceTrack = "new" | "quote" | "review";

export interface CadenceStep {
  /** YYYY-MM-DD the step is due. */
  date: string;
  kind: CadenceKind;
  /** Short, becomes the lead's next action: "Text about the quote". */
  label: string;
  /** Starter to prefill: a key in LEAD_TEXT_TEMPLATES and/or LEAD_EMAIL_TEMPLATES. */
  templateKey: string;
  track: CadenceTrack;
  /** Stable id for the step, e.g. "quote:d5". */
  key: string;
}

type LeadForCadence = Pick<Lead, "stage"> &
  Partial<Pick<Lead, "source" | "phone" | "email" | "activity" | "quote" | "createdAt" | "leadAt" | "jobDoneAt" | "parentLeadId" | "isAccount">>;

interface Plan {
  track: CadenceTrack;
  /** Instant the track starts (touches must come after it). */
  startTs: string;
  /** First day a touch counts toward the first step. */
  firstWindow: string;
  steps: Array<Omit<CadenceStep, "track">>;
}

/** Touches that count as working the schedule. */
const TOUCH_TYPES: ReadonlyArray<LeadActivity["type"]> = ["call", "attempt", "text", "email", "walk", "quote"];

/** Bill's own touch. A reply from them (inbound email) doesn't cover a step. */
function isCadenceTouch(a: LeadActivity): boolean {
  return TOUCH_TYPES.includes(a.type) && !isInbound(a);
}

/** Lead sources that are mailing lists, not inbound leads. */
const LETTER_SOURCES = new Set(["campground-letter", "contractor-letter"]);

/** A new lead older than this with no touches is left to Bill, not the schedule. */
const NEW_TRACK_MAX_AGE_DAYS = 21;

/** Quote badges that still want a follow-up ("expired": sent or opened, never answered). */
const OPEN_QUOTE_STATUSES = new Set(["sent", "viewed", "expired"]);

/** Day-2 step for a quote the customer hasn't opened yet (replaces the day-2 text). */
export const UNOPENED_QUOTE_STEP = "Call: did you get the quote?";
/** The step once a sent or opened quote has expired unanswered. */
export const EXPIRED_QUOTE_STEP = "Send a fresh copy";
/** Next action set when the customer first opens a quote. */
export const OPENED_QUOTE_ACTION = "Opened the quote: call now";
/** An expired quote older than this (days past expiry) gets no step. */
const EXPIRED_STEP_MAX_AGE_DAYS = 30;

/** YYYY-MM-DD the quote stops being good (its link says expired from this day). */
export function quoteExpiryDate(quote: Lead["quote"] | undefined): string | null {
  if (!quote?.sentAt) return null;
  return quoteFirstExpiredDay(quote);
}

/** The history line a sent review request carries (see JobDone's review prompt). */
export const REVIEW_REQUEST_TAG = "Google review request";

/** How the Text button logs its "Ask for a review" starter. */
const REVIEW_STARTER_LOG = "Texted (Ask for a review";

/** YYYY-MM-DD a review request was first sent and logged on this lead, "" if never. */
export function reviewAskedOn(lead: Pick<LeadForCadence, "activity">): string {
  const asks = (lead.activity || []).filter(
    (a) =>
      !isInbound(a) &&
      (((a.type === "email" || a.type === "text") && (a.text || "").includes(REVIEW_REQUEST_TAG)) ||
        (a.type === "text" && (a.text || "").startsWith(REVIEW_STARTER_LOG)))
  );
  const first = asks.map((a) => a.ts).sort()[0];
  return first ? localDateOf(first) : "";
}

/** Whether a review request was already sent and logged on this lead. */
export function reviewRequested(lead: Pick<LeadForCadence, "activity">): boolean {
  return Boolean(reviewAskedOn(lead));
}

/**
 * The schedules that apply, in order. A quote still out on a won job (a
 * second site) runs the quote schedule; the first with a step left wins.
 * A finished job has none.
 */
function plansFor(lead: LeadForCadence, today: string): Plan[] {
  // A finished job is out of contacting altogether (Bill: "a done lead needs
  // to no longer have anything to do with contacting"). The one-time review
  // request prompt on the card is the only ask, and it never comes back as a
  // reminder.
  if (lead.jobDoneAt) return [];
  const stage = String(lead.stage || "");
  const out: Plan[] = [];
  const quote = quotePlan(lead, today);
  if (quote) out.push(quote);
  if (stage !== "won") {
    const fresh = newPlan(lead, today);
    if (fresh && out.length === 0) out.push(fresh);
  }
  return out;
}

function quotePlan(lead: LeadForCadence, today: string): Plan | null {
  const stage = String(lead.stage || "");
  const q = lead.quote;
  if (
    q?.sentAt &&
    OPEN_QUOTE_STATUSES.has(q.status) &&
    !["lost", "not_a_lead", "nurture"].includes(stage)
  ) {
    const sent = localDateOf(q.sentAt);
    const expires = quoteExpiryDate(q)!;
    // Expired with no answer: the step left is a fresh copy, on the first
    // business day it's expired. Only a touch from the expiry day on covers
    // it (re-sending logs a "quote" touch).
    const expired: Omit<CadenceStep, "track"> = {
      key: "quote:expired",
      date: nextBusinessDay(expires),
      kind: "email",
      label: EXPIRED_QUOTE_STEP,
      templateKey: "quote-followup",
    };
    if (today >= expires) {
      // Long expired: left to Bill, not the schedule.
      if (addDays(expires, EXPIRED_STEP_MAX_AGE_DAYS) < today) return null;
      return { track: "quote", startTs: q.sentAt, firstWindow: expires, steps: [expired] };
    }
    // Day 2: a quote they haven't opened gets a call ("did you get it?")
    // instead of the text. Once opened, the usual schedule.
    const unopened = !q.viewedAt && q.status === "sent";
    const day2: Omit<CadenceStep, "track"> = unopened
      ? { key: "quote:d2-unopened", date: addBusinessDays(sent, 2), kind: "call", label: UNOPENED_QUOTE_STEP, templateKey: "quote-followup" }
      : { key: "quote:d2", date: addBusinessDays(sent, 2), kind: "text", label: "Text about the quote", templateKey: "quote-followup" };
    const base: Array<Omit<CadenceStep, "track">> = [
      day2,
      { key: "quote:d5", date: addBusinessDays(sent, 5), kind: "call", label: "Call about the quote", templateKey: "quote-followup" },
      { key: "quote:d12", date: addBusinessDays(sent, 10), kind: "email", label: "Email a quote follow-up", templateKey: "quote-followup" },
    ];
    // The last business day before it expires.
    const lastDay = prevBusinessDay(addDays(expires, -1));
    // Nothing on or after the expiring day except the expiring reminder itself.
    const steps = base.filter((s) => s.date < lastDay);
    if (lastDay > sent) {
      steps.push({ key: "quote:expiring", date: lastDay, kind: "email", label: "Quote expires tomorrow: remind them", templateKey: "quote-expiring" });
    }
    // After the reminder: a fresh copy on the expiry day, if no answer by then.
    steps.push(expired);
    return { track: "quote", startTs: q.sentAt, firstWindow: addDays(sent, 1), steps };
  }
  return null;
}

function newPlan(lead: LeadForCadence, today: string): Plan | null {
  const stage = String(lead.stage || "");
  // A job for a contractor account (or the account itself) is existing
  // business, not a cold lead: no "call, then text" chase.
  if (lead.parentLeadId || lead.isAccount) return null;
  // "New (tried to contact)" is still a new lead: the chase keeps going.
  if ((stage === "new" || stage === "attempted") && !LETTER_SOURCES.has(String(lead.source || ""))) {
    const startIso = lead.createdAt || lead.leadAt || "";
    if (!startIso) return null;
    const start = localDateOf(startIso);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) return null;
    const touched = (lead.activity || []).some(isCadenceTouch);
    if (!touched && addDays(start, NEW_TRACK_MAX_AGE_DAYS) < today) return null;
    // A lead that comes in on a weekend or holiday is first due the next business day.
    const first = nextBusinessDay(start);
    return {
      track: "new",
      // Midnight-ish of the day it came in, so a same-day call counts even
      // when createdAt is a later-typed timestamp.
      startTs: new Date(`${start}T00:00:00Z`).toISOString(),
      firstWindow: start,
      steps: [
        { key: "new:d0", date: first, kind: "call+text", label: "Call, then text if no answer", templateKey: "new-first" },
        { key: "new:d1", date: addBusinessDays(first, 1), kind: "call", label: "Call again", templateKey: "missed" },
        { key: "new:d3", date: addBusinessDays(first, 3), kind: "text", label: "Text: still want a quote?", templateKey: "missed" },
      ],
    };
  }

  return null;
}

/** Swap a step's channel when the lead has no way to use it. */
function fitToContact(
  step: Omit<CadenceStep, "track">,
  track: CadenceTrack,
  lead: LeadForCadence
): Omit<CadenceStep, "track"> {
  const hasPhone = (lead.phone || "").replace(/\D/g, "").length >= 7;
  const hasEmail = (lead.email || "").includes("@");
  const keepLabel = step.key === "quote:expiring" || step.key === "quote:expired" || track === "review";
  if (step.kind === "email" && !hasEmail && hasPhone) {
    return { ...step, kind: "text", label: keepLabel ? step.label : "Text about the quote" };
  }
  if (step.kind !== "email" && !hasPhone && hasEmail) {
    const label = keepLabel ? step.label : track === "quote" ? "Email about the quote" : "Email: tried to reach you";
    const templateKey = step.templateKey === "new-first" ? "missed" : step.templateKey;
    return { ...step, kind: "email", label, templateKey };
  }
  return step;
}

/**
 * The next suggested step for a lead, or null when no schedule applies or
 * every step is covered. `today` only matters for expiry and for leaving
 * old untouched leads alone.
 */
export function nextCadenceStep(lead: LeadForCadence, today: string): CadenceStep | null {
  for (const plan of plansFor(lead, today)) {
    const step = stepOf(plan, lead);
    if (step) return step;
  }
  return null;
}

function stepOf(plan: Plan, lead: LeadForCadence): CadenceStep | null {
  if (plan.steps.length === 0) return null;
  const touches = (lead.activity || [])
    .filter((a) => isCadenceTouch(a) && a.ts > plan.startTs)
    .map((a) => localDateOf(a.ts))
    .sort();

  let i = 0;
  let lastUsed = "";
  for (const day of touches) {
    if (i >= plan.steps.length) break;
    const windowStart = i === 0 ? plan.firstWindow : addDays(plan.steps[i - 1].date, 1);
    const earliest = lastUsed ? (addDays(lastUsed, 1) > windowStart ? addDays(lastUsed, 1) : windowStart) : windowStart;
    if (day >= earliest) {
      i++;
      lastUsed = day;
      // Late touch: anything that was due by then is covered too.
      while (i < plan.steps.length && plan.steps[i].date <= day) i++;
    }
  }
  if (i >= plan.steps.length) return null;
  return { ...fitToContact(plan.steps[i], plan.track, lead), track: plan.track };
}

/** Next-action texts the app itself sets; the schedule may replace them. */
const SYSTEM_NEXT_ACTIONS = new Set(["Follow up on quote", "Check back"]);

/**
 * May the schedule replace this lead's next action? Yes when there is none,
 * it is due today or overdue, the schedule set it, or it is one of the app's
 * own defaults. A next action Bill typed or tapped for a later day stays.
 */
export function canReplaceNextAction(
  lead: Partial<Pick<Lead, "nextAction" | "nextActionAt" | "nextActionAuto">>,
  today: string
): boolean {
  const at = lead.nextActionAt || "";
  if (!at || at <= today) return true;
  if (lead.nextActionAuto === true) return true;
  if (!(lead.nextAction || "").trim()) return true;
  return SYSTEM_NEXT_ACTIONS.has((lead.nextAction || "").trim());
}

/**
 * Next-action fields to write after a save, decided against the fresh lead
 * on the server. `patch` is what the card sent, `computed` what the save
 * rules already added (contact date, stage move), `activity` the new
 * history line if any.
 *
 * - Bill set a next action himself in this save: keep it, and mark it his.
 * - A finished job (Won, job done): no next action at all, ever.
 * - A touch was logged: the next step goes in, unless Bill's own next
 *   action is still ahead.
 */
export function cadencePatch(
  fresh: LeadForCadence & Partial<Pick<Lead, "nextAction" | "nextActionAt" | "nextActionAuto">>,
  patch: Partial<Lead>,
  computed: Partial<Lead>,
  activity: LeadActivity | undefined,
  today: string
): Partial<Lead> {
  const stageAfter = String(computed.stage ?? patch.stage ?? fresh.stage ?? "");
  // "Job done" taken back: back to scheduling.
  const jobUndone = "jobDoneAt" in patch && !patch.jobDoneAt && Boolean(fresh.jobDoneAt);
  if (jobUndone && stageAfter === "won" && !("nextAction" in computed)) {
    if ("nextAction" in patch || "nextActionAt" in patch) return { nextActionAuto: false };
    return { nextAction: "Schedule the job", nextActionAt: today, nextActionAuto: false };
  }
  // A finished job (done now, or already) has nothing to do with contacting:
  // no next action, no follow-up, whatever was left on it or typed.
  if (isDoneAfter(fresh, patch, computed)) {
    const left = (fresh.nextAction || "").trim() || fresh.nextActionAt || fresh.nextActionAuto;
    const typed = "nextAction" in patch || "nextActionAt" in patch || "nextAction" in computed || "nextActionAt" in computed;
    return left || typed ? { nextAction: "", nextActionAt: "", nextActionAuto: false } : {};
  }
  if ("nextAction" in patch || "nextActionAt" in patch) return { nextActionAuto: false };
  const touch = Boolean(activity && isCadenceTouch(activity));
  if (!touch) return {};

  const after: LeadForCadence = {
    ...fresh,
    ...patch,
    ...computed,
    activity: activity ? [...(fresh.activity || []), activity] : fresh.activity,
  };
  const step = nextCadenceStep(after, today);
  if (step && canReplaceNextAction(fresh, today)) {
    return { nextAction: step.label, nextActionAt: step.date, nextActionAuto: true };
  }
  // The schedule just ran out (they talked, or the last step is done) and
  // the schedule's own step is still showing: ask Bill for the next move,
  // unless the save already set a check-back.
  if (!step && fresh.nextActionAuto && !("nextActionAt" in computed)) {
    return { nextAction: "Set the next step", nextActionAt: today, nextActionAuto: false };
  }
  // Any touch (call, text, email, walk, quote) takes care of a follow-up
  // that was due or overdue, so the lead doesn't show overdue after Bill
  // already reached out. A no-answer call tries again the next business day.
  const at = fresh.nextActionAt || "";
  if (
    touch &&
    at &&
    at <= today &&
    !("nextActionAt" in computed) &&
    DUE_STAGES.includes(stageAfter as LeadStage) &&
    activity
  ) {
    return activity.type === "attempt"
      ? { nextAction: fresh.nextAction || "Call back", nextActionAt: addBusinessDays(today, 1), nextActionAuto: false }
      : { nextAction: "Check back", nextActionAt: addBusinessDays(today, CHECK_BACK_BUSINESS_DAYS), nextActionAuto: true };
  }
  return {};
}

/** Whether the lead is a finished job once this save lands (stage still Won, job done). */
function isDoneAfter(fresh: Partial<Lead>, patch: Partial<Lead>, computed: Partial<Lead>): boolean {
  const stage = String(computed.stage ?? patch.stage ?? fresh.stage ?? "");
  const done = computed.jobDoneAt ?? patch.jobDoneAt ?? fresh.jobDoneAt ?? "";
  return stage === "won" && Boolean(done);
}

/** After a contact, when nothing else is scheduled: check back this many business days later. */
export const CHECK_BACK_BUSINESS_DAYS = 3;

/**
 * Next-action fields when the customer first opens a quote: call them
 * today. A next action someone set by hand for a later day stays (see
 * canReplaceNextAction), and only leads still being worked (Due stages)
 * move; a won job keeps "Schedule the job".
 */
export function openedQuotePatch(
  lead: Pick<Lead, "stage"> & Partial<Pick<Lead, "nextAction" | "nextActionAt" | "nextActionAuto" | "jobDoneAt" | "isAccount">>,
  today: string
): Partial<Lead> {
  if (!DUE_STAGES.includes(String(lead.stage || "") as LeadStage)) return {};
  if (lead.jobDoneAt || lead.isAccount) return {};
  if (!canReplaceNextAction(lead, today)) return {};
  return { nextAction: OPENED_QUOTE_ACTION, nextActionAt: today, nextActionAuto: true };
}
