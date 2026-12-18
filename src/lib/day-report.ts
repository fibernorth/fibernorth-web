// The 3 PM check: one email to Bill on weekdays with what the team got done
// on leads today, what is still due or overdue (and who is waiting on a
// reply from us), and the quotes to clean up. Pure: no Firebase, no clock,
// no sending. src/app/api/cron/afternoon loads the data and sends it.

import {
  REPLY_TO_THEM,
  followUpOf,
  dueReasonOf,
  isDue,
  isInbound,
  localDateOf,
  shortBy,
  waitingOnUsSince,
  type Lead,
  type LeadActivity,
} from "@/lib/leads";
import { quoteTrack, staleQuoteKind, STALE_LABELS, type StaleKind } from "@/lib/quote-track";
import { indexLeads, leadOfQuote } from "@/lib/quote-links";
import { BILL_EMAIL, SITE, dollars, h, leadUrl, quoteUrl, type Message } from "@/lib/sales-alerts";
import type { QuoteRequest } from "@/lib/types";

/** Logged lines that count as work done on a lead. */
const WORK_TYPES: ReadonlyArray<LeadActivity["type"]> = ["call", "attempt", "text", "email", "walk", "letter", "quote"];

const WORK_WORDS: Partial<Record<LeadActivity["type"], string>> = {
  call: "call",
  attempt: "no answer",
  text: "text",
  email: "email",
  walk: "walk",
  letter: "letter",
  quote: "quote",
};

export interface WorkedLead {
  id: string;
  name: string;
  /** What was logged today, in order: "call", "text", "done: Call back". */
  did: string[];
}

export interface PersonDay {
  /** Their email (lowercase), as stamped on the history lines. */
  by: string;
  name: string;
  leads: WorkedLead[];
}

export interface StillDue {
  id: string;
  name: string;
  action: string;
  /** YYYY-MM-DD it came due ("" for a new lead with no date). */
  at: string;
  owner: string;
  /** The customer called, texted or emailed and nobody has answered. */
  waiting: boolean;
}

export interface StaleQuoteRow {
  quoteId: string;
  name: string;
  kind: StaleKind;
  total: number | null;
}

export interface DayReport {
  today: string;
  people: PersonDay[];
  due: StillDue[];
  stale: StaleQuoteRow[];
}

type QuoteLike = Pick<QuoteRequest, "id" | "name" | "createdAt"> &
  Partial<
    Pick<
      QuoteRequest,
      | "leadId"
      | "estimateStatus"
      | "version"
      | "sentAt"
      | "viewedAt"
      | "lastViewedAt"
      | "viewCount"
      | "expiresAt"
      | "jobDoneAt"
      | "optionClosedAt"
      | "sentTotal"
      | "quotedPrice"
    >
  >;

/** One history line as a few words, or "" when it isn't work. */
function workWord(a: LeadActivity): string {
  if (isInbound(a)) return "";
  if (WORK_TYPES.includes(a.type)) return WORK_WORDS[a.type] || a.type;
  if (a.type === "system" && /^Done: /.test(a.text || "")) return `done: ${a.text.slice(6).trim()}`.slice(0, 60);
  if (a.type === "stage") return (a.text || "").slice(0, 60);
  return "";
}

/**
 * Who worked which leads today, from the history lines stamped with their
 * email. `skip` addresses (Bill) are left out: the report is for him.
 */
