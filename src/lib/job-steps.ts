// One job, one line of steps, the same words on every screen (lead card,
// quote page, Installs): Quoted -> Sold -> Ticket in -> Scheduled -> Done ->
// Paid. Pure: worked out from the lead and its quotes as they are now.

import type { Lead } from "@/lib/leads";
import type { QuoteRequest } from "@/lib/types";

export const JOB_STEP_KEYS = ["quoted", "sold", "ticket", "scheduled", "done", "paid"] as const;
export type JobStepKey = (typeof JOB_STEP_KEYS)[number];

export const JOB_STEP_LABELS: Record<JobStepKey, string> = {
  quoted: "Quoted",
  sold: "Sold",
  ticket: "Ticket in",
  scheduled: "Scheduled",
  done: "Done",
  paid: "Paid",
};

export interface JobStep {
  key: JobStepKey;
  label: string;
  /** yes: reached. next: the step to do now. skipped: a later step was reached without it. no: not yet. */
  state: "yes" | "next" | "skipped" | "no";
  /** A short date for a reached step, e.g. "10/29". */
  when: string;
}

export interface JobSteps {
  steps: JobStep[];
  /** Set when the lead is closed out: "Lost" or "Not a lead". The steps stop there. */
  closed: string;
  /** Plain words for the step to do now, or "" when finished or closed. */
  nextText: string;
}

const NEXT_TEXT: Record<JobStepKey, string> = {
  quoted: "Send the quote",
  sold: "Waiting on the customer",
  ticket: "Enter the MISS DIG ticket",
  scheduled: "Put the job on the calendar",
  done: "Do the job, then mark it done",
  paid: "Collect, then mark it paid",
};

const short = (v: string | undefined) => {
  const m = String(v || "").match(/^\d{4}-(\d{2})-(\d{2})/);
  return m ? `${Number(m[1])}/${Number(m[2])}` : "";
};

type L = Pick<Lead, "stage"> & Partial<Pick<Lead, "jobScheduledAt" | "jobDoneAt" | "paidAt">>;
type Q = Partial<Pick<QuoteRequest, "version" | "sentAt" | "estimateStatus" | "acceptedAt" | "missDigStatus" | "missDigEnteredAt">>;

export function jobSteps(lead: L, quotes: Q[]): JobSteps {
  const sentQ = quotes.filter((q) => Number(q.version || 0) > 0).sort((a, b) => String(a.sentAt || "").localeCompare(String(b.sentAt || "")));
  const accepted = quotes.filter((q) => q.estimateStatus === "accepted");
  const ticketQ = accepted.find((q) => q.missDigStatus === "entered");
  const won = lead.stage === "won";
  const reached: Record<JobStepKey, boolean> = {
    quoted: sentQ.length > 0,
    sold: won,
    ticket: won && Boolean(ticketQ),
    scheduled: won && Boolean(lead.jobScheduledAt),
    done: won && Boolean(lead.jobDoneAt),
    paid: won && Boolean(lead.paidAt),
  };
  const when: Record<JobStepKey, string> = {
    quoted: short(sentQ[sentQ.length - 1]?.sentAt),
    sold: short(accepted[0]?.acceptedAt),
    ticket: short(ticketQ?.missDigEnteredAt),
    scheduled: short(lead.jobScheduledAt),
    done: short(lead.jobDoneAt),
    paid: short(lead.paidAt),
  };
  const closed = lead.stage === "lost" ? "Lost" : lead.stage === "not_a_lead" ? "Not a lead" : "";
  const last = JOB_STEP_KEYS.reduce((n, k, i) => (reached[k] ? i : n), -1);
  // The step to do now: the first one not reached after the furthest reached.
  // A finished job doesn't go back for a ticket or a calendar date.
  const nextIdx = closed || last === JOB_STEP_KEYS.length - 1 ? -1 : last + 1;
  const steps: JobStep[] = JOB_STEP_KEYS.map((key, i) => ({
    key,
    label: JOB_STEP_LABELS[key],
    state: reached[key] ? "yes" : i < last ? "skipped" : i === nextIdx ? "next" : "no",
    when: reached[key] ? when[key] : "",
  }));
  return { steps, closed, nextText: nextIdx >= 0 ? NEXT_TEXT[JOB_STEP_KEYS[nextIdx]] : "" };
}
