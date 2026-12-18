import { DUE_STAGES, STAGE_LABELS, localDateOf, type Lead, type LeadStage } from "@/lib/leads";
import { businessDaysBetween } from "@/lib/business-days";
import { quoteLastValidDay, statusOn } from "@/lib/proposal";
import type { QuoteRequest } from "@/lib/types";

// Where a quote stands with the customer, for the Quotes page and the lead
// card: sent when and how long ago, opened or not (first, last, how often),
// and when it runs out. Pure, so both screens say the same thing.
//
// The lead decides, when there is one (Bill, Dec 2026: a finished job's quote
// was still listed under Accepted). A quote never disagrees with its lead:
// the job is done or paid -> its accepted quote is Finished; the lead is Lost
// or Not a lead -> its open quotes are closed. This is worked out here from
// the lead as it is now, so it holds even for records nobody went back and
// stamped.

export type QuoteBucket = "draft" | "waiting" | "opened" | "accepted" | "finished" | "declined" | "expired";

export const BUCKET_LABELS: Record<QuoteBucket, string> = {
  draft: "Not sent",
  waiting: "Sent, not opened",
  opened: "Opened",
  accepted: "Accepted",
  finished: "Finished",
  declined: "Declined or closed",
  expired: "Expired",
};

export interface QuoteTrack {
  bucket: QuoteBucket;
  /** Detroit day it was (last) sent, or "" for a draft. */
  sentDay: string;
  /** Business days since it was sent (0 = sent today). */
  sentAgo: number | null;
  /** Days since the request came in. */
  requestAgo: number | null;
  openedAt: string;
  lastOpenedAt: string;
  opens: number;
  /** Last day it's good through, and business days left (negative once past). */
  goodThrough: string;
  daysLeft: number | null;
  /** Sent 3+ business days ago and never opened: worth a call. */
  unopenedNudge: boolean;
  /** Why the lead put it in this group ("Job done Oct 29", "Lead marked Lost"), or "". */
  why: string;
}

/** The part of a lead that decides where its quotes stand. */
export type QuoteLead = Pick<Lead, "stage"> & Partial<Pick<Lead, "jobDoneAt" | "paidAt" | "quoteId">>;

type Q = Pick<
  QuoteRequest,
  "estimateStatus" | "version" | "sentAt" | "viewedAt" | "lastViewedAt" | "viewCount" | "expiresAt" | "createdAt"
> &
  Partial<Pick<QuoteRequest, "jobDoneAt" | "id" | "optionClosedAt">>;

/**
 * Whether the lead's finished job is this quote's job: the accepted quote,
 * or the lead's own quote when none was accepted (a job sold by phone).
 */
function isFinishedJobQuote(q: Q, lead: QuoteLead | null | undefined): boolean {
  if (!lead || lead.stage !== "won" || !(lead.jobDoneAt || lead.paidAt)) return false;
  if (q.estimateStatus === "accepted") return true;
  if (q.estimateStatus === "declined" || q.optionClosedAt) return false;
  return Boolean(q.id && lead.quoteId === q.id && q.version);
}

export function quoteTrack(q: Q, today: string, lead?: QuoteLead | null): QuoteTrack {
  const sent = Boolean(q.version && q.estimateStatus && q.estimateStatus !== "draft" && q.sentAt);
  const status = statusOn(q, today);
  const finished = Boolean(q.jobDoneAt) || isFinishedJobQuote(q, lead);
  const leadClosed = !finished && status !== "accepted" && (lead?.stage === "lost" || lead?.stage === "not_a_lead");
  const doneDay = q.jobDoneAt || lead?.jobDoneAt || "";
  const why = finished
    ? lead?.paidAt
      ? `Job done and paid ${plainDayOrBlank(lead.paidAt)}`.trim()
      : `Job done ${plainDayOrBlank(doneDay)}`.trim()
    : leadClosed
      ? `Lead marked ${STAGE_LABELS[lead!.stage as LeadStage] ?? lead!.stage}`
      : "";
  // The job got done: Finished, whatever the quote's own state was.
  const bucket: QuoteBucket = finished
    ? "finished"
    : leadClosed
      ? "declined"
    : !sent
    ? "draft"
    : status === "accepted"
      ? "accepted"
      : status === "declined"
        ? "declined"
        : status === "expired"
          ? "expired"
          : q.viewedAt
            ? "opened"
            : "waiting";
  const sentDay = sent ? localDateOf(q.sentAt as string) : "";
  const sentAgo = sentDay ? businessDaysBetween(sentDay, today) : null;
  const createdDay = q.createdAt ? localDateOf(q.createdAt) : "";
  const requestAgo = createdDay ? businessDaysBetween(createdDay, today) : null;
  const goodThrough = sent ? quoteLastValidDay(q) || "" : "";
  const daysLeft = goodThrough ? businessDaysBetween(today, goodThrough) : null;
  return {
    bucket,
    sentDay,
    sentAgo,
    requestAgo,
    openedAt: q.viewedAt || "",
    lastOpenedAt: q.lastViewedAt || q.viewedAt || "",
    opens: Number(q.viewCount || 0),
    goodThrough,
    daysLeft,
    unopenedNudge: bucket === "waiting" && (sentAgo ?? 0) >= 3,
    why,
  };
}