export function workedToday(leads: Lead[], today: string, names: Record<string, string> = {}, skip: string[] = [BILL_EMAIL]): PersonDay[] {
  const skipSet = new Set(skip.map((s) => s.toLowerCase()));
  const byPerson = new Map<string, Map<string, WorkedLead>>();
  for (const l of leads) {
    for (const a of l.activity || []) {
      const by = String(a.by || "").toLowerCase();
      if (!by || skipSet.has(by) || !a.ts || localDateOf(a.ts) !== today) continue;
      const word = workWord(a);
      if (!word) continue;
      const mine = byPerson.get(by) ?? new Map<string, WorkedLead>();
      byPerson.set(by, mine);
      const row = mine.get(l.id) ?? { id: l.id, name: l.name || "(no name)", did: [] };
      mine.set(l.id, row);
      row.did.push(word);
    }
  }
  return [...byPerson.entries()]
    .map(([by, m]) => ({
      by,
      name: names[by] || shortBy(by),
      leads: [...m.values()].sort((a, b) => a.name.localeCompare(b.name)),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function buildDayReport(leads: Lead[], quotes: QuoteLike[], today: string, names: Record<string, string> = {}): DayReport {
  const people = workedToday(leads.filter((l) => !l.isAccount), today, names);

  const due: StillDue[] = [];
  for (const l of leads) {
    if (l.isAccount || !isDue(l, today)) continue;
    const since = waitingOnUsSince(l);
    if (since) {
      due.push({ id: l.id, name: l.name || "(no name)", action: REPLY_TO_THEM, at: localDateOf(since), owner: (l.owner || "").trim(), waiting: true });
      continue;
    }
    const f = followUpOf(l, today);
    due.push({
      id: l.id,
      name: l.name || "(no name)",
      action: dueReasonOf(l, today) || f.action || "Call",
      at: f.at,
      owner: (l.owner || "").trim(),
      waiting: false,
    });
  }
  // Waiting on us first, then oldest due first.
  due.sort((a, b) => Number(b.waiting) - Number(a.waiting) || (a.at || "0000").localeCompare(b.at || "0000") || a.name.localeCompare(b.name));

  const index = indexLeads(leads);
  const stale: StaleQuoteRow[] = [];
  for (const q of quotes) {
    const lead = leadOfQuote(q, index);
    const kind = staleQuoteKind(q, quoteTrack(q as Parameters<typeof quoteTrack>[0], today, lead), lead, today);
    if (!kind) continue;
    stale.push({ quoteId: q.id, name: lead?.name || q.name || "(no name)", kind, total: q.sentTotal ?? q.quotedPrice ?? null });
  }
  stale.sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));

  return { today, people, due, stale };
}

/** Rows shown per section; the rest are counted with a link. */
export const DAY_CAP = { due: 40, stale: 20 };

const shortDay = (ymd: string): string => {
  const m = ymd.match(/^\d{4}-(\d{2})-(\d{2})$/);
  return m ? `${Number(m[1])}/${Number(m[2])}` : ymd;
};

const wrap = (inner: string) =>
  `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#222;max-width:620px">${inner}</div>`;

export function dayReportEmail(r: DayReport): Message {
  const { today, people, due, stale } = r;
  const touched = people.reduce((n, p) => n + p.leads.length, 0);
  const waiting = due.filter((d) => d.waiting).length;
  const overdue = due.filter((d) => d.at && d.at < today).length;
  const subjectParts = [
    people.length ? people.map((p) => `${p.name} worked ${p.leads.length}`).join(", ") : "no lead work logged",
    `${due.length} still due`,
    waiting ? `${waiting} waiting on a reply` : "",
  ].filter(Boolean);
  const subject = `3 PM check ${shortDay(today)}: ${subjectParts.join(", ")}`;

  const html: string[] = [];
  const text: string[] = [];
  const intro =
    `Here's where leads stand at 3 PM. ` +
    `${touched} lead${touched === 1 ? "" : "s"} worked today, ${due.length} still due` +
    `${overdue ? ` (${overdue} from before today)` : ""}` +
    `${waiting ? `, and ${waiting} customer${waiting === 1 ? " is" : "s are"} waiting on a reply` : ""}.`;
  html.push(`<p>${h(intro)}</p>`);
  text.push(intro);

  const link = (id: string, name: string) => `<a href="${h(leadUrl(id))}"><strong>${h(name)}</strong></a>`;

  // Worked today
  html.push(`<h3 style="margin:18px 0 6px">Worked today</h3>`);
  text.push("", "Worked today");
  if (!people.length) {
    html.push(`<p>Nobody logged a call, text, email or walk on a lead today.</p>`);
    text.push("Nobody logged a call, text, email or walk on a lead today.");
  }
  for (const p of people) {
    html.push(`<p style="margin:8px 0 4px"><strong>${h(p.name)}</strong>: ${p.leads.length} lead${p.leads.length === 1 ? "" : "s"}</p><ul style="padding-left:18px;margin:0">`);
    text.push(`${p.name}: ${p.leads.length} lead${p.leads.length === 1 ? "" : "s"}`);
    for (const l of p.leads) {
      html.push(`<li>${link(l.id, l.name)}: ${h(l.did.join(", "))}</li>`);
      text.push(`- ${l.name}: ${l.did.join(", ")} ${leadUrl(l.id)}`);
    }
    html.push(`</ul>`);
  }

  // Still due
  html.push(`<h3 style="margin:18px 0 6px">Still due (${due.length})</h3>`);
  text.push("", `Still due (${due.length})`);
  if (!due.length) {
    html.push(`<p>Nothing left on Due.</p>`);
    text.push("Nothing left on Due.");
  } else {
    html.push(`<ul style="padding-left:18px;margin:0">`);
    for (const d of due.slice(0, DAY_CAP.due)) {
      const when = d.at && d.at < today ? ` (since ${shortDay(d.at)})` : "";
      const who = d.owner ? ` · ${d.owner}` : "";
      const flag = d.waiting ? `<span style="color:#b91c1c;font-weight:bold">Customer waiting: </span>` : "";
      html.push(`<li style="margin-bottom:4px">${flag}${link(d.id, d.name)}: ${h(d.action)}${when ? `<span style="color:#b45309">${h(when)}</span>` : ""}${h(who)}</li>`);
      text.push(`- ${d.waiting ? "Customer waiting: " : ""}${d.name}: ${d.action}${when}${who} ${leadUrl(d.id)}`);
    }
    html.push(`</ul>`);
    if (due.length > DAY_CAP.due) {
      html.push(`<p style="font-size:13px">And ${due.length - DAY_CAP.due} more. <a href="${h(`${SITE}/admin/leads`)}">See Due</a></p>`);
      text.push(`  And ${due.length - DAY_CAP.due} more: ${SITE}/admin/leads`);
    }
  }

  // Quotes to clean up
  if (stale.length) {
    const drafts = stale.filter((s) => s.kind === "draft").length;
    const expired = stale.length - drafts;
    const cleanUrl = `${SITE}/admin/quotes?filter=cleanup`;
    html.push(`<h3 style="margin:18px 0 6px">Quotes to resend or close (${stale.length})</h3>`);
    html.push(`<p style="color:#666;font-size:13px">${drafts} never sent, ${expired} ran out. All on open leads.</p><ul style="padding-left:18px;margin:0">`);
    text.push("", `Quotes to resend or close (${stale.length}): ${drafts} never sent, ${expired} ran out`);
    for (const s of stale.slice(0, DAY_CAP.stale)) {
      const amt = s.total != null ? ` ${dollars(s.total)}` : "";
      html.push(`<li><a href="${h(quoteUrl(s.quoteId))}"><strong>${h(s.name)}</strong></a>${h(amt)}: ${h(STALE_LABELS[s.kind].toLowerCase())}</li>`);
      text.push(`- ${s.name}${amt}: ${STALE_LABELS[s.kind].toLowerCase()} ${quoteUrl(s.quoteId)}`);
    }
    html.push(`</ul><p style="font-size:13px"><a href="${h(cleanUrl)}">Open the clean up list</a></p>`);
    text.push(`  Clean up list: ${cleanUrl}`);
  }

  return { subject: subject.slice(0, 200), html: wrap(html.join("\n")), text: text.join("\n") };
}
