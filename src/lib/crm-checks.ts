// Things in the CRM that don't add up, each with the one place to fix it.
// Pure: the dashboard card, the Quotes page and the tests share one copy.
// (Bill, Dec 2026: leads and quotes should always tell the same story.)
//
// Every check is worked out from the records as they are now, so the list
// empties itself as things get fixed. Nothing here changes a record.

import { parseMoney, type Lead } from "@/lib/leads";
import { money, sentTotalOf } from "@/lib/proposal";
import { indexLeads, leadOfQuote } from "@/lib/quote-links";
import { quoteTrack } from "@/lib/quote-track";
import type { QuoteRequest } from "@/lib/types";

export type CrmCheckKind = "expired" | "old-draft" | "no-lead" | "quoted-not-sent" | "won-no-sale";

export const CRM_CHECK_TITLES: Record<CrmCheckKind, string> = {
  expired: "Quotes that ran out, lead still open",
  "old-draft": "Quotes started and never sent",
  "no-lead": "Quotes with no lead",
  "quoted-not-sent": "Lead says Quoted, but nothing was sent",
  "won-no-sale": "Sold with no sale amount",
};

/** What to do about each kind, in a few words. */
export const CRM_CHECK_FIX: Record<CrmCheckKind, string> = {
  expired: "Send a fresh version, or close out the lead.",
  "old-draft": "Finish and send it, or delete it.",
  "no-lead": "Attach it to a lead, or make one from it.",
  "quoted-not-sent": "Send the quote, or move the lead back.",
  "won-no-sale": "Type the sale amount on the lead.",
};

/** A draft untouched this many days is on the list. */
export const OLD_DRAFT_DAYS = 14;

export interface CrmCheckItem {
  kind: CrmCheckKind;
  /** Who: the lead's or the quote's name. */
  name: string;
  /** "$4,000 · ran out Nov 12" */
  detail: string;
  /** Where to fix it. */
  href: string;
  dollars: number;
}

export interface CrmChecks {
  items: CrmCheckItem[];
  byKind: Record<CrmCheckKind, CrmCheckItem[]>;
  total: number;
}

const OPEN_STAGES = new Set(["new", "attempted", "contacted", "walk_scheduled", "walk_done", "quoted", "nurture"]);
const shortDay = (ymd: string) => {
  const m = ymd.match(/^\d{4}-(\d{2})-(\d{2})/);
  return m ? `${Number(m[1])}/${Number(m[2])}` : "";
};

type Q = QuoteRequest & { deleted?: boolean; deletedAt?: string };

export function crmChecks(leads: Lead[], quotesIn: Q[], today: string): CrmChecks {
  const quotes = quotesIn.filter((q) => !q.deleted && !q.deletedAt);
  const index = indexLeads(leads);
  const items: CrmCheckItem[] = [];
  const cutoff = new Date(Date.parse(`${today}T12:00:00Z`) - OLD_DRAFT_DAYS * 86400000).toISOString();
  const sentByLead = new Map<string, number>();

  for (const q of quotes) {
    const lead = leadOfQuote(q, index);
    if (lead && Number(q.version || 0) > 0) sentByLead.set(lead.id, (sentByLead.get(lead.id) || 0) + 1);
    const t = quoteTrack(q, today, lead);
    const price = (q.version ? sentTotalOf(q) : q.quotedPrice) || 0;
    const priceText = price > 0 ? money(price) : "";
    if (!lead) {
      // A request already closed by hand isn't waiting on anyone.
      if (q.status === "closed" && !q.version) continue;
      items.push({
        kind: "no-lead",
        name: q.name || "(no name)",
        detail: [priceText, q.address || ""].filter(Boolean).join(" · "),
        href: `/admin/quotes/${q.id}`,
        dollars: price,
      });
      continue;
    }
    if (!OPEN_STAGES.has(String(lead.stage))) continue;
    if (t.bucket === "expired") {
      items.push({
        kind: "expired",
        name: lead.name || q.name || "(no name)",
        detail: [priceText, t.goodThrough ? `ran out ${shortDay(t.goodThrough)}` : "ran out"].filter(Boolean).join(" · "),
        href: `/admin/quotes/${q.id}`,
        dollars: price,
      });
    } else if (t.bucket === "draft" && (q.createdAt || "") < cutoff && q.approvalStatus !== "pending") {
      items.push({
        kind: "old-draft",
        name: lead.name || q.name || "(no name)",
        detail: [priceText || "no price yet", q.createdAt ? `started ${shortDay(q.createdAt)}` : ""].filter(Boolean).join(" · "),
        href: `/admin/quotes/${q.id}`,
        dollars: price,
      });
    }
  }

  for (const l of leads) {
    if (l.stage === "quoted" && !sentByLead.get(l.id)) {
      items.push({ kind: "quoted-not-sent", name: l.name || "(no name)", detail: l.address || "", href: `/admin/leads?lead=${l.id}`, dollars: 0 });
    }
    if (l.stage === "won" && l.isAccount !== true) {
      const typed = parseMoney(l.saleAmount);
      const badge = l.quote?.status === "accepted" && typeof l.quote.total === "number" ? l.quote.total : 0;
      if (!(typed && typed > 0) && !(badge > 0)) {
        items.push({ kind: "won-no-sale", name: l.name || "(no name)", detail: l.address || "", href: `/admin/leads?lead=${l.id}`, dollars: 0 });
      }
    }
  }

  const kinds = Object.keys(CRM_CHECK_TITLES) as CrmCheckKind[];
  const byKind = Object.fromEntries(kinds.map((k) => [k, [] as CrmCheckItem[]])) as CrmChecks["byKind"];
  for (const it of items) byKind[it.kind].push(it);
  for (const k of kinds) byKind[k].sort((a, b) => b.dollars - a.dollars || a.name.localeCompare(b.name));
  return { items, byKind, total: items.length };
}
