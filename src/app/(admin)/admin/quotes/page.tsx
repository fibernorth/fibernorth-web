"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";

import { useFirestoreCollection } from "@/hooks/use-firestore-collection";
import { useAuth } from "@/context/auth-provider";
import { deleteQuote, updateQuoteListFields } from "@/actions/quotes";
import { isQuoteExpiredOn, money, sentTotalOf, statusOn, unsentChanges } from "@/lib/proposal";
import { useToday } from "@/hooks/use-today";
import { MessageSquareQuote, Loader2, Search, TriangleAlert } from "lucide-react";
import { orderBy } from "firebase/firestore";
import { SERVICES } from "@/lib/constants";
import type { QuoteRequest } from "@/lib/types";
import { QuoteMapViewer } from "@/components/admin/quote-map-viewer";
import { QuoteWorkbench } from "@/components/admin/quote-workbench";
import { DeleteDialog } from "@/components/admin/delete-dialog";
import { OwnerOnlyNote } from "@/components/admin/owner-only";
import { useIsOwner } from "@/hooks/use-is-owner";
import type { PullAllResult } from "@/services/bore-on-pull-all";
import { BUCKET_LABELS, STALE_LABELS, quoteTrack, staleQuoteKind, trackLine, type QuoteBucket } from "@/lib/quote-track";
import { cn } from "@/lib/utils";
import { AddToCalendar } from "@/components/admin/add-to-calendar";
import { bookWalkOnLead, recordJobOnLead, type LeadPatchSave } from "@/components/admin/lead-calendar-actions";
import { saveLead } from "@/actions/leads";
import { useAdminAccess } from "@/context/admin-access";
import { visibleLeads, visibleQuotes } from "@/lib/roles";
import { STAGE_LABELS, type Lead, type LeadStage } from "@/lib/leads";
import { CrmChecksCard } from "@/components/admin/crm-checks-card";
import { indexLeads, leadOfQuote } from "@/lib/quote-links";
import { matchesSearch, quoteHaystack } from "@/lib/quote-search";
import { AttachQuoteToLead } from "@/components/admin/quote-attach-lead";

// "approval": sales quotes in the approval queue (shown when there are any).
// "cleanup": open leads' quotes that never went out or ran out (close or resend).
type Filter = "all" | "approval" | "cleanup" | QuoteBucket;
const FILTERS: Filter[] = ["all", "approval", "cleanup", "waiting", "opened", "draft", "accepted", "finished", "declined", "expired"];
const BUCKET_STYLE: Record<QuoteBucket, string> = {
  draft: "bg-muted text-muted-foreground",
  waiting: "bg-secondary/15 text-secondary",
  opened: "bg-primary/15 text-primary",
  accepted: "bg-accent/15 text-accent",
  finished: "bg-muted text-foreground",
  declined: "bg-destructive/10 text-destructive",
  expired: "bg-destructive/10 text-destructive",
};

const moneyOr = (n: number | null) => (typeof n === "number" ? money(n) : "no price");

const statusColors: Record<string, string> = {
  new: "bg-primary/10 text-primary",
  contacted: "bg-secondary/10 text-secondary",
  quoted: "bg-accent/10 text-accent",
  closed: "bg-muted text-muted-foreground",
};

function serviceName(slugOrName: string): string {
  const match = SERVICES.find((s) => s.slug === slugOrName);
  return match ? match.name : slugOrName;
}

