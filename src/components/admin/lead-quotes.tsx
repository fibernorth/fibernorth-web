"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { where } from "firebase/firestore";
import { Loader2, Plus } from "lucide-react";
import { useFirestoreCollection } from "@/hooks/use-firestore-collection";
import { useAuth } from "@/context/auth-provider";
import { addQuoteOption, createQuoteForLead } from "@/actions/quotes";
import { sameSiteQuote } from "@/lib/quote-options";
import { JobStepsStrip } from "@/components/admin/job-steps";
import { SERVICES } from "@/lib/constants";
import { isQuoteExpiredOn, money, sentTotalOf, unsentChanges } from "@/lib/proposal";
import { useToday } from "@/hooks/use-today";
import type { Lead } from "@/lib/leads";
import type { QuoteRequest } from "@/lib/types";
import { quoteTrack, trackLine } from "@/lib/quote-track";

// Every quote on a lead: one per job site, and options for a site (the same
// job priced different ways, src/lib/quote-options.ts) next to each other.
// A homeowner has one; a contractor sends address after address and each
// gets its own map, Bore-ON design and proposal link, while the lead itself
// stays one row in the pipeline.

const BORE_ON_LABEL: Record<string, string> = {
  draft: "in Bore-ON",
  "in-review": "designed",
  approved: "design approved",
  transferred: "job in Bore-ON",
  archived: "archived",
};

const inputCls =
  "px-3 py-2 bg-muted border border-border rounded-md text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-primary";