function plainDayOrBlank(d: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? plainDay(d) : "";
}

const plainDay = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const plainWhen = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Detroit" });

export function agoText(n: number | null): string {
  if (n === null) return "";
  if (n <= 0) return "today";
  return `${n} business day${n === 1 ? "" : "s"} ago`;
}

/** One line for a card: "Sent Sep 24 (3 business days ago) · Opened Sep 26, 3:04 AM · 3 opens". */
export function trackLine(t: QuoteTrack): string {
  if (t.why) return [t.why, ...(t.sentDay ? [`sent ${plainDay(t.sentDay)}`] : ["never sent"])].join(" · ");
  if (t.bucket === "draft") return t.requestAgo !== null ? `Not sent yet · request came in ${agoText(t.requestAgo)}` : "Not sent yet";
  const parts = [`Sent ${plainDay(t.sentDay)} (${agoText(t.sentAgo)})`];
  if (t.openedAt) {
    parts.push(`Opened ${plainWhen(t.openedAt)}`);
    if (t.opens > 1) parts.push(`${t.opens} opens, last ${plainWhen(t.lastOpenedAt)}`);
  } else {
    parts.push("Not opened yet");
  }
  if (t.bucket === "waiting" || t.bucket === "opened") {
    if (t.daysLeft !== null && t.daysLeft >= 0) parts.push(`good through ${plainDay(t.goodThrough)}`);
  }
  return parts.join(" · ");
}

// ---- Quotes not sent ------------------------------------------------------
// A drawn quote that never went out is money left on the table (Nov 7: 12
// drafts worth $65k sitting unsent). Drafts on a lead older than this many
// days show on the dashboard's "Quotes not sent" card.

export const DRAFT_STALE_DAYS = 2;

type DraftInput = Pick<QuoteRequest, "id" | "name" | "createdAt"> &
  Partial<Pick<QuoteRequest, "leadId" | "version" | "quotedPrice" | "jobDoneAt">> & {
    deleted?: boolean;
    deletedAt?: string;
  };

export interface UnsentDraft {
  id: string;
  name: string;
  leadId: string;
  /** Calendar days since the quote was started. */
  ageDays: number;
  price: number | null;
}

/**
 * Draft quotes on a lead (never sent: version 0 or missing, not deleted)
 * started more than `minDays` days ago, oldest first.
 */
export function unsentDrafts(quotes: DraftInput[], today: string, minDays = DRAFT_STALE_DAYS): UnsentDraft[] {
  const out: UnsentDraft[] = [];
  for (const q of quotes) {
    if (!q.leadId || q.deleted || q.deletedAt || q.jobDoneAt) continue;
    if (Number(q.version || 0) > 0) continue;
    const day = q.createdAt ? localDateOf(q.createdAt) : "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
    const ageDays = Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${day}T12:00:00Z`)) / 86400000);
    if (!(ageDays > minDays)) continue;
    const price = typeof q.quotedPrice === "number" && Number.isFinite(q.quotedPrice) ? q.quotedPrice : null;
    out.push({ id: q.id, name: q.name || "", leadId: q.leadId, ageDays, price });
  }
  return out.sort((a, b) => b.ageDays - a.ageDays || a.name.localeCompare(b.name));
}

/** Sum of the drafts' prices (drafts with no price count 0). */
export function unsentDraftsTotal(drafts: UnsentDraft[]): number {
  return Math.round(drafts.reduce((s, d) => s + (d.price ?? 0), 0) * 100) / 100;
}

// ---- Clean up: quotes to close or resend ------------------------------------
// Open leads (or long-term ones) whose quote is going nowhere: a draft that
// never went out after DRAFT_STALE_DAYS days, or a sent quote that ran out.
// Maddy resends it (a fresh copy) or closes it, so the lists stay true.

export type StaleKind = "draft" | "expired";

export const STALE_LABELS: Record<StaleKind, string> = {
  draft: "Never sent",
  expired: "Ran out",
};


/**
 * Why this quote belongs on the Clean up list, or null. Only quotes on a
 * lead that's still open or long-term; `t` is its quoteTrack for today.
 */
export function staleQuoteKind(
  q: Pick<QuoteRequest, "createdAt"> & Partial<Pick<QuoteRequest, "version">>,
  t: Pick<QuoteTrack, "bucket">,
  lead: Pick<Lead, "stage"> | null | undefined,
  today: string
): StaleKind | null {
  if (!lead || !DUE_STAGES.includes(lead.stage as LeadStage)) return null;
  if (t.bucket === "expired") return "expired";
  if (t.bucket !== "draft" || Number(q.version || 0) > 0) return null;
  const day = q.createdAt ? localDateOf(q.createdAt) : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const ageDays = Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${day}T12:00:00Z`)) / 86400000);
  return ageDays > DRAFT_STALE_DAYS ? "draft" : null;
}