export default function AdminQuotesPage() {
  const { data: allQuotes, loading } = useFirestoreCollection<QuoteRequest>("quoteRequests", {
    constraints: [orderBy("createdAt", "desc")],
  });
  // "Just mine" leads' quotes: owners only.
  const access = useAdminAccess();
  // The leads, for each quote's lead and contractor name, the "No lead"
  // warning and the search. If they can't be read, the list still works.
  const { data: allLeads, loading: leadsLoading, error: leadsError } = useFirestoreCollection<Lead>("leads");
  const privateLeadIds = useMemo(() => new Set(allLeads.filter((l) => l.private === true).map((l) => l.id)), [allLeads]);
  const data = useMemo(
    () => visibleQuotes(allQuotes, access.owner, privateLeadIds),
    [allQuotes, access.owner, privateLeadIds]
  );
  const leadIndex = useMemo(() => indexLeads(visibleLeads(allLeads, access.owner)), [allLeads, access.owner]);
  const leadsReady = !leadsLoading && !leadsError;
  /** The quote's lead and the contractor it's a job for (when the leads loaded). */
  const linkOf = useCallback(
    (q: QuoteRequest) => {
      const lead = leadOfQuote(q, leadIndex);
      const parent = lead?.parentLeadId ? leadIndex.byId.get(lead.parentLeadId) ?? null : null;
      return { lead, parent };
    },
    [leadIndex]
  );
  // No lead: none named and none pointing at it. Before the leads load, only
  // a quote with no leadId at all counts.
  const noLead = (q: QuoteRequest) => (leadsReady ? !linkOf(q).lead : !q.leadId);
  const [search, setSearch] = useState("");
  const hits = useMemo(() => {
    if (!search.trim()) return null;
    const out = new Set<string>();
    for (const q of data) {
      const { lead, parent } = linkOf(q);
      if (matchesSearch(search, quoteHaystack(q, lead, parent))) out.add(q.id);
    }
    return out;
  }, [search, data, linkOf]);
  const { getIdToken } = useAuth();
  const isOwner = useIsOwner();
  const today = useToday();
  const [rowError, setRowError] = useState<Record<string, string>>({});
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});
  const [notesSaving, setNotesSaving] = useState<Record<string, boolean>>({});
  const [workbenchId, setWorkbenchId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  // /admin/quotes?filter=approval (the dashboard's approval card) or
  // ?filter=draft (its "Quotes not sent" card), or any other filter.
  useEffect(() => {
    const f = new URLSearchParams(window.location.search).get("filter");
    if (f && (FILTERS as string[]).includes(f)) setFilter(f as Filter);
  }, []);
  const [sort, setSort] = useState<"newest" | "oldest-sent">("newest");

  // Each quote stands where its lead says: a finished job's quote is
  // Finished, a dead lead's open quotes are closed (src/lib/quote-track.ts).
  const tracked = useMemo(
    () =>
      data.map((q) => {
        const lead = leadsReady ? linkOf(q).lead : null;
        const t = quoteTrack(q, today, lead);
        return { q, t, stale: staleQuoteKind(q, t, lead, today) };
      }),
    [data, today, leadsReady, linkOf]
  );
  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: tracked.length, approval: 0, cleanup: 0, draft: 0, waiting: 0, opened: 0, accepted: 0, finished: 0, declined: 0, expired: 0 };
    for (const { q, t, stale } of tracked) {
      c[t.bucket] += 1;
      if (stale) c.cleanup += 1;
      if (q.approvalStatus === "pending") c.approval += 1;
    }
    return c;
  }, [tracked]);
  const shown = useMemo(() => {
    const list = tracked.filter(
      ({ q, t, stale }) =>
        (!hits || hits.has(q.id)) &&
        (filter === "all"
          ? true
          : filter === "approval"
            ? q.approvalStatus === "pending"
            : filter === "cleanup"
              ? Boolean(stale)
              : t.bucket === filter)
    );
    if (sort === "oldest-sent") {
      // Longest-waiting sent quotes first; drafts after.
      list.sort((a, b) => (a.t.sentDay || "9999").localeCompare(b.t.sentDay || "9999"));
    }
    return list;
  }, [tracked, filter, sort, hits]);

  const setErr = (id: string, msg: string) =>
    setRowError((prev) => ({ ...prev, [id]: msg }));

  // Add to calendar on a quote's row records a walk or a job on its lead the
  // same way the Leads page does (stage, next step, job date), not just on
  // the calendar. Without a lead it only goes on the calendar.
  const calendarHandlersFor = (lead: Lead | null) => {
    if (!lead) return {};
    const save: LeadPatchSave = async (patch, activity) => {
      try {
        const token = await getIdToken();
        if (!token) return "error";
        // A stage change carries the stage shown, like the lead card's saves.
        const body: Record<string, unknown> = "stage" in patch ? { ...patch, expectStage: String(lead.stage || "") } : { ...patch };
        const r = await saveLead(lead.id, body, activity ?? null, token);
        return r.ok ? "ok" : "error";
      } catch {
        return "error";
      }
    };
    return {
      onWalk: (date: string, time: string) => bookWalkOnLead(lead, date, time, save, getIdToken),
      onJob: (job: { date: string; endDate: string; time: string }, ev: { id: string; htmlLink?: string }) =>
        recordJobOnLead(lead, job, ev, save),
    };
  };

  const updateStatus = async (id: string, status: string) => {
    setErr(id, "");
    try {
      const token = await getIdToken();
      if (!token) throw new Error("no token");
      const r = await updateQuoteListFields(id, { status }, token);
      if (!r.ok) setErr(id, r.error);
    } catch {
      setErr(id, "Couldn't save the status change — try again.");
    }
  };

  // The notes as they were when typing started, sent as the base: notes
  // someone else saved in between are not overwritten.
  const [notesBase, setNotesBase] = useState<Record<string, string>>({});
  const saveNotes = async (id: string) => {
    setErr(id, "");
    setNotesSaving((prev) => ({ ...prev, [id]: true }));
    try {
      const token = await getIdToken();
      if (!token) throw new Error("no token");
      const r = await updateQuoteListFields(
        id,
        { notes: notesDraft[id] ?? "", ...(id in notesBase ? { baseNotes: notesBase[id] } : {}) },
        token
      );
      // Saved: what was saved is the base for the next edit.
      if (!r.ok) setErr(id, r.error);
      else setNotesBase((prev) => ({ ...prev, [id]: notesDraft[id] ?? "" }));
    } catch {
      setErr(id, "Couldn't save the notes — try again.");
    } finally {
      setNotesSaving((prev) => ({ ...prev, [id]: false }));
    }
  };

  // Every design ever sent to Bore-ON, read back and applied in one go.
  const [pullingAll, setPullingAll] = useState(false);
  const [pullAllNote, setPullAllNote] = useState("");
  // Step 1 is a preview (nothing written): which quotes would re-price, old → new.
  const [pullPreview, setPullPreview] = useState<PullAllResult | null>(null);
  const anySent = data.some((q) => Boolean(q.boreOnDesignId));
  const pullAll = async (confirm: boolean) => {
    setPullAllNote("");
    setPullingAll(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error("no token");
      const approved = Object.fromEntries((pullPreview?.repricing ?? []).map((r) => [r.quoteId, r.newTotal]));
      const res = await fetch("/api/bore-on/pull-all", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(confirm ? { confirm: true, approved } : { dryRun: true }),
      });
      const body = (await res.json().catch(() => ({}))) as PullAllResult & { error?: string };
      if (!res.ok) {
        setPullAllNote(body.error || "Couldn't pull from Bore-ON.");
        return;
      }
      const skipped = body.skipped ?? [];
      const couldnt = skipped.length ? ` Couldn't read: ${skipped.map((s) => s.name).join(", ")}.` : "";
      if (!confirm) {
        if (body.pulled === 0) {
          setPullAllNote(`Nothing new in Bore-ON (${body.unchanged} unchanged).${couldnt}`);
          return;
        }
        setPullPreview(body);
        if (couldnt) setPullAllNote(couldnt.trim());
        return;
      }
      setPullPreview(null);
      const parts = [
        `Pulled ${body.pulled} design${body.pulled === 1 ? "" : "s"}`,
        `re-priced ${body.repricing.length}`,
        `${body.unchanged} unchanged`,
      ];
      let note = `${parts.join(", ")}.`;
      if (body.held.length) {
        note += ` Not re-priced because the price changed since the preview: ${body.held.map((h) => h.name).join(", ")}. Run the preview again for those.`;
      }
      setPullAllNote(note + couldnt);
    } catch {
      setPullAllNote("Couldn't pull from Bore-ON — try again.");
    } finally {
      setPullingAll(false);
    }
  };

  // Voids the quote's customer links and fixes the lead's quote fields too.
  const removeQuote = async (id: string) => {
    const token = await getIdToken();
    if (!token) throw new Error("Session expired — log in again");
    await deleteQuote(id, token);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <MessageSquareQuote className="h-6 w-6 text-primary" />
        <h1 className="text-2xl font-bold">Quote Requests</h1>
        {data.length > 0 && (
          <span className="text-sm bg-primary/10 text-primary px-2.5 py-0.5 rounded-full">
            {counts.draft} not sent
          </span>
        )}
        {anySent && (
          <button
            type="button"
            onClick={() => pullAll(false)}
            disabled={pullingAll}
            className="ml-auto px-3 py-1.5 border border-border rounded-md text-xs font-semibold hover:bg-muted transition-colors disabled:opacity-50"
          >
            {pullingAll && !pullPreview ? "Checking..." : "Pull all from Bore-ON"}
          </button>
        )}
      </div>
      {pullPreview && (
        <div className="bg-card border border-primary/40 rounded-lg p-4 space-y-2 text-sm -mt-3">
          <p>
            {pullPreview.pulled} design{pullPreview.pulled === 1 ? "" : "s"} changed in Bore-ON ({pullPreview.unchanged}{" "}
            unchanged).{" "}
            {pullPreview.repricing.length === 0
              ? "No quote prices would change."
              : `${pullPreview.repricing.length} quote${pullPreview.repricing.length === 1 ? "" : "s"} would re-price:`}
          </p>
          {pullPreview.repricing.length > 0 && (
            <ul className="text-xs max-h-64 overflow-y-auto space-y-0.5">
              {pullPreview.repricing.map((r) => (
                <li key={r.quoteId} className="flex justify-between gap-3">
                  <span className="truncate">{r.name}</span>
                  <span className="tabular-nums shrink-0">
                    {moneyOr(r.oldTotal)} → {moneyOr(r.newTotal)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-muted-foreground">
            Accepted quotes are never re-priced. Each re-priced quote keeps its old prices, and the quote page has a
            &quot;Put back previous Bore-ON prices&quot; button until someone edits it.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => pullAll(true)}
              disabled={pullingAll}
              className="px-3 py-1.5 bg-primary text-primary-foreground rounded-md text-xs font-semibold disabled:opacity-50"
            >
              {pullingAll
                ? "Pulling..."
                : pullPreview.repricing.length
                  ? `Pull and re-price ${pullPreview.repricing.length} quote${pullPreview.repricing.length === 1 ? "" : "s"}`
                  : "Pull the designs"}
            </button>
            <button
              type="button"
              onClick={() => setPullPreview(null)}
              disabled={pullingAll}
              className="px-3 py-1.5 border border-border rounded-md text-xs font-semibold hover:bg-muted disabled:opacity-50"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
      {pullAllNote && <p className="text-xs text-muted-foreground -mt-3">{pullAllNote}</p>}

      <div className="-mt-2 space-y-1">
        <div className="relative">
          <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            aria-label="Search quotes"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search quotes: name, phone, email, address, city, quote #, lead or contractor"
            className="w-full pl-9 pr-3 py-2 min-h-11 sm:min-h-0 bg-muted border border-border rounded-md text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        {hits && (
          <p className="text-xs text-muted-foreground">
            {hits.size} quote{hits.size === 1 ? "" : "s"} match{hits.size === 1 ? "es" : ""}
            {filter !== "all" ? " (in all groups; the group buttons narrow it)" : ""}.{" "}
            <button type="button" className="underline" onClick={() => setSearch("")}>
              Clear search
            </button>
          </p>
        )}
      </div>

      {leadsReady && !loading && (
        <CrmChecksCard leads={visibleLeads(allLeads, access.owner)} quotes={data} today={today} />
      )}
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.filter(
          (f) => (f !== "approval" || counts.approval > 0 || filter === "approval") && (f !== "cleanup" || counts.cleanup > 0 || filter === "cleanup")
        ).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={cn(
              "text-xs px-3 py-1.5 rounded-full border transition-colors",
              filter === f ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted"
            )}
          >
            {f === "all" ? "All" : f === "approval" ? "Waiting for approval" : f === "cleanup" ? "Clean up" : BUCKET_LABELS[f]} ({counts[f]})
          </button>
        ))}
        <label className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
          Sort
          <select
            id="quote-sort"
            value={sort}
            onChange={(e) => setSort(e.target.value as typeof sort)}
            className="px-2 py-1 bg-muted border border-border rounded-md text-xs"
          >
            <option value="newest">Newest request</option>
            <option value="oldest-sent">Waiting longest</option>
          </select>
        </label>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : shown.length === 0 && data.length > 0 ? (
        <div className="bg-card border border-border rounded-lg p-8 text-center text-sm text-muted-foreground">
          No quotes in this group.
        </div>
      ) : data.length === 0 ? (
        <div className="bg-card border border-border rounded-lg p-12 text-center">
          <p className="text-muted-foreground">No quote requests yet.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {shown.map(({ q: quote, t, stale }) => (
            <div
              key={quote.id}
              className={cn("bg-card border rounded-lg p-5", t.unopenedNudge ? "border-secondary/60" : "border-border")}
            >
              <div className="flex items-start justify-between gap-4 mb-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold">{quote.name}</h3>
                    <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium", BUCKET_STYLE[t.bucket])}>
                      {BUCKET_LABELS[t.bucket]}
                    </span>
                    {stale && (
                      <span
                        className="text-xs px-2 py-0.5 rounded-full font-medium bg-secondary/20 text-secondary"
                        title="The lead is still open: resend a fresh copy or close this quote"
                      >
                        Clean up: {STALE_LABELS[stale].toLowerCase()}
                      </span>
                    )}
                    {quote.approvalStatus === "pending" && (
                      <Link
                        href={`/admin/quotes/${quote.id}`}
                        className="text-xs px-2 py-0.5 rounded-full font-medium bg-secondary/20 text-secondary"
                        title={`Submitted by ${quote.submittedBy || "sales"}${quote.approvalReason ? ` (${quote.approvalReason})` : ""}`}
                      >
                        Waiting for approval
                      </Link>
                    )}
                    {quote.approvalStatus === "returned" && (
                      <span
                        className="text-xs px-2 py-0.5 rounded-full font-medium bg-destructive/10 text-destructive"
                        title={quote.approvalNote || ""}
                      >
                        Sent back
                      </span>
                    )}
                    {noLead(quote) && (
                      <span
                        className="text-xs px-2 py-0.5 rounded-full font-medium bg-secondary/20 text-secondary inline-flex items-center gap-1"
                        title="This quote isn't on any lead"
                      >
                        <TriangleAlert className="h-3 w-3" /> No lead
                      </span>
                    )}
                  </div>
                  <QuoteLeadLine quote={quote} link={leadsReady ? linkOf(quote) : null} />
                  {noLead(quote) && (
                    <div className="mt-1">
                      <AttachQuoteToLead quote={quote} leads={leadsReady ? allLeads : undefined} compact />
                    </div>
                  )}
                  <p className="text-sm text-muted-foreground">
                    {quote.phone} &middot; {quote.email}
                  </p>
                  <p className={cn("text-sm mt-1", t.unopenedNudge ? "text-secondary font-medium" : "text-muted-foreground")}>
                    {trackLine(t)}
                    {t.unopenedNudge ? " · worth a call" : ""}
                  </p>
                  <div className="mt-2">
                    <AddToCalendar
                      subject={{
                        leadId: quote.leadId,
                        name: quote.name,
                        address: quote.address,
                        phone: quote.phone,
                        service: quote.serviceType,
                      }}
                      today={today}
                      {...calendarHandlersFor(leadsReady ? linkOf(quote).lead : null)}
                    />
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Link
                    href={`/admin/quotes/${quote.id}`}
                    className={`text-xs px-2.5 py-1 rounded-md border capitalize ${
                      isQuoteExpiredOn(quote, today)
                        ? "border-destructive text-destructive hover:bg-destructive/10"
                        : "border-primary text-primary hover:bg-primary/10"
                    }`}
                  >
                    {quote.estimateStatus && quote.estimateStatus !== "draft"
                      ? `${statusOn(quote, today)}${quote.version ? ` v${quote.version}` : ""}`
                      : "Open"}
                  </Link>
                  {leadsReady && linkOf(quote).lead ? (
                    // On a lead: the lead's stage is the one status. Change it on the lead.
                    <Link
                      href={`/admin/leads?lead=${linkOf(quote).lead!.id}`}
                      title="The lead's stage. Open the lead to change it."
                      className="text-xs px-2.5 py-1 rounded-full bg-muted text-foreground hover:bg-muted/70 whitespace-nowrap"
                    >
                      Lead: {STAGE_LABELS[linkOf(quote).lead!.stage as LeadStage] ?? linkOf(quote).lead!.stage}
                    </Link>
                  ) : (
                    // A website request not on a lead yet keeps its own status.
                    <select
                      value={quote.status}
                      onChange={(e) => updateStatus(quote.id, e.target.value)}
                      aria-label="Request status"
                      className={`text-xs px-2.5 py-1 rounded-full border-0 cursor-pointer ${statusColors[quote.status] || ""}`}
                    >
                      <option value="new">New</option>
                      <option value="contacted">Contacted</option>
                      <option value="quoted">Quoted</option>
                      <option value="closed">Closed</option>
                    </select>
                  )}
                  {isOwner ? (
                    <DeleteDialog
                      itemName={`quote from ${quote.name}`}
                      onDelete={() => removeQuote(quote.id)}
                    />
                  ) : (
                    <OwnerOnlyNote>Delete: owner only</OwnerOnlyNote>
                  )}
                </div>
              </div>
              <div className="grid sm:grid-cols-3 gap-2 text-sm mb-3">
                <div>
                  <span className="text-muted-foreground">Service: </span>
                  <span>{quote.serviceType ? serviceName(quote.serviceType) : "Not specified"}</span>
                </div>
                <div>
                  <span className="text-muted-foreground">Address: </span>
                  <span>{quote.address || "Not provided"}</span>
                </div>
                <div>
                  <span className="text-muted-foreground">Urgency: </span>
                  <span className="capitalize">{quote.urgency || "flexible"}</span>
                </div>
              </div>
              {quote.mapAnnotation &&
                (quote.mapAnnotation.runFeet ||
                  quote.mapAnnotation.service ||
                  quote.mapAnnotation.pipeSize) && (
                  <div className="flex flex-wrap items-center gap-1.5 mb-3">
                    {typeof quote.mapAnnotation.runFeet === "number" &&
                      Number.isFinite(quote.mapAnnotation.runFeet) &&
                      quote.mapAnnotation.runFeet > 0 && (
                        <span className="text-xs px-2 py-0.5 rounded-full bg-primary/10 text-primary">
                          ~{Math.round(quote.mapAnnotation.runFeet)} ft
                        </span>
                      )}
                    {quote.mapAnnotation.service && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                        {String(quote.mapAnnotation.service).replace(/-/g, " ").slice(0, 60)}
                      </span>
                    )}
                    {quote.mapAnnotation.pipeSize && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                        pipe: {String(quote.mapAnnotation.pipeSize).replace(/-/g, " ").slice(0, 60)}
                      </span>
                    )}
                    {quote.soilType && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                        ground: {String(quote.soilType).replace(/-/g, " ").slice(0, 60)}
                      </span>
                    )}
                  </div>
                )}
              {quote.description && (
                <p className="text-sm text-muted-foreground bg-muted rounded p-3">
                  {quote.description}
                </p>
              )}
              {quote.howHeard && (
                <p className="text-sm mt-3">
                  <span className="text-muted-foreground">How they heard about us: </span>
                  <span>{quote.howHeard}</span>
                </p>
              )}
              {typeof quote.quotedPrice === "number" && (
                <div className="text-sm mt-3">
                  {(() => {
                    // What the customer was sent, then any saved changes they haven't seen.
                    const sent = sentTotalOf(quote);
                    const unsent = unsentChanges(quote);
                    return sent !== null ? (
                      <>
                        <span className="text-muted-foreground">Sent: </span>
                        <span className="font-semibold text-primary">{money(sent)}</span>
                        {unsent.changed && (
                          <span className="ml-2 text-xs text-secondary">
                            Unsent changes{unsent.total !== null ? `: ${money(unsent.total)}` : ""}
                          </span>
                        )}
                      </>
                    ) : (
                      <>
                        <span className="text-muted-foreground">Quoted price: </span>
                        <span className="font-semibold text-primary">{money(quote.quotedPrice!)}</span>
                      </>
                    );
                  })()}
                  {Array.isArray(quote.quoteLines) && quote.quoteLines.length > 0 && (
                    <ul className="text-xs text-muted-foreground mt-1 space-y-0.5">
                      {quote.quoteLines.map((l, i) => (
                        <li key={i}>
                          {l.kind === "material" ? "Material" : "Work"}
                          {l.description ? `: ${l.description}` : ""} — {l.qty} ×{" "}
                          {money(Number(l.unitPrice) || 0)}
                          {l.kind === "material" ? " (+6% tax)" : ""}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
              {workbenchId === quote.id ? (
                <div className="mt-3">
                  <QuoteWorkbench quote={quote} onClose={() => setWorkbenchId(null)} />
                </div>
              ) : (
                <>
                  {quote.mapAnnotation && (
                    <div className="mt-3">
                      <QuoteMapViewer annotation={quote.mapAnnotation} />
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => setWorkbenchId(quote.id)}
                    className="mt-3 px-3 py-2 text-xs font-medium border border-border rounded-md hover:border-primary hover:text-primary transition-colors"
                  >
                    {quote.mapAnnotation ? "Edit map & work up price" : "Draw map & work up price"}
                  </button>
                </>
              )}
              {rowError[quote.id] && (
                <p role="alert" className="text-sm text-destructive mt-3">
                  {rowError[quote.id]}
                </p>
              )}
              <div className="mt-3">
                <label htmlFor={`notes-${quote.id}`} className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  Notes
                </label>
                <div className="flex gap-2 mt-1">
                  <textarea
                    id={`notes-${quote.id}`}
                    rows={2}
                    value={notesDraft[quote.id] ?? quote.notes ?? ""}
                    onChange={(e) => {
                      const v = e.target.value;
                      setNotesBase((prev) => (quote.id in prev ? prev : { ...prev, [quote.id]: quote.notes ?? "" }));
                      setNotesDraft((prev) => ({ ...prev, [quote.id]: v }));
                    }}
                    placeholder="Internal notes — quoted price, follow-up date, etc."
                    className="flex-1 px-3 py-2 bg-muted border border-border rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary resize-none"
                  />
                  <button
                    onClick={() => saveNotes(quote.id)}
                    disabled={notesSaving[quote.id]}
                    className="self-end px-3 py-2 text-xs border border-border rounded-md hover:bg-muted transition-colors disabled:opacity-50"
                  >
                    {notesSaving[quote.id] ? "Saving..." : "Save Notes"}
                  </button>
                </div>
              </div>
              <p className="text-xs text-muted-foreground mt-3">
                {quote.createdAt ? new Date(quote.createdAt).toLocaleString() : ""}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** "Lead: Jane Smith · Job for Popp Excavating" under the quote's name. */
function QuoteLeadLine({
  quote,
  link,
}: {
  quote: QuoteRequest;
  link: { lead: Lead | null; parent: Lead | null } | null;
}) {
  const leadId = link?.lead?.id || quote.leadId;
  if (!leadId) return null;
  const name = link?.lead?.name || "";
  return (
    <p className="text-sm">
      <span className="text-muted-foreground">Lead: </span>
      <Link href={`/admin/leads?lead=${leadId}`} className="text-primary hover:underline">
        {name || "Open lead"}
      </Link>
      {link?.parent && (
        <>
          <span className="text-muted-foreground"> · Job for </span>
          <Link href={`/admin/leads?lead=${link.parent.id}`} className="text-primary hover:underline">
            {link.parent.name || "contractor"}
          </Link>
        </>
      )}
    </p>
  );
}