export function LeadQuotes({ lead }: { lead: Lead }) {
  const { getIdToken } = useAuth();
  const router = useRouter();
  const today = useToday();
  const constraints = useMemo(() => [where("leadId", "==", lead.id)], [lead.id]);
  const { data, loading } = useFirestoreCollection<QuoteRequest>("quoteRequests", { constraints });
  const quotes = useMemo(() => {
    // Newest site first; a site's options together, Option A first.
    const groupStart = new Map<string, string>();
    for (const q of data) {
      const g = q.optionGroup || q.id;
      const t = q.createdAt || "";
      if (!groupStart.has(g) || t < groupStart.get(g)!) groupStart.set(g, t);
    }
    const startOf = (q: QuoteRequest) => groupStart.get(q.optionGroup || q.id) || "";
    return [...data].sort(
      (a, b) =>
        startOf(b).localeCompare(startOf(a)) ||
        (a.optionGroup || a.id).localeCompare(b.optionGroup || b.id) ||
        (a.createdAt || "").localeCompare(b.createdAt || "")
    );
  }, [data]);

  const [adding, setAdding] = useState(false);
  const [address, setAddress] = useState("");
  const [serviceType, setServiceType] = useState(lead.serviceType || "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  // Same site as a quote already here: usually another option or a
  // revision, not a second job. Ask before starting a separate quote.
  const [confirmSeparate, setConfirmSeparate] = useState(false);
  const match = useMemo(() => (adding ? sameSiteQuote(address, data) : null), [adding, address, data]);

  const addOption = async (fromId: string) => {
    setErr("");
    setBusy(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error("Session expired, sign in again");
      const { quoteId } = await addQuoteOption(fromId, token);
      router.push(`/admin/quotes/${quoteId}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't add the option");
      setBusy(false);
    }
  };

  const add = async () => {
    if (match && !confirmSeparate) return;
    setErr("");
    setBusy(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error("Session expired, sign in again");
      const { quoteId } = await createQuoteForLead(lead.id, { address, serviceType }, token);
      router.push(`/admin/quotes/${quoteId}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't start the quote");
      setBusy(false);
    }
  };

  if (lead.stage === "not_a_lead") return null;

  return (
    <div className="space-y-2 border-t border-border pt-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground uppercase tracking-wider">
          Quotes{quotes.length > 1 ? ` (${quotes.length})` : ""}
        </p>
        {!adding && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="flex items-center gap-1 text-xs px-2.5 py-1 border border-border rounded-md hover:border-primary hover:text-primary transition-colors"
          >
            <Plus className="h-3 w-3" /> {quotes.length ? "Quote another site" : "Make a quote"}
          </button>
        )}
      </div>

      {!loading && (quotes.some((q) => q.version) || lead.stage === "won") && <JobStepsStrip lead={lead} quotes={data} />}

      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
      ) : quotes.length === 0 ? (
        <p className="text-sm text-muted-foreground">No quote yet.</p>
      ) : (
        <ul className="space-y-1">
          {quotes.map((q) => {
            const sent = q.estimateStatus && q.estimateStatus !== "draft" && !!q.version;
            const status = sent ? `${q.estimateStatus}${q.version ? ` v${q.version}` : ""}` : "draft";
            // Sent quotes show what the customer got; later edits show apart.
            const sentTotal = sentTotalOf(q);
            const unsent = unsentChanges(q);
            const t = quoteTrack(q, today, lead);
            return (
              <li key={q.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-sm">
                <Link href={`/admin/quotes/${q.id}`} className="text-primary hover:underline font-medium">
                  {q.optionGroup && q.optionLabel ? `${q.optionLabel}: ` : ""}
                  {q.address || "No address yet"}
                </Link>
                <span className="text-muted-foreground capitalize">{t.bucket === "finished" ? "finished" : status}</span>
                {isQuoteExpiredOn(q, today) && (
                  <span className="text-xs px-2 py-0.5 rounded-full bg-destructive/10 text-destructive font-medium">Expired</span>
                )}
                {sent && sentTotal !== null ? (
                  <span className="tabular-nums">{money(sentTotal)}</span>
                ) : (
                  typeof q.quotedPrice === "number" &&
                  q.quotedPrice > 0 && <span className="tabular-nums">{money(q.quotedPrice)}</span>
                )}
                {sent && unsent.changed && (
                  <span className="text-xs text-secondary">
                    Unsent changes{unsent.total !== null ? `: ${money(unsent.total)}` : ""}
                  </span>
                )}
                {q.optionClosedAt && <span className="text-xs text-muted-foreground">{q.optionClosedFor === "lead" ? "closed with the lead" : "option closed"}</span>}
                {q.boreOnStatus && (
                  <span className="text-xs text-muted-foreground">{BORE_ON_LABEL[q.boreOnStatus] ?? q.boreOnStatus}</span>
                )}
                <span className={`w-full text-xs ${t.unopenedNudge ? "text-secondary font-medium" : "text-muted-foreground"}`}>
                  {trackLine(t)}
                  {t.unopenedNudge ? " · worth a call" : ""}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {adding && (
        <div className="flex flex-wrap gap-2 items-start">
          <input
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Job site address"
            aria-label="Job site address"
            className={`${inputCls} flex-1 min-w-[220px]`}
            autoFocus
          />
          <select
            value={serviceType}
            onChange={(e) => setServiceType(e.target.value)}
            aria-label="Service"
            className={inputCls}
          >
            <option value="">Service...</option>
            {SERVICES.map((s) => (
              <option key={s.slug} value={s.slug}>{s.name}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={add}
            disabled={busy || !address.trim() || (!!match && !confirmSeparate)}
            className="px-3 py-2 text-sm bg-primary text-primary-foreground rounded-md disabled:opacity-50 flex items-center gap-2"
          >
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Start quote
          </button>
          <button
            type="button"
            onClick={() => { setAdding(false); setErr(""); setConfirmSeparate(false); }}
            disabled={busy}
            className="px-3 py-2 text-sm border border-border rounded-md hover:bg-muted"
          >
            Cancel
          </button>
          {match && !confirmSeparate && (
            <div className="w-full rounded-md border border-secondary/50 bg-secondary/5 p-3 text-sm space-y-2">
              <p>
                There&apos;s already a quote for this address
                {match.optionLabel ? ` (${match.optionLabel})` : ""}. Most of the time that&apos;s the same job, not a new one.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void addOption(match.id)}
                  className="px-3 py-1.5 rounded-md bg-primary text-primary-foreground text-sm font-medium disabled:opacity-50"
                >
                  Price another option (customer picks one)
                </button>
                <Link href={`/admin/quotes/${match.id}`} className="px-3 py-1.5 rounded-md border border-border text-sm hover:bg-muted">
                  Change that quote instead
                </Link>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmSeparate(true)}
                  className="px-3 py-1.5 rounded-md text-sm underline text-muted-foreground"
                >
                  It&apos;s a separate job
                </button>
              </div>
            </div>
          )}
          {err && <p className="w-full text-sm text-destructive">{err}</p>}
        </div>
      )}
    </div>
  );
}
