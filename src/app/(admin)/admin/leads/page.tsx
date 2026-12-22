"use client";

import { DuplicateBanner } from "@/components/admin/lead-duplicates";
import { findDuplicates, type DuplicateMatch } from "@/lib/lead-merge";
import { AddToCalendar } from "@/components/admin/add-to-calendar";
import { bookWalkOnLead, recordJobOnLead } from "@/components/admin/lead-calendar-actions";
import { TextPicker } from "@/components/admin/text-picker";
import { CallPanel, type CallOutcome } from "@/components/admin/call-panel";
import { useMyProfile } from "@/hooks/use-my-profile";
import Link from "next/link";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ensureQuoteForLead } from "@/actions/quotes";
import { emailLead } from "@/actions/lead-email";
import { createLead, saveLead, setLeadParent } from "@/actions/leads";
import { useToday } from "@/hooks/use-today";
import { useIsOwner } from "@/hooks/use-is-owner";
import { visibleLeads } from "@/lib/roles";
import { LEAD_EMAIL_TEMPLATES, fillTemplate } from "@/lib/lead-email-templates";
import { LeadQuotes } from "@/components/admin/lead-quotes";
import { LeadDrawing } from "@/components/admin/lead-drawing";
import { ContractorsView } from "@/components/admin/contractors-view";
import {
  JobDone,
  ScheduleJob,
  PartnerJobs,
  PartnerLine,
  ReferralPanel,
  ContractorJobs,
  AccountToggle,
  PrivateToggle,
  AccountLine,
  ParentChip,
  ContractorLink,
  SuggestedStep,
  templateExtras,
  type SaveFn,
  type SaveResult,
} from "@/components/admin/lead-sales";
import { nextCadenceStep, reviewAskedOn, REVIEW_REQUEST_TAG } from "@/lib/cadence";
import { nextStepForLog } from "@/lib/next-step-rule";
import { ownerChoices, ownsLead } from "@/lib/lead-owner";
import { DEFAULT_LEAD_SORT, LEAD_SORTS, LEAD_SORT_LABELS, isLeadSort, sortLeads, type LeadSort } from "@/lib/lead-sort";
import { useFirestoreDocument } from "@/hooks/use-firestore-document";
import { orderBy } from "firebase/firestore";
import {
  Users,
  Plus,
  Loader2,
  Phone,
  PhoneOff,
  MessageSquare,
  Mail,
  Footprints,
  FileText,
  MapPin,
  ChevronDown,
  ChevronUp,
  Search,
  Navigation,
  CloudOff,
  Pencil,
  ArrowLeft,
  X,
} from "lucide-react";
import { useFirestoreCollection } from "@/hooks/use-firestore-collection";
import { useAuth } from "@/context/auth-provider";
import { setCurrentLead } from "@/lib/current-lead";
import { statusOn } from "@/lib/proposal";
import { confirmQuestion, runLabel, type ImportPreview, type ImportRunSummary } from "@/lib/lead-import";
import {
  baseValuesFor,
  clearExpired,
  describeOutboxItem,
  enqueueSave,
  flushOutbox,
  isNetworkError,
  patchToSend,
  readExpired,
  readOutbox,
  type OutboxItem,
} from "@/lib/lead-outbox";
import {
  LEAD_STAGES,
  STAGE_LABELS,
  OPEN_STAGES,
  countByStage,
  LEAD_SOURCES,
  SOURCE_LABELS,
  activityTypeLabel,
  shortBy,
  isStale,
  isDue,
  dueReasonOf,
  callPromptAfterSheet,
  isScheduleJobStep,
  walkBookingPatch,
  isDoneJob,
  isFinished,
  isToSchedule,
  isUnpaid,
  quickNextDates,
  todaySummary,
  directionsUrl,
  addBusinessDays,
  followUpOf,
  addDays,
  businessDaysBetween,
  isPastDue,
  DISQUALIFY_REASONS,
  DISQUALIFY_LABELS,
  LOST_REASONS,
  INBOUND_TYPES,
  isInbound,
  DUE_STAGES,
  type Lead,
  type LeadActivity,
  type LeadStage,
} from "@/lib/leads";

// Inputs are 16px on a phone so iOS doesn't zoom in on every tap.
const inputCls =
  "w-full px-3 py-2 min-h-11 sm:min-h-0 bg-muted border border-border rounded-md text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-primary";

// Glove-size on a phone (44px), normal size from the small breakpoint up.
const tap = "min-h-11 sm:min-h-0";

const STAGE_STYLES: Record<string, string> = {
  new: "bg-primary/15 text-primary",
  attempted: "bg-primary/10 text-primary ring-1 ring-inset ring-primary/40",
  contacted: "bg-secondary/15 text-secondary",
  walk_scheduled: "bg-secondary/15 text-secondary",
  walk_done: "bg-accent/15 text-accent",
  quoted: "bg-accent/15 text-accent",
  won: "bg-accent/25 text-accent",
  nurture: "bg-muted text-muted-foreground",
  lost: "bg-muted text-muted-foreground line-through",
  not_a_lead: "bg-muted text-muted-foreground/60 line-through",
};

const SORT_STORAGE_KEY = "leads.sort";

type Filter = "due" | "mine" | "schedule" | "unpaid" | "finished" | "stale" | "open" | "accounts" | "dupes" | LeadStage | "all";
const FILTER_KEYS: readonly string[] = ["due", "mine", "schedule", "stale", "open", "accounts", "dupes", "all", ...LEAD_STAGES];

/** "Mine": open and long-term leads whose owner is the signed-in person. */
function isMine(l: Lead, me: { name?: string; email?: string }): boolean {
  return DUE_STAGES.includes(l.stage as LeadStage) && !isDoneJob(l) && ownsLead(l.owner, me);
}

function daysAgo(d: string | undefined, today: string): string {
  if (!d) return "never";
  if (d >= today) return "today";
  // Business days, so a Friday call reads "1 business day ago" on Monday.
  const n = businessDaysBetween(d, today);
  if (d === addDays(today, -1)) return "yesterday";
  return `${n} business day${n === 1 ? "" : "s"} ago`;
}

function dueLabel(d: string | undefined, today: string): { text: string; cls: string } {
  if (!d) return { text: "", cls: "" };
  if (isPastDue(d, today)) return { text: `overdue (${d})`, cls: "text-destructive font-semibold" };
  if (d === today) return { text: "today", cls: "text-secondary font-semibold" };
  return { text: d, cls: "text-muted-foreground" };
}

function fmtWhen(iso: string): string {
  const dt = new Date(iso);
  return isNaN(dt.getTime()) ? iso : dt.toLocaleString([], { dateStyle: "short", timeStyle: "short" });
}

function fmtTime(hhmm?: string): string {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return "";
  const [h, m] = hhmm.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

const now = () => new Date().toISOString();

export default function AdminLeadsPage() {
  return (
    <Suspense fallback={<Loader2 className="h-6 w-6 animate-spin text-muted-foreground m-12" />}>
      <LeadsInner />
    </Suspense>
  );
}

function LeadsInner() {
  const live = useFirestoreCollection<Lead>("leads", {
    constraints: [orderBy("createdAt", "desc")],
  });
  const { getIdToken, user } = useAuth();
  const { missing: myInfoMissing, profile } = useMyProfile();
  // Who "Mine" means: the signed-in person's name and email.
  const meForOwner = useMemo(
    () => ({ name: profile?.name || "", email: profile?.email || user?.email || "" }),
    [profile?.name, profile?.email, user?.email]
  );
  // Team members, for the Owner picker (names only; read fails quietly).
  const team = useFirestoreCollection<{ name?: string; email?: string }>("adminUsers");
  // The signed-in person is always a choice, even if their profile has no name.
  const teamNames = useMemo(() => ownerChoices([...(team.data || []), meForOwner]), [team.data, meForOwner]);
  // Public settings doc: the Google review link for the review-ask starters.
  const settings = useFirestoreDocument<{ googleReviewUrl?: string }>("siteSettings/general");
  const reviewUrl = (settings.data?.googleReviewUrl || "").trim();

  // Fallback: if the client read is denied (rules not published yet), pull
  // through the Admin SDK route. It refreshes every minute, when the tab
  // comes back into view, and after every save; the live read is retried on
  // the same beat and takes over again as soon as it works.
  const [fallback, setFallback] = useState<Lead[] | null>(null);
  const [fallbackCapped, setFallbackCapped] = useState(false);
  const [fallbackError, setFallbackError] = useState<Error | null>(null);
  const [tick, setTick] = useState(0);
  const retryLive = live.refresh;
  useEffect(() => {
    if (!live.error) return;
    const again = () => {
      setTick((t) => t + 1);
      retryLive();
    };
    const id = window.setInterval(again, 60_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") again();
    };
    window.addEventListener("focus", again);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", again);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [live.error, retryLive]);
  useEffect(() => {
    if (!live.error) return;
    let cancelled = false;
    (async () => {
      try {
        const token = await getIdToken();
        if (!token) return;
        const res = await fetch("/api/admin/leads", { headers: { Authorization: `Bearer ${token}` } });
        if (!res.ok) throw new Error(`Failed to load leads (${res.status})`);
        const json = (await res.json()) as { leads: Lead[]; capped?: boolean };
        if (!cancelled) {
          setFallback(json.leads);
          setFallbackCapped(Boolean(json.capped));
          setFallbackError(null);
        }
      } catch (e) {
        // Keep showing the last good snapshot if there is one.
        if (!cancelled) setFallbackError(e instanceof Error ? e : new Error("Failed to load leads"));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [live.error, getIdToken, tick]);

  // "Just mine" leads: owners only (src/lib/roles.ts).
  const isOwner = useIsOwner();
  const allRaw = live.error ? (fallback ?? []) : live.data;
  const rawLeads = useMemo(() => visibleLeads(allRaw, isOwner), [allRaw, isOwner]);
  // A lead that has jobs under it is a contractor account, checked or not
  // (older accounts were made before the checkbox existed).
  const data = useMemo(() => {
    const parents = new Set(rawLeads.map((l) => l.parentLeadId).filter(Boolean) as string[]);
    if (!parents.size) return rawLeads;
    return rawLeads.map((l) => (parents.has(l.id) && !l.isAccount ? { ...l, isAccount: true } : l));
  }, [rawLeads]);
  const loading = live.error ? fallback === null && !fallbackError : live.loading;
  const error = live.error && fallback === null ? fallbackError : null;
  const refetch = useCallback(() => setTick((t) => t + 1), []);
  const params = useSearchParams();
  const [filter, setFilter] = useState<Filter>("due");
  const [source, setSource] = useState("");
  const [q, setQ] = useState("");
  // Sort order, remembered on this device.
  const [sort, setSortState] = useState<LeadSort>(DEFAULT_LEAD_SORT);
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(SORT_STORAGE_KEY);
      if (isLeadSort(saved)) setSortState(saved);
    } catch {
      // Private window or blocked storage: keep the default.
    }
  }, []);
  const setSort = useCallback((v: LeadSort) => {
    setSortState(v);
    try {
      window.localStorage.setItem(SORT_STORAGE_KEY, v);
    } catch {
      // Not remembered; still sorted for now.
    }
  }, []);
  const [openId, setOpenId] = useState<string | null>(params.get("lead"));
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [rowError, setRowError] = useState<Record<string, string>>({});

  useEffect(() => {
    const id = params.get("lead");
    if (id) {
      setOpenId(id);
      setFilter("all");
    }
    const f = params.get("filter");
    if (f && FILTER_KEYS.includes(f)) setFilter(f as Filter);
  }, [params]);

  // Tell the voice assistant which lead is open ("this one").
  useEffect(() => {
    const l = openId ? data.find((x) => x.id === openId) : null;
    setCurrentLead(l ? { id: l.id, name: l.name || "" } : null);
  }, [openId, data]);
  useEffect(() => () => setCurrentLead(null), []);

  // ---- Offline outbox -------------------------------------------------
  const [pending, setPending] = useState<OutboxItem[]>([]);
  // Saves that sat unsent for more than a day: never sent, listed so Bill can re-enter them.
  const [expired, setExpired] = useState<OutboxItem[]>([]);
  const flushing = useRef(false);
  const refreshPending = useCallback(() => {
    setPending(readOutbox());
    setExpired(readExpired());
  }, []);

  const flush = useCallback(async () => {
    if (flushing.current || readOutbox().length === 0) return;
    flushing.current = true;
    try {
      const r = await flushOutbox(async (item) => {
        const token = await getIdToken();
        if (!token) throw new Error("network: no token");
        // `base` (what the card showed when the save was made) rides along so
        // the server can refuse a field someone changed meanwhile.
        const res = await saveLead(item.leadId, patchToSend(item), item.activity, token);
        if (res.ok && "appointmentAt" in item.patch) {
          // The walk date changed while offline: update the calendar now,
          // and say so on the card if that didn't work.
          let calError = "";
          try {
            const cal = await fetch("/api/admin/leads/calendar", {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
              body: JSON.stringify({ leadId: item.leadId }),
            });
            const json = (await cal.json().catch(() => ({}))) as { ok?: boolean; error?: string };
            if (!cal.ok || json.ok === false) calError = json.error || `calendar sync failed (${cal.status})`;
          } catch {
            calError = "calendar sync failed (no connection)";
          }
          if (calError) {
            setRowError((p) => ({
              ...p,
              [item.leadId]: `Walk date saved, but the calendar wasn't updated: ${calError}. Open the lead and save the walk again.`,
            }));
          }
        }
        return res;
      });
      if (r.dropped.length) {
        setRowError((p) => {
          const next = { ...p };
          for (const d of r.dropped) next[d.item.leadId] = `A save made offline didn't go through: ${d.error}`;
          return next;
        });
      }
      if (r.sent && live.error) refetch();
    } finally {
      flushing.current = false;
      refreshPending();
    }
  }, [getIdToken, live.error, refetch, refreshPending]);

  useEffect(() => {
    refreshPending();
    flush();
    const onOnline = () => flush();
    const onVisible = () => {
      if (document.visibilityState === "visible") flush();
    };
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [flush, refreshPending]);

  // ---- "Log that call?" after tapping Call and coming back ------------
  const callTap = useRef<{ leadId: string; at: number; away: boolean } | null>(null);
  const [callPrompt, setCallPrompt] = useState<string | null>(null);
  useEffect(() => {
    const onVis = () => {
      const t = callTap.current;
      if (!t) return;
      if (document.visibilityState === "hidden") {
        t.away = true;
      } else if (t.away) {
        callTap.current = null;
        if (Date.now() - t.at < 3 * 60 * 60 * 1000) setCallPrompt(t.leadId);
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);
  const onCallTap = useCallback((leadId: string) => {
    callTap.current = { leadId, at: Date.now(), away: false };
  }, []);
  // The Call window closed: logged there, nothing more to ask; closed
  // without logging, ask "Log that call?" on the card.
  const onCallSheetClosed = useCallback((leadId: string, logged: boolean) => {
    if (callTap.current?.leadId === leadId) callTap.current = null;
    setCallPrompt((cur) => callPromptAfterSheet(cur, leadId, logged));
  }, []);

  const today = useToday();

  // Same phone or email as another lead: offered for merging.
  const dupes = useMemo(() => findDuplicates(data), [data]);

  // One number per chip, within the chosen source, so the pills add up to
  // what the list shows (the search box narrows the list, not the pills).
  const counts = useMemo(() => {
    const pool = source ? data.filter((l) => l.source === source) : data;
    // Contractor accounts live on the Contractors tab; their jobs count as leads.
    const people = pool.filter((l) => !l.isAccount);
    const due = people.filter((l) => isDue(l, today)).length;
    const mine = people.filter((l) => isMine(l, meForOwner)).length;
    const schedule = people.filter((l) => isToSchedule(l)).length;
    const unpaid = people.filter((l) => isUnpaid(l)).length;
    const finished = people.filter((l) => isFinished(l)).length;
    const open = people.filter((l) => OPEN_STAGES.includes(l.stage as LeadStage)).length;
    const stale = people.filter((l) => isStale(l, today)).length;
    const all = people.filter((l) => l.stage !== "not_a_lead").length;
    const accounts = pool.filter((l) => l.isAccount).length;
    const dupeCount = pool.filter((l) => dupes.has(l.id)).length;
    return { due, mine, schedule, unpaid, finished, open, stale, all, accounts, dupes: dupeCount, byStage: countByStage(people) };
  }, [data, source, today, dupes, meForOwner]);

  const summary = useMemo(() => todaySummary(data, today), [data, today]);

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    // Typed digits match a phone however it's written: "2316756258" finds "(231) 675-6258".
    const digits = needle.replace(/\D/g, "");
    const matched = data
      .filter((l) => {
        // A search looks through every status, closed ones included (and
        // contractor accounts, so they can be found by name).
        if (needle) return true;
        if (filter === "accounts") return Boolean(l.isAccount);
        if (filter === "dupes") return dupes.has(l.id);
        // Contractor accounts have their own tab; their jobs show as leads.
        if (l.isAccount) return false;
        if (filter === "due") return isDue(l, today);
        if (filter === "mine") return isMine(l, meForOwner);
        if (filter === "schedule") return isToSchedule(l);
        if (filter === "unpaid") return isUnpaid(l);
        if (filter === "finished") return isFinished(l);
        if (filter === "stale") return isStale(l, today);
        if (filter === "open") return OPEN_STAGES.includes(l.stage as LeadStage);
        if (filter === "all") return l.stage !== "not_a_lead";
        return l.stage === filter;
      })
      .filter((l) => !source || l.source === source)
      .filter(
        (l) =>
          !needle ||
          [l.name, l.phone, l.email, l.address, l.serviceType, l.contactName, l.sourceNotes, l.siteDetails, l.notes]
            .join(" ")
            .toLowerCase()
            .includes(needle) ||
          (digits.length >= 4 && (l.phone || "").replace(/\D/g, "").includes(digits))
      );
    // Jobs stay tucked under their contractor (nestJobs keeps this order
    // within each account).
    return sortLeads(matched, sort, today);
  }, [data, filter, source, q, today, sort, dupes]);

  const save: SaveFn = async (lead, patchIn, activity) => {
    setRowError((p) => ({ ...p, [lead.id]: "" }));
    // A stage change carries the stage this card showed, so a save that
    // arrives late (offline outbox) can't undo a newer change such as a
    // customer's acceptance; the server refuses it instead.
    const patch: Record<string, unknown> =
      "stage" in patchIn || (patchIn as Record<string, unknown>).reopen
        ? { ...patchIn, expectStage: String(lead.stage || "") }
        : { ...patchIn };
    try {
      const token = await getIdToken();
      if (!token) throw new Error("Session expired, sign in again");
      const r = await saveLead(lead.id, patch, activity ?? null, token);
      if (!r.ok) {
        setRowError((p) => ({ ...p, [lead.id]: r.gone ? "This lead was deleted." : r.error }));
        return "error";
      }
      if (live.error) refetch();
      return "ok";
    } catch (e) {
      if (isNetworkError(e)) {
        const stored = enqueueSave({
          leadId: lead.id,
          leadName: lead.name,
          patch,
          base: baseValuesFor(lead, patch),
          activity: activity ?? null,
        });
        if (stored) {
          refreshPending();
          return "queued";
        }
      }
      setRowError((p) => ({
        ...p,
        [lead.id]: e instanceof Error && !isNetworkError(e) ? e.message : "Couldn't save. No signal? Your text is still here, try again.",
      }));
      return "error";
    }
  };

  // An open card is shown on its own (the rest of the list is hidden so a
  // stray tap can't land on another lead). Closing it puts the list back
  // where it was.
  const listScroll = useRef(0);
  const scroller = () => document.querySelector("main");
  const openCard = (id: string) => {
    if (!openId) listScroll.current = scroller()?.scrollTop ?? 0;
    setOpenId(id);
    setTimeout(() => scroller()?.scrollTo({ top: 0 }), 0);
  };
  const closeCard = () => {
    setOpenId(null);
    setTimeout(() => scroller()?.scrollTo({ top: listScroll.current }), 0);
  };
  const focused = openId ? data.find((l) => l.id === openId) ?? null : null;

  const openLead = (id: string) => {
    setFilter("all");
    setSource("");
    setQ("");
    openCard(id);
  };

  const chips: Array<{ key: Filter; label: string; n: number }> = [
    { key: "due", label: "Due", n: counts.due },
    { key: "mine", label: "Mine", n: counts.mine },
    { key: "schedule", label: "To schedule", n: counts.schedule },
    { key: "unpaid", label: "Done, not paid", n: counts.unpaid },
    { key: "stale", label: "Stale", n: counts.stale },
    { key: "open", label: "Open", n: counts.open },
    { key: "accounts", label: "Contractors", n: counts.accounts },
    ...(counts.dupes ? [{ key: "dupes" as Filter, label: "Possible duplicates", n: counts.dupes }] : []),
    ...LEAD_STAGES.map((s) => ({ key: s as Filter, label: STAGE_LABELS[s], n: counts.byStage[s] })),
    { key: "finished", label: "Finished (paid)", n: counts.finished },
    { key: "all", label: "All", n: counts.all },
  ];

  return (
    <div className="space-y-4 sm:space-y-5">
      {myInfoMissing && (
        <Link href="/admin/me" className="block rounded-md border border-secondary/50 bg-secondary/10 px-3 py-2 text-sm">
          Add your name and phone under <span className="font-semibold underline">My info</span> so your texts, emails and voicemail
          scripts say who you are.
        </Link>
      )}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Users className="h-6 w-6 text-primary" />
          <h1 className="text-2xl font-bold">Leads</h1>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setImporting((v) => !v)}
            className="hidden sm:inline-flex px-3 py-2 text-sm border border-border rounded-md hover:bg-muted"
          >
            Import
          </button>
          <button
            onClick={() => setAdding((v) => !v)}
            className={`px-4 py-2 ${tap} text-sm bg-primary text-primary-foreground rounded-md hover:bg-primary/90 flex items-center gap-2`}
          >
            <Plus className="h-4 w-4" />
            Add lead
          </button>
        </div>
      </div>

      {pending.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 border border-secondary/50 bg-secondary/10 rounded-lg px-3 py-2 text-sm">
          <CloudOff className="h-4 w-4 text-secondary shrink-0" />
          <span className="flex-1 min-w-[12rem]">
            {pending.length} {pending.length === 1 ? "save hasn't" : "saves haven't"} gone out yet. They send when you have signal.
          </span>
          <button onClick={() => flush()} className={`px-3 py-1.5 ${tap} border border-border rounded-md hover:bg-muted`}>
            Send now
          </button>
        </div>
      )}

      {expired.length > 0 && (
        <div role="alert" className="border border-destructive/50 bg-destructive/10 rounded-lg px-3 py-2 text-sm space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <CloudOff className="h-4 w-4 text-destructive shrink-0" />
            <span className="flex-1 min-w-[12rem]">
              {expired.length} unsent {expired.length === 1 ? "change was" : "changes were"} older than a day and{" "}
              {expired.length === 1 ? "wasn't" : "weren't"} sent. Re-enter anything that still matters:
            </span>
            <button
              onClick={() => {
                clearExpired();
                refreshPending();
              }}
              className={`px-3 py-1.5 ${tap} border border-border rounded-md hover:bg-muted`}
            >
              Dismiss
            </button>
          </div>
          <ul className="list-disc pl-6 text-xs space-y-0.5 max-h-48 overflow-y-auto">
            {expired.map((i) => (
              <li key={i.id}>
                <button type="button" className="text-left hover:underline" onClick={() => openLead(i.leadId)}>
                  {describeOutboxItem(i)}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {focused ? (
        <div className="space-y-3">
          <button
            type="button"
            onClick={closeCard}
            className={`w-full flex items-center justify-center gap-2 px-4 py-3 ${tap} text-sm font-medium border border-border bg-card rounded-lg hover:bg-muted`}
          >
            <ArrowLeft className="h-4 w-4" />
            Back to the list
          </button>
          <LeadCard
            key={focused.id}
            lead={withAccountContact(focused, data)}
            open
            onToggle={closeCard}
            onOpen={() => openCard(focused.id)}
              onSave={save}
              error={rowError[focused.id]}
              unsent={pending.filter((p) => p.leadId === focused.id).length}
              onCallTap={onCallTap}
              askLogCall={callPrompt === focused.id}
              onCallPromptDone={() => setCallPrompt(null)}
              onCallSheetClosed={onCallSheetClosed}
              allLeads={data}
              reviewUrl={reviewUrl}
              onOpenLead={openLead}
              today={today}
              dupes={dupes.get(focused.id) || []}
              owners={teamNames}
            />
        </div>
      ) : (
        <>
      {importing && <ImportPanel onDone={() => { if (live.error) refetch(); }} />}

      {adding && (
        <AddLeadForm
          onDone={() => {
            setAdding(false);
            if (live.error) refetch();
          }}
          onOpenLead={(id) => {
            setAdding(false);
            openLead(id);
          }}
          accounts={data.filter((l) => l.isAccount)}
        />
      )}

      {live.error && fallback !== null && (
        <p className="text-xs text-muted-foreground">
          Live updates are off (the browser can&apos;t read leads directly). Showing a copy from the server that
          refreshes every minute.
          {fallbackError ? ` Last refresh failed: ${fallbackError.message}.` : ""}
        </p>
      )}
      {live.error && fallbackCapped && (
        <p role="alert" className="text-sm text-destructive">
          Only the newest {data.length.toLocaleString()} leads are shown. Older ones are missing from this list and its counts.
        </p>
      )}

      {!loading && !error && (
        <TodayBlock summary={summary} due={counts.due} onDue={() => setFilter("due")} onOpen={openLead} />
      )}

      {/* Phones: one dropdown. Wider screens: the chips. */}
      <select
        aria-label="Show"
        value={filter}
        onChange={(e) => setFilter(e.target.value as Filter)}
        disabled={Boolean(q.trim())}
        className={`${inputCls} sm:hidden font-medium disabled:opacity-60`}
      >
        {chips.map((c) => (
          <option key={c.key} value={c.key}>
            {c.label} ({c.n})
          </option>
        ))}
      </select>
      <div className="hidden sm:block">
        <FilterChips chips={chips} active={filter} onPick={setFilter} />
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search all leads: name, phone, address, notes"
            className={`${inputCls} pl-9`}
          />
        </div>
        {q.trim() && (
          <p className="w-full text-xs text-muted-foreground">
            Searching every status, closed ones included.{" "}
            <button type="button" className="underline" onClick={() => setQ("")}>
              Clear search
            </button>
          </p>
        )}
        <select
          aria-label="Sort"
          value={sort}
          onChange={(e) => {
            if (isLeadSort(e.target.value)) setSort(e.target.value);
          }}
          className={`${inputCls} w-auto`}
        >
          {LEAD_SORTS.map((s) => (
            <option key={s} value={s}>
              {LEAD_SORT_LABELS[s]}
            </option>
          ))}
        </select>
        <select value={source} onChange={(e) => setSource(e.target.value)} className={`${inputCls} w-auto`}>
          <option value="">All sources</option>
          {LEAD_SOURCES.map((s) => (
            <option key={s} value={s}>
              {SOURCE_LABELS[s]}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : error ? (
        <div role="alert" className="border border-destructive/50 bg-destructive/10 text-destructive rounded-lg p-4 text-sm">
          Couldn&apos;t load leads: {error.message}
        </div>
      ) : filter === "accounts" && !q.trim() ? (
        <ContractorsView
          leads={source ? data.filter((l) => !l.isAccount || l.source === source) : data}
          today={today}
          onOpenLead={openCard}
        />
      ) : visible.length === 0 ? (
        <div className="bg-card border border-border rounded-lg p-10 text-center text-muted-foreground">
          {filter === "due"
            ? "Nothing due. Nice."
            : filter === "mine"
              ? "No open leads with you as the owner."
            : filter === "stale"
              ? "Nobody is overdue for a touch."
              : filter === "schedule"
                ? "No won jobs waiting to be scheduled."
                : filter === "unpaid"
                  ? "Every finished job is paid."
                : "No leads here."}
        </div>
      ) : (
        <div className="space-y-2">
          {nestJobs(visible).map(({ lead, depth }) => (
            <div key={lead.id} className={depth ? "ml-5 sm:ml-8 pl-3 border-l-2 border-primary/40" : undefined}>
            <LeadCard
              lead={withAccountContact(lead, data)}
              open={false}
              onToggle={() => openCard(lead.id)}
              onOpen={() => openCard(lead.id)}
              onSave={save}
              error={rowError[lead.id]}
              unsent={pending.filter((p) => p.leadId === lead.id).length}
              onCallTap={onCallTap}
              askLogCall={callPrompt === lead.id}
              onCallPromptDone={() => setCallPrompt(null)}
              onCallSheetClosed={onCallSheetClosed}
              allLeads={data}
              reviewUrl={reviewUrl}
              onOpenLead={openLead}
              today={today}
              dupes={dupes.get(lead.id) || []}
              owners={teamNames}
            />
            </div>
          ))}
        </div>
      )}
        </>
      )}
    </div>
  );
}

/**
 * List order with jobs tucked under their contractor: a job whose account is
 * also in the list is shown right after it, indented. Jobs whose account is
 * filtered out show on their own (with "Job for ..." in the header).
 */
function nestJobs(list: Lead[]): Array<{ lead: Lead; depth: number }> {
  const ids = new Set(list.map((l) => l.id));
  const kids = new Map<string, Lead[]>();
  for (const l of list) {
    if (l.parentLeadId && ids.has(l.parentLeadId)) {
      const k = kids.get(l.parentLeadId) || [];
      k.push(l);
      kids.set(l.parentLeadId, k);
    }
  }
  const out: Array<{ lead: Lead; depth: number }> = [];
  for (const l of list) {
    if (l.parentLeadId && ids.has(l.parentLeadId)) continue;
    out.push({ lead: l, depth: 0 });
    for (const k of kids.get(l.id) || []) out.push({ lead: k, depth: 1 });
  }
  return out;
}

/** A job with no phone or email of its own uses its contractor's (display only). */
function withAccountContact(lead: Lead, all: Lead[]): Lead {
  if (!lead.parentLeadId || (lead.phone && lead.email)) return lead;
  const parent = all.find((l) => l.id === lead.parentLeadId);
  if (!parent) return lead;
  return {
    ...lead,
    phone: lead.phone || parent.phone || "",
    email: lead.email || parent.email || "",
    contactName: lead.contactName || parent.contactName || "",
  };
}

/** The morning view above the filters. */
function TodayBlock({
  summary,
  due,
  onDue,
  onOpen,
}: {
  summary: ReturnType<typeof todaySummary>;
  /** Due count within the chosen source, same as the Due chip. */
  due: number;
  onDue: () => void;
  onOpen: (id: string) => void;
}) {
  const { walks, newLeads, quotes } = summary;
  const link = "text-primary hover:underline text-left";
  return (
    <section aria-label="Today" className="bg-card border border-border rounded-lg p-3 sm:p-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-semibold mr-auto">Today</h2>
        <button onClick={onDue} className={`px-3 py-1.5 ${tap} rounded-md text-sm border border-border hover:bg-muted`}>
          {due} due
        </button>
      </div>

      {walks.length > 0 ? (
        <ul className="space-y-2">
          {walks.map((l) => (
            <li key={l.id} className="flex items-center gap-2">
              <button onClick={() => onOpen(l.id)} className="flex-1 min-w-0 text-left">
                <span className="text-sm font-medium">
                  <Footprints className="inline h-4 w-4 mr-1 text-accent" />
                  Walk{l.appointmentTime ? ` at ${fmtTime(l.appointmentTime)}` : ""}: {l.name || "(no name)"}
                </span>
                {l.address && <span className="block text-sm text-muted-foreground truncate">{l.address}</span>}
              </button>
              {l.address && (
                <a
                  href={directionsUrl(l.address)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="shrink-0 h-11 px-3 flex items-center gap-1.5 rounded-md border border-border text-sm hover:bg-muted"
                >
                  <Navigation className="h-4 w-4" />
                  Directions
                </a>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No site walks today.</p>
      )}

      {newLeads.length > 0 && (
        <p className="text-sm">
          <span className="text-muted-foreground">New since yesterday: </span>
          {newLeads.slice(0, 6).map((l, i) => (
            <span key={l.id}>
              {i > 0 && ", "}
              <button onClick={() => onOpen(l.id)} className={link}>
                {l.name || "(no name)"}
              </button>
            </span>
          ))}
          {newLeads.length > 6 && <span className="text-muted-foreground"> and {newLeads.length - 6} more</span>}
        </p>
      )}

      {quotes.length > 0 && (
        <p className="text-sm">
          <span className="text-muted-foreground">Quotes: </span>
          {quotes.slice(0, 6).map(({ lead, what }, i) => (
            <span key={lead.id}>
              {i > 0 && ", "}
              <button onClick={() => onOpen(lead.id)} className={link}>
                {lead.name || "(no name)"}
              </button>{" "}
              <span className={what === "accepted" ? "text-accent font-medium" : "text-secondary"}>{what}</span>
            </span>
          ))}
        </p>
      )}
    </section>
  );
}

function ActionRow({
  lead,
  onCall,
  onSave,
  onEmail,
  emailOpen,
  reviewUrl,
}: {
  lead: Lead;
  /** Opens the Call window (voicemail scripts + log). */
  onCall: () => void;
  onSave: SaveFn;
  onEmail: () => void;
  emailOpen: boolean;
  reviewUrl: string;
}) {
  const [texting, setTexting] = useState(false);
  const btn = "h-12 min-w-0 rounded-md border flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 text-xs sm:text-sm font-medium";
  const on = `${btn} border-border hover:bg-muted`;
  const off = `${btn} border-border/50 text-muted-foreground/50 cursor-not-allowed`;
  return (
    <div className="grid grid-cols-4 gap-2 px-4 pb-3">
      {lead.phone ? (
        <button type="button" onClick={onCall} className={`${on} text-primary border-primary/40`}>
          <Phone className="h-4 w-4" />
          Call
        </button>
      ) : (
        <span aria-disabled="true" className={off}>
          <Phone className="h-4 w-4" />
          Call
        </span>
      )}
      {lead.phone ? (
        <button type="button" onClick={() => setTexting(true)} className={on}>
          <MessageSquare className="h-4 w-4" />
          Text
        </button>
      ) : (
        <span aria-disabled="true" className={off}>
          <MessageSquare className="h-4 w-4" />
          Text
        </span>
      )}
      {lead.email ? (
        <button
          type="button"
          onClick={onEmail}
          aria-expanded={emailOpen}
          className={emailOpen ? `${btn} border-primary bg-primary/10 text-primary` : on}
        >
          <Mail className="h-4 w-4" />
          Email
        </button>
      ) : (
        <span aria-disabled="true" className={off}>
          <Mail className="h-4 w-4" />
          Email
        </span>
      )}
      {lead.address ? (
        <a href={directionsUrl(lead.address)} target="_blank" rel="noopener noreferrer" className={on}>
          <Navigation className="h-4 w-4" />
          <span className="sm:hidden">Map</span>
          <span className="hidden sm:inline">Directions</span>
        </a>
      ) : (
        <span aria-disabled="true" className={off}>
          <Navigation className="h-4 w-4" />
          <span className="sm:hidden">Map</span>
          <span className="hidden sm:inline">Directions</span>
        </span>
      )}
      {texting && (
        <TextPicker
          lead={lead}
          extras={templateExtras(lead, reviewUrl)}
          reviewAskedOn={reviewAskedOn(lead)}
          onClose={() => setTexting(false)}
          onLog={(label, body) => onSave(lead, {}, { ts: new Date().toISOString(), type: "text", text: `Texted (${label}):\n${body}` })}
        />
      )}
    </div>
  );
}

/**
 * The Email action: pick a starter, edit, send from bill@fibernorth.com.
 * A sent email goes on the lead's history as one "email" line (emailLead
 * itself only keeps the server-side emailLog, plus a system line if the
 * address changed).
 */
function EmailComposer({
  lead,
  reviewUrl,
  startKey,
  onSave,
  onClose,
  onSent,
}: {
  lead: Lead;
  reviewUrl: string;
  startKey: string;
  onSave: SaveFn;
  onClose: () => void;
  onSent: (msg: string) => void;
}) {
  const { getIdToken } = useAuth();
  const { me, profile } = useMyProfile();
  const fromLine = leadEmailFromNote(profile?.email);
  const fillFor = (key: string) => {
    const t = LEAD_EMAIL_TEMPLATES.find((x) => x.key === key) ?? LEAD_EMAIL_TEMPLATES[0];
    return { key: t.key, ...fillTemplate(t, lead, { ...templateExtras(lead, reviewUrl), me }) };
  };
  const [first] = useState(() => fillFor(startKey));
  const [tplKey, setTplKey] = useState(first.key);
  const [mailTo, setMailTo] = useState(lead.email || "");
  const [mailSubject, setMailSubject] = useState(first.subject);
  const [mailBody, setMailBody] = useState(first.body);
  const [mailErr, setMailErr] = useState("");
  // The sender's own name and number load after the box opens: refill the
  // starter then, unless it's already been edited.
  const lastFill = useRef({ subject: first.subject, body: first.body });
  useEffect(() => {
    const f = fillFor(tplKey);
    setMailSubject((s) => (s === lastFill.current.subject ? f.subject : s));
    setMailBody((b) => (b === lastFill.current.body ? f.body : b));
    lastFill.current = { subject: f.subject, body: f.body };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me]);
  const [sending, setSending] = useState(false);
  // Send asks "Are you sure?" first; after it goes, the box stays open.
  const [confirming, setConfirming] = useState(false);
  const [sentMsg, setSentMsg] = useState("");

  const pickTemplate = (key: string) => {
    const f = fillFor(key);
    setTplKey(f.key);
    setMailSubject(f.subject);
    setMailBody(f.body);
    lastFill.current = { subject: f.subject, body: f.body };
  };

  const send = async () => {
    setMailErr("");
    if (!mailTo.includes("@")) {
      setMailErr("Add the customer's email address.");
      return;
    }
    setSending(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error("Session expired, sign in again");
      const r = await emailLead({ leadId: lead.id, to: mailTo, subject: mailSubject, body: mailBody }, token);
      if (!r.ok) throw new Error(r.error || "Email failed");
    } catch (e) {
      setMailErr(e instanceof Error ? e.message : "Email failed");
      setSending(false);
      return;
    }
    const r = await onSave(lead, {}, { ts: now(), type: "email", text: `Emailed "${mailSubject}" to ${mailTo}${tplKey === "review" ? ` (${REVIEW_REQUEST_TAG})` : ""}:\n\n${mailBody}` });
    setSending(false);
    setConfirming(false);
    const msg =
      r === "error"
        ? `Sent to ${mailTo}, but the log didn't save.`
        : r === "queued"
          ? `Sent to ${mailTo}. No signal, the log is saved on this phone and will send later.`
          : `Sent to ${mailTo} and logged.`;
    setSentMsg(msg);
    onSent(msg);
  };

  return (
    <div id={`mail-${lead.id}`} className="mx-4 mb-3 space-y-2 border border-primary/40 rounded-md p-3 bg-muted/30 scroll-mt-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium">Email {(lead.contactName || lead.name || "").trim() || "this lead"}</span>
        <button type="button" onClick={onClose} aria-label="Close email" className="p-2 -mr-2 rounded-md hover:bg-muted">
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {LEAD_EMAIL_TEMPLATES.filter((t) => !(t.key === "review" && tplKey !== "review" && reviewAskedOn(lead))).map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => pickTemplate(t.key)}
            className={`px-3 py-1 ${tap} rounded-full text-sm sm:text-xs border ${
              tplKey === t.key ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <input value={mailTo} onChange={(e) => setMailTo(e.target.value)} placeholder="Customer email" aria-label="To" className={inputCls} />
      <input value={mailSubject} onChange={(e) => setMailSubject(e.target.value)} placeholder="Subject" aria-label="Subject" className={inputCls} />
      <textarea value={mailBody} onChange={(e) => setMailBody(e.target.value)} rows={9} aria-label="Message" className={`${inputCls} resize-y`} />
      <p className="text-xs text-muted-foreground">{fromLine} It&apos;s logged on the lead when it sends.</p>
      {sentMsg ? (
        <div className="space-y-2">
          <p className="rounded-md border border-accent/40 bg-accent/10 px-3 py-2 text-sm text-accent">{sentMsg}</p>
          <button type="button" onClick={onClose} className={`px-4 py-2 ${tap} text-sm border border-border rounded-md`}>
            Close
          </button>
        </div>
      ) : confirming ? (
        <div className="space-y-2 rounded-md border border-primary/40 bg-primary/5 p-3">
          <p className="text-sm font-medium">Are you sure? Send &quot;{mailSubject}&quot; to {mailTo}.</p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void send()}
              disabled={sending}
              className={`px-4 py-2 ${tap} text-sm bg-primary text-primary-foreground font-semibold rounded-md disabled:opacity-50 inline-flex items-center gap-2`}
            >
              {sending && <Loader2 className="h-4 w-4 animate-spin" />}
              {sending ? "Sending..." : "Yes, send it"}
            </button>
            <button type="button" onClick={() => setConfirming(false)} disabled={sending} className={`px-4 py-2 ${tap} text-sm border border-border rounded-md`}>
              Back
            </button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              setMailErr("");
              if (!mailTo.includes("@")) setMailErr("Add the customer's email address.");
              else setConfirming(true);
            }}
            disabled={!mailTo.trim() || !mailSubject.trim() || !mailBody.trim()}
            className={`px-4 py-2 ${tap} text-sm bg-primary text-primary-foreground font-semibold rounded-md disabled:opacity-50`}
          >
            Send
          </button>
          <button type="button" onClick={onClose} className={`px-4 py-2 ${tap} text-sm border border-border rounded-md`}>
            Cancel
          </button>
        </div>
      )}
      {mailErr && <p className="text-sm text-destructive">{mailErr}</p>}
    </div>
  );
}

/** Where a lead email comes from, matching leadEmailSender on the server. */
function leadEmailFromNote(email?: string): string {
  const e = (email || "").toLowerCase();
  const own = /^[a-z0-9._%+-]+@fibernorth\.com$/.test(e) && !["bill@fibernorth.com", "admin@fibernorth.com", "webadmin@fibernorth.com"].includes(e);
  return own ? `Comes from ${e}, replies come to you. Bill gets a copy.` : "Comes from bill@fibernorth.com. You get a copy.";
}

type Snapshot = ReturnType<typeof snapshotOf>;
function snapshotOf(l: Lead) {
  return {
    name: l.name || "",
    source: String(l.source || ""),
    address: l.address || "",
    notes: l.notes || "",
    appointmentAt: l.appointmentAt || "",
    objection: l.objection || "",
    cashCollected: l.cashCollected || "",
    saleAmount: l.saleAmount || "",
    serviceType: l.serviceType || "",
    contactName: l.contactName || "",
    phone: l.phone || "",
    email: l.email || "",
    contactEveryDays: l.contactEveryDays ? String(l.contactEveryDays) : "",
    lastContactAt: l.lastContactAt || "",
    appointmentTime: l.appointmentTime || "",
  };
}

/**
 * When the lead changes underneath (a sync, another save), take the new
 * value only for fields the user hasn't edited; keep what they're typing.
 */
function mergeUnedited<T extends Record<string, string>>(current: T, before: T, after: T): T {
  const out = { ...current };
  for (const k of Object.keys(after) as Array<keyof T>) {
    if (current[k] === before[k]) out[k] = after[k];
  }
  return out;
}

function LeadCard({
  lead,
  open,
  onToggle,
  onOpen,
  onSave,
  error,
  unsent,
  onCallTap,
  askLogCall,
  onCallPromptDone,
  onCallSheetClosed,
  allLeads,
  reviewUrl,
  onOpenLead,
  today,
  dupes = [],
  owners = [],
}: {
  lead: Lead;
  open: boolean;
  onToggle: () => void;
  onOpen: () => void;
  onSave: SaveFn;
  error?: string;
  unsent: number;
  onCallTap: (id: string) => void;
  askLogCall: boolean;
  onCallPromptDone: () => void;
  /** The Call window closed; `logged` when a call was saved from it. */
  onCallSheetClosed: (id: string, logged: boolean) => void;
  allLeads: Lead[];
  reviewUrl: string;
  onOpenLead: (id: string) => void;
  today: string;
  dupes?: DuplicateMatch[];
  /** Team first names for the Owner picker. */
  owners?: string[];
}) {
  const follow = followUpOf(lead, today);
  const due = dueLabel(follow.at, today);
  // Why it's on Due when that isn't its own next action ("Set the next
  // step", "Follow up on the quote").
  const dueReason = dueReasonOf(lead, today);
  const extraReason = dueReason && dueReason !== follow.action ? dueReason : "";
  const [note, setNote] = useState("");
  const [noteType, setNoteType] = useState<LeadActivity["type"]>("call");
  // "From them": the customer called, texted or emailed us (not us them).
  const [fromThem, setFromThem] = useState(false);
  // Why a contact couldn't be logged yet (no next step).
  const [logErr, setLogErr] = useState("");
  const [next, setNext] = useState({ text: lead.nextAction || "", date: lead.nextActionAt || "" });
  const [calMsg, setCalMsg] = useState("");
  const [fields, setFields] = useState<Snapshot>(() => snapshotOf(lead));
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [flash, setFlash] = useState("");
  // "Log that call?": the pick waits for Yes, and the box stays up after.
  const [callPick, setCallPick] = useState<"talked" | "noanswer" | null>(null);
  const [callLogged, setCallLogged] = useState("");
  const stale = isStale(lead, today);

  // Only reset what the user isn't editing.
  const baseFields = useRef<Snapshot>(snapshotOf(lead));
  // For each field typed in, the lead's value when typing began. Sent with
  // the save as `base`: if someone else changed that field meanwhile, the
  // server refuses the save (naming the field) and the typed values stay.
  const editBase = useRef<Partial<Snapshot>>({});
  const edit = (k: keyof Snapshot, v: string) => {
    if (!(k in editBase.current)) editBase.current[k] = baseFields.current[k];
    setFields((f) => ({ ...f, [k]: v }));
  };
  const baseNext = useRef({ text: lead.nextAction || "", date: lead.nextActionAt || "" });
  useEffect(() => {
    const after = snapshotOf(lead);
    const before = baseFields.current;
    baseFields.current = after;
    setFields((cur) => mergeUnedited(cur, before, after));
    const nAfter = { text: lead.nextAction || "", date: lead.nextActionAt || "" };
    const nBefore = baseNext.current;
    baseNext.current = nAfter;
    setNext((cur) => mergeUnedited(cur, nBefore, nAfter));
  }, [lead]);

  const showFlash = (msg: string) => {
    setFlash(msg);
    setTimeout(() => setFlash(""), 4000);
  };
  const report = (r: SaveResult, okMsg = "") => {
    if (r === "queued") showFlash("No signal. Saved on this phone, will send later.");
    else if (r === "ok" && okMsg) showFlash(okMsg);
  };

  const changeStage = async (stage: string) => {
    const r = await onSave(
      lead,
      { stage },
      { ts: now(), type: "stage", text: `Moved to ${STAGE_LABELS[stage as LeadStage] ?? stage}` }
    );
    report(r, stage === "nurture" ? "Moved to Long term. Check back set." : "");
  };

  const { getIdToken } = useAuth();

  /** Set who works this lead, with a history line. */
  const changeOwner = async (owner: string) => {
    if (owner === (lead.owner || "")) return;
    const r = await onSave(lead, { owner }, { ts: now(), type: "system", text: owner ? `Owner set to ${owner}` : "Owner cleared" });
    report(r, owner ? `${owner} owns this lead now.` : "");
  };

  // The Email action's composer: null when closed, else the starter to open
  // on. `n` remounts it when a different starter is asked for.
  const [mail, setMail] = useState<{ key: string; n: number } | null>(null);
  const openEmail = (key: string = LEAD_EMAIL_TEMPLATES[0].key) => setMail((m) => ({ key, n: (m?.n ?? 0) + 1 }));
  /** From the suggested step: open the Email composer with that starter. */
  const startEmail = (key: string) => {
    openEmail(key);
    setTimeout(() => document.getElementById(`mail-${lead.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 80);
  };

  /** Internal note on the lead, logged with the chosen type. */
  const addActivity = async () => {
    if (!note.trim()) return;
    const entry: LeadActivity = { ts: now(), type: noteType, text: note.trim() };
    if (fromThem && INBOUND_TYPES.includes(noteType)) entry.dir = "in";
    // A contact needs a next step and a date (the Next action below).
    const check = nextStepForLog(lead, entry, next, today);
    if (!check.ok) {
      setLogErr(check.why);
      return;
    }
    setLogErr("");
    setSaving(true);
    const r = await onSave(lead, check.send ?? {}, entry);
    // Keep the typed note if it didn't save.
    if (r !== "error") {
      setNote("");
      setFromThem(false);
    }
    report(r, entry.dir === "in" ? "Logged. Reply to them is due today." : "");
    setSaving(false);
  };

  /** One tap: "Talked" or "No answer / left VM", using any typed note too. */
  const quickLog = async (kind: "talked" | "noanswer", fromPrompt = false) => {
    setSaving(true);
    const extra = note.trim();
    let r: SaveResult;
    if (kind === "talked") {
      const entry: LeadActivity = { ts: now(), type: "call", text: extra || "Talked" };
      const check = nextStepForLog(lead, entry, next, today);
      if (!check.ok) {
        setLogErr(check.why);
        setSaving(false);
        if (fromPrompt) setCallPick(null);
        return;
      }
      setLogErr("");
      r = await onSave(lead, check.send ?? {}, entry);
      if (r !== "error") onOpen();
    } else {
      // Tried and missed: move a due follow-up to tomorrow so it drops off
      // today's list. Leads on the follow-up schedule get its next step
      // from the server instead.
      const dueNow = !lead.nextActionAt || lead.nextActionAt <= today;
      const bump =
        dueNow && lead.stage !== "won" && !nextCadenceStep(lead, today)
          ? { nextAction: lead.nextAction || "Call back", nextActionAt: addBusinessDays(today, 1) }
          : {};
      r = await onSave(lead, bump, {
        ts: now(),
        type: "attempt",
        text: extra ? `No answer, left VM. ${extra}` : "No answer, left VM",
      });
    }
    if (r !== "error") setNote("");
    report(r, kind === "talked" ? "Logged the call." : "Logged. Call back tomorrow.");
    setSaving(false);
    if (fromPrompt) {
      setCallPick(null);
      if (r !== "error") setCallLogged(kind === "talked" ? "Talked" : "No answer / left VM");
    } else {
      onCallPromptDone();
    }
  };

  const [calling, setCalling] = useState(false);
  // A call saved from the Call window since it opened.
  const loggedInSheet = useRef(false);
  /** Call (the action row or the suggested step): record the tap, open the Call window. */
  const startCall = () => {
    onCallTap(lead.id);
    loggedInSheet.current = false;
    setCalling(true);
  };
  /** Closed without logging: the card asks "Log that call?". */
  const closeCall = () => {
    setCalling(false);
    onCallSheetClosed(lead.id, loggedInSheet.current);
  };

  /** A call logged from the Call window, with its own history line. */
  const logCall = async (outcome: CallOutcome, text: string): Promise<SaveResult> => {
    const r = await logCallSave(outcome, text);
    if (r !== "error") loggedInSheet.current = true;
    return r;
  };
  const logCallSave = async (outcome: CallOutcome, text: string): Promise<SaveResult> => {
    let r: SaveResult;
    if (outcome === "talked") {
      r = await onSave(lead, {}, { ts: now(), type: "call", text });
      if (r !== "error") onOpen();
    } else {
      // Same as "No answer / left VM": a due follow-up moves to tomorrow.
      const dueNow = !lead.nextActionAt || lead.nextActionAt <= today;
      const bump =
        dueNow && lead.stage !== "won" && !nextCadenceStep(lead, today)
          ? { nextAction: lead.nextAction || "Call back", nextActionAt: addBusinessDays(today, 1) }
          : {};
      r = await onSave(lead, bump, { ts: now(), type: "attempt", text });
    }
    report(r);
    return r;
  };

  const saveNext = async () => {
    setSaving(true);
    report(await onSave(lead, { nextAction: next.text, nextActionAt: next.date }), "Next action set.");
    setSaving(false);
  };

  const quickNext = async (date: string, label: string) => {
    setSaving(true);
    const text = next.text.trim() && next.text !== lead.nextAction ? next.text.trim() : "Call back";
    setNext({ text, date });
    report(await onSave(lead, { nextAction: text, nextActionAt: date }), `${text}: ${label.toLowerCase()} (${date}).`);
    setSaving(false);
  };

  // "Schedule the job" is done by putting the job on the calendar, not by Done.
  const scheduleStep = isScheduleJobStep(lead);
  const clearNext = async () => {
    if (scheduleStep) return;
    setSaving(true);
    const r = await onSave(
      lead,
      { nextAction: "", nextActionAt: "" },
      { ts: now(), type: "system", text: `Done: ${lead.nextAction || "follow-up"}` }
    );
    if (r !== "error") setNext({ text: "", date: "" });
    report(r);
    setSaving(false);
  };

  const saveFields = async () => {
    setSaving(true);
    setCalMsg("");
    const was = snapshotOf(lead);
    // Only send what changed, so a save never overwrites someone else's edit.
    const changed = (Object.keys(fields) as Array<keyof Snapshot>).filter((k) => fields[k] !== was[k]);
    if (changed.length === 0) {
      setCalMsg("No changes.");
      setSaving(false);
      return;
    }
    const patch: Record<string, unknown> = {};
    for (const k of changed) patch[k] = k === "contactEveryDays" ? Number(fields[k]) || 0 : fields[k];
    const apptChanged = changed.includes("appointmentAt") || changed.includes("appointmentTime");
    if (apptChanged) {
      patch.appointmentAt = fields.appointmentAt;
      patch.appointmentTime = fields.appointmentTime;
    }
    const base: Record<string, string> = {};
    for (const k of Object.keys(patch) as Array<keyof Snapshot>) base[k] = editBase.current[k] ?? was[k];
    patch.base = base;
    // A walk booked here moves the lead along like one booked from Add to
    // calendar: "Walk scheduled" and "Draw the quote" after it.
    if (apptChanged && fields.appointmentAt && fields.appointmentAt !== (lead.appointmentAt || "")) {
      const walk = walkBookingPatch(lead, fields.appointmentAt, fields.appointmentTime);
      for (const k of ["stage", "nextAction", "nextActionAt"] as const) {
        if (walk[k] !== undefined && !(k in patch)) patch[k] = walk[k];
      }
    }
    const activity: LeadActivity | undefined =
      apptChanged && fields.appointmentAt
        ? {
            ts: now(),
            // Booked, not walked: doesn't count as talking to them.
            type: "walk_booked",
            text: `Walk scheduled for ${fields.appointmentAt}${fields.appointmentTime ? ` at ${fields.appointmentTime}` : ""}`,
          }
        : undefined;
    const r = await onSave(lead, patch as Partial<Lead>, activity);
    // Sent (or queued with its base): the next edit starts from the lead.
    if (r !== "error") editBase.current = {};
    if (r === "queued") {
      setCalMsg("No signal. Saved on this phone; the calendar updates when it sends.");
    } else if (r === "ok") {
      setCalMsg("Saved.");
      if (apptChanged) {
        try {
          const token = await getIdToken();
          const res = await fetch("/api/admin/leads/calendar", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
            body: JSON.stringify({ leadId: lead.id }),
          });
          const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
          setCalMsg(res.ok && json.ok !== false ? (fields.appointmentAt ? "Saved. On the calendar." : "Saved. Removed from the calendar.") : json.error || "Calendar sync failed");
        } catch {
          setCalMsg("Saved, but the calendar sync failed.");
        }
      }
    }
    setSaving(false);
  };

  // A new job under this contractor: its own lead with their contact info.
  const createJob = async (input: {
    name: string;
    address: string;
    serviceType: string;
    notes: string;
    contactName: string;
  }): Promise<string | null> => {
    try {
      const token = await getIdToken();
      if (!token) return "Session expired, sign in again";
      const r = await createLead(
        {
          name: input.name,
          address: input.address,
          serviceType: input.serviceType,
          notes: input.notes,
          contactName: input.contactName || lead.contactName || "",
          phone: lead.phone || "",
          email: lead.email || "",
          source: (LEAD_SOURCES as readonly string[]).includes(String(lead.source)) ? lead.source : "phone",
          parentLeadId: lead.id,
        },
        token
      );
      if (!r.ok) return r.error;
      onOpenLead(r.id);
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : "Couldn't add the job";
    }
  };

  // Put this lead under a contractor account (or take it out with "").
  const setParent = async (parentId: string): Promise<string | null> => {
    try {
      const token = await getIdToken();
      if (!token) return "Session expired, sign in again";
      const r = await setLeadParent(lead.id, parentId, token);
      return r.ok ? null : r.error;
    } catch (e) {
      return e instanceof Error ? e.message : "Couldn't move the lead";
    }
  };

  // Add to calendar -> Site walk: book it on the lead (walk date, stage
  // "Walk scheduled", "Draw the quote" after it, Today card), then put it on
  // the calendar like a walk saved from Edit.
  const bookWalk = (date: string, time: string): Promise<string> =>
    bookWalkOnLead(lead, date, time, (patch, activity) => onSave(lead, patch, activity), getIdToken);

  // Add to calendar -> Job on FiberNorth Jobs: the job date and event go on
  // the lead too, so it leaves "To schedule" and isn't booked twice.
  const recordJob = (job: { date: string; endDate: string; time: string }, ev: { id: string; htmlLink?: string }) =>
    recordJobOnLead(lead, job, ev, (patch, activity) => onSave(lead, patch, activity));

  const activity = [...(lead.activity || [])].sort((a, b) => b.ts.localeCompare(a.ts));
  const chip = `px-3 py-1.5 ${tap} rounded-md text-sm border border-border hover:bg-muted disabled:opacity-50`;

  return (
    <div id={`lead-${lead.id}`} className="bg-card border border-border rounded-lg scroll-mt-4">
      <div className="px-4 py-3 flex items-start gap-3">
        <button onClick={onToggle} className="flex-1 text-left min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="font-semibold">{lead.name || "(no name)"}</span>
            {lead.serviceType && <span className="text-sm text-muted-foreground">· {lead.serviceType}</span>}
            <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
              {SOURCE_LABELS[lead.source as keyof typeof SOURCE_LABELS] ?? lead.source}
            </span>
            {unsent > 0 && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-secondary/20 text-secondary flex items-center gap-1">
                <CloudOff className="h-3 w-3" />
                Unsent{unsent > 1 ? ` (${unsent})` : ""}
              </span>
            )}
            {(lead.siteDrawing || (lead.sitePhotos && lead.sitePhotos.length > 0)) && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-primary/10 text-primary" title="They drew a map or attached a photo on the website">
                Has drawing
              </span>
            )}
            {lead.sheetMissing && (
              <span
                className="text-xs px-2 py-0.5 rounded-full bg-destructive/15 text-destructive"
                title="This ad lead's row is no longer on the marketing firm's sheet"
              >
                Not on marketing sheet
              </span>
            )}
          </div>
          {lead.address && (
            <div className="text-sm mt-0.5 truncate flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5 text-primary shrink-0" />
              <span className="truncate">{lead.address}</span>
            </div>
          )}
          {(lead.contactName || lead.phone || lead.email || (!lead.address && lead.sourceNotes)) && (
            <div className="text-sm text-muted-foreground mt-0.5 truncate">
              {[lead.contactName, lead.phone, lead.email].filter(Boolean).join(" · ") ||
                (lead.address ? "" : (lead.sourceNotes || "").slice(0, 90))}
            </div>
          )}
          <div className="text-sm mt-1 flex flex-wrap gap-x-3">
            {!isDoneJob(lead) && (lead.nextAction || lead.nextActionAt) && (
              <span>
                <span className={due.cls}>{due.text}</span>
                {follow.action && <span className="ml-2">{follow.action}</span>}
              </span>
            )}
            {extraReason && <span className="text-secondary font-medium">Due: {extraReason}</span>}
            {lead.appointmentAt && lead.appointmentAt >= today && (
              <span className="text-accent">
                Walk {lead.appointmentAt === today ? "today" : lead.appointmentAt}
                {lead.appointmentTime ? ` ${fmtTime(lead.appointmentTime)}` : ""}
              </span>
            )}
            <span className={stale ? "text-destructive font-medium" : "text-muted-foreground"}>
              Last contact {daysAgo(lead.lastContactAt, today)}
              {lead.contactEveryDays && !isDoneJob(lead) ? ` · every ${lead.contactEveryDays} business days` : ""}
            </span>
            <PartnerLine lead={lead} leads={allLeads} />
            <ParentChip lead={lead} leads={allLeads} onOpenLead={onOpenLead} />
            <AccountLine lead={lead} leads={allLeads} />
            {lead.owner && <span className="text-muted-foreground">Owner: {lead.owner}</span>}
            {dupes.length > 0 && <span className="text-secondary font-medium">Possible duplicate</span>}
          </div>
        </button>
        <div className="flex flex-col items-end gap-1.5 shrink-0 max-w-[45%]">
          <QuoteButton lead={lead} />
          <select
            value={lead.stage}
            onChange={(e) => changeStage(e.target.value)}
            aria-label="Stage"
            className={`text-sm sm:text-xs px-2.5 py-1 ${tap} rounded-full border-0 cursor-pointer ${STAGE_STYLES[lead.stage] ?? "bg-muted"}`}
          >
            {LEAD_STAGES.map((s) => (
              <option key={s} value={s}>
                {STAGE_LABELS[s]}
              </option>
            ))}
          </select>
          <button
            onClick={onToggle}
            aria-label={open ? "Close" : "Open"}
            className="h-11 w-11 sm:h-8 sm:w-8 -mr-2 flex items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
          >
            {open ? <ChevronUp className="h-5 w-5" /> : <ChevronDown className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {calling && (
        <CallPanel lead={lead} extras={templateExtras(lead, reviewUrl)} onClose={closeCall} onLog={logCall} />
      )}

      <ActionRow
        lead={lead}
        onCall={startCall}
        onSave={onSave}
        onEmail={() => (mail ? setMail(null) : openEmail())}
        emailOpen={Boolean(mail)}
        reviewUrl={reviewUrl}
      />

      {mail && (
        <EmailComposer
          key={mail.n}
          lead={lead}
          reviewUrl={reviewUrl}
          startKey={mail.key}
          onSave={onSave}
          onClose={() => setMail(null)}
          onSent={(msg) => showFlash(msg)}
        />
      )}

      <SuggestedStep
        lead={lead}
        today={today}
        reviewUrl={reviewUrl}
        onCallTap={startCall}
        onEmail={startEmail}
        onSave={onSave}
      />

      {askLogCall && (
        <div className="mx-4 mb-3 border border-primary/40 bg-primary/5 rounded-md p-3 space-y-2">
          {callLogged ? (
            <p className="text-sm font-medium text-accent">Logged on the lead: {callLogged}</p>
          ) : callPick ? (
            <p className="text-sm font-medium">
              Are you sure? Log &quot;{callPick === "talked" ? "Talked" : "No answer / left VM"}&quot; on this lead.
            </p>
          ) : (
            <p className="text-sm font-medium">Log that call?</p>
          )}
          <div className="flex flex-wrap gap-2">
            {callLogged ? (
              <button
                onClick={() => {
                  setCallLogged("");
                  onCallPromptDone();
                }}
                className={chip}
              >
                Close
              </button>
            ) : callPick ? (
              <>
                <button disabled={saving} onClick={() => void quickLog(callPick, true)} className={`${chip} border-primary text-primary`}>
                  {saving ? "Logging..." : "Yes, log it"}
                </button>
                <button disabled={saving} onClick={() => setCallPick(null)} className={chip}>
                  Back
                </button>
              </>
            ) : (
              <>
                <button onClick={() => setCallPick("talked")} className={`${chip} border-primary text-primary`}>
                  <Phone className="inline h-4 w-4 mr-1" />
                  Talked
                </button>
                <button onClick={() => setCallPick("noanswer")} className={chip}>
                  <PhoneOff className="inline h-4 w-4 mr-1" />
                  No answer / left VM
                </button>
                <button onClick={onCallPromptDone} className={`${chip} text-muted-foreground`}>
                  Not now
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {flash && <p className="mx-4 mb-3 text-sm text-accent">{flash}</p>}

      {error && (
        <div className="mx-4 mb-3 border border-destructive/50 bg-destructive/10 text-destructive rounded-md p-2 text-sm">
          {error}
        </div>
      )}

      {open && (
        <div className="border-t border-border px-4 py-4 space-y-5">
          <DuplicateBanner lead={lead} matches={dupes} allLeads={allLeads} onSave={onSave} onOpenLead={onOpenLead} />
          <CloseOut lead={lead} onSave={onSave} />
          <ScheduleJob lead={lead} today={today} onSave={onSave} />
          <AddToCalendar
            subject={{ leadId: lead.id, name: lead.name, address: lead.address, phone: lead.phone, service: lead.serviceType }}
            today={today}
            onWalk={bookWalk}
            onJob={recordJob}
          />
          <JobDone lead={lead} today={today} onSave={onSave} reviewUrl={reviewUrl} />
          <label className="flex items-center gap-2 text-sm">
            <span className="text-xs font-medium text-muted-foreground">Owner</span>
            <select
              value={lead.owner || ""}
              onChange={(e) => changeOwner(e.target.value)}
              disabled={saving}
              aria-label="Owner"
              className={`${inputCls} w-auto`}
            >
              <option value="">Nobody yet</option>
              {ownerChoices(owners.map((n) => ({ name: n })), lead.owner).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          {/* Log something */}
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              <button disabled={saving} onClick={() => quickLog("talked")} className={`${chip} flex items-center gap-1.5`}>
                <Phone className="h-4 w-4" />
                Talked
              </button>
              <button disabled={saving} onClick={() => quickLog("noanswer")} className={`${chip} flex items-center gap-1.5`}>
                <PhoneOff className="h-4 w-4" />
                No answer / left VM
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ["call", Phone, "Call"],
                  ["text", MessageSquare, "Text"],
                  ["email", Mail, "Email"],
                  ["walk", Footprints, "Walk"],
                  ["letter", Mail, "Letter"],
                  ["note", FileText, "Note"],
                ] as const
              ).map(([t, Icon, label]) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setNoteType(t)}
                  className={`px-3 py-1 ${tap} rounded-md text-sm sm:text-xs border flex items-center gap-1 ${
                    noteType === t ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 sm:h-3 sm:w-3" />
                  {label}
                </button>
              ))}
            </div>
            {INBOUND_TYPES.includes(noteType) && (
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Who reached out">
                {(
                  [
                    [false, "From us"],
                    [true, "From them"],
                  ] as const
                ).map(([v, label]) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => setFromThem(v)}
                    aria-pressed={fromThem === v}
                    className={`px-3 py-1 ${tap} rounded-md text-sm sm:text-xs border ${
                      fromThem === v ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground"
                    }`}
                  >
                    {label}
                  </button>
                ))}
                {fromThem && <span className="text-xs text-muted-foreground">Puts &quot;Reply to them&quot; on Due today.</span>}
              </div>
            )}
            <div className="flex gap-2">
              <input
                value={note}
                onChange={(e) => {
                  setNote(e.target.value);
                  if (logErr) setLogErr("");
                }}
                onKeyDown={(e) => e.key === "Enter" && addActivity()}
                placeholder="Internal note: what happened?"
                aria-label="Internal note"
                className={inputCls}
              />
              <button
                onClick={addActivity}
                disabled={saving || !note.trim()}
                className={`px-3 py-2 ${tap} text-sm bg-primary text-primary-foreground rounded-md disabled:opacity-50 whitespace-nowrap`}
              >
                Log
              </button>
            </div>
            {logErr && (
              <p role="alert" className="text-sm text-destructive">
                {logErr}
              </p>
            )}
          </div>

          {/* Next action (none on a finished job: it's out of contacting) */}
          {isDoneJob(lead) ? (
            <p className="text-sm text-muted-foreground">
              Job done{lead.paidAt ? " and paid" : ""}: no follow-ups or reminders on this lead.
            </p>
          ) : (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-muted-foreground w-full sm:w-auto">Call back:</span>
              {quickNextDates(today).map((d) => (
                <button key={d.label} disabled={saving} onClick={() => quickNext(d.date, d.label)} className={chip}>
                  {d.label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-[1fr_auto_auto_auto] gap-2 items-end">
              <div className="space-y-1 col-span-2 sm:col-span-1">
                <label className="text-xs font-medium text-muted-foreground">Next action</label>
                <input
                  value={next.text}
                  onChange={(e) => setNext((n) => ({ ...n, text: e.target.value }))}
                  placeholder="Call back, send quote, walk the site..."
                  className={inputCls}
                />
              </div>
              <div className="space-y-1 col-span-2 sm:col-span-1">
                <label className="text-xs font-medium text-muted-foreground">When</label>
                <input
                  type="date"
                  value={next.date}
                  onChange={(e) => setNext((n) => ({ ...n, date: e.target.value }))}
                  className={inputCls}
                />
              </div>
              <button onClick={saveNext} disabled={saving} className={`px-3 py-2 ${tap} text-sm border border-border rounded-md hover:bg-muted`}>
                Set
              </button>
              <button
                onClick={clearNext}
                disabled={saving || scheduleStep || !(lead.nextAction || lead.nextActionAt)}
                title={scheduleStep ? "Use Schedule the job above: it's done once the job is on the calendar" : undefined}
                className={`px-3 py-2 ${tap} text-sm bg-accent/15 text-accent rounded-md disabled:opacity-40`}
              >
                Done
              </button>
            </div>
            {scheduleStep && (
              <p className="text-xs text-muted-foreground">
                &quot;Schedule the job&quot; is done with Schedule the job above. The job stays on To schedule until it&apos;s on the calendar.
              </p>
            )}
          </div>
          )}

          <ReferralPanel lead={lead} leads={allLeads} today={today} onSave={onSave} onOpenLead={onOpenLead} />

          {/* Details, behind a button so a bump doesn't edit a field */}
          {!editing ? (
            <div className="flex flex-wrap items-center gap-3">
              <button onClick={() => setEditing(true)} className={`${chip} flex items-center gap-1.5`}>
                <Pencil className="h-4 w-4" />
                Edit details
              </button>
              {calMsg && <span className="text-sm text-muted-foreground">{calMsg}</span>}
              {lead.calendarEventUrl && (
                <a href={lead.calendarEventUrl} target="_blank" rel="noopener noreferrer" className="text-sm text-primary hover:underline">
                  Open calendar event
                </a>
              )}
            </div>
          ) : (
            <div className="space-y-3 border border-border rounded-md p-3">
              <div className="grid sm:grid-cols-3 gap-3">
                <Field label="Contact every (business days)">
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={fields.contactEveryDays}
                    onChange={(e) => edit("contactEveryDays", e.target.value)}
                    className={inputCls}
                    placeholder="14, 30, 90..."
                  />
                </Field>
                <Field label="Last contact">
                  <input type="date" value={fields.lastContactAt} onChange={(e) => edit("lastContactAt", e.target.value)} className={inputCls} />
                </Field>
                <Field label="Contact person">
                  <input value={fields.contactName} onChange={(e) => edit("contactName", e.target.value)} className={inputCls} placeholder="Who we talk to there" />
                </Field>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <Field label="Customer name">
                  <input value={fields.name} onChange={(e) => edit("name", e.target.value)} className={inputCls} placeholder="Person or company" />
                </Field>
                <Field label="Where they came from">
                  <select value={fields.source} onChange={(e) => edit("source", e.target.value)} className={inputCls}>
                    {!LEAD_SOURCES.includes(fields.source as (typeof LEAD_SOURCES)[number]) && fields.source && (
                      <option value={fields.source}>{fields.source}</option>
                    )}
                    {LEAD_SOURCES.map((s) => (
                      <option key={s} value={s}>{SOURCE_LABELS[s]}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Phone">
                  <input type="tel" value={fields.phone} onChange={(e) => edit("phone", e.target.value)} className={inputCls} />
                </Field>
                <Field label="Email">
                  <input type="email" value={fields.email} onChange={(e) => edit("email", e.target.value)} className={inputCls} />
                </Field>
                <Field label="Address">
                  <input value={fields.address} onChange={(e) => edit("address", e.target.value)} className={inputCls} />
                </Field>
                <Field label="What they want">
                  <input value={fields.serviceType} onChange={(e) => edit("serviceType", e.target.value)} className={inputCls} />
                </Field>
                <Field label="Walk date (goes on the shared calendar)">
                  <div className="flex gap-2">
                    <input type="date" value={fields.appointmentAt} onChange={(e) => edit("appointmentAt", e.target.value)} className={inputCls} />
                    <input type="time" value={fields.appointmentTime} onChange={(e) => edit("appointmentTime", e.target.value)} className={`${inputCls} w-32`} />
                  </div>
                </Field>
                <Field label="Objection (if lost or stalled)">
                  <input value={fields.objection} onChange={(e) => edit("objection", e.target.value)} className={inputCls} placeholder="Price, timing, went with someone else..." />
                </Field>
                <Field label="Cash collected">
                  <input inputMode="decimal" value={fields.cashCollected} onChange={(e) => edit("cashCollected", e.target.value)} className={inputCls} placeholder="$" />
                </Field>
                <Field label="Total sale">
                  <input inputMode="decimal" value={fields.saleAmount} onChange={(e) => edit("saleAmount", e.target.value)} className={inputCls} placeholder="$" />
                </Field>
              </div>
              <Field label="Our notes">
                <textarea rows={3} value={fields.notes} onChange={(e) => edit("notes", e.target.value)} className={`${inputCls} resize-none`} />
              </Field>
              <div className="flex flex-wrap items-center gap-3">
                <button onClick={saveFields} disabled={saving} className={`px-4 py-2 ${tap} text-sm bg-primary text-primary-foreground rounded-md disabled:opacity-50 flex items-center gap-2`}>
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Save details
                </button>
                <button
                  onClick={() => {
                    setFields(snapshotOf(lead));
                    editBase.current = {};
                    setEditing(false);
                    setCalMsg("");
                  }}
                  className={`px-4 py-2 ${tap} text-sm border border-border rounded-md hover:bg-muted`}
                >
                  Close
                </button>
                {calMsg && <span className="text-sm text-muted-foreground">{calMsg}</span>}
                {lead.calendarEventUrl && (
                  <a href={lead.calendarEventUrl} target="_blank" rel="noopener noreferrer" className="text-sm text-primary hover:underline">
                    Open calendar event
                  </a>
                )}
              </div>
            </div>
          )}

          <LeadDrawing lead={lead} />

          <LeadQuotes lead={lead} />

          <ContractorLink lead={lead} leads={allLeads} onOpenLead={onOpenLead} onSetParent={setParent} />
          <AccountToggle lead={lead} onSave={onSave} />
          <PrivateToggle lead={lead} />
          <ContractorJobs lead={lead} leads={allLeads} today={today} onOpenLead={onOpenLead} onCreate={createJob} />

          <PartnerJobs lead={lead} leads={allLeads} onOpenLead={onOpenLead} />

          {(lead.email || lead.sourceNotes || lead.adSet || lead.leadAt || lead.siteDetails || lead.city) && (
            <div className="text-sm text-muted-foreground space-y-1 border-t border-border pt-3">
              {lead.email && (
                <p>
                  <a href={`mailto:${lead.email}`} className="text-primary hover:underline">{lead.email}</a>
                </p>
              )}
              {lead.siteDetails && <p className="text-foreground">Where it goes / what&apos;s in the way: {lead.siteDetails}</p>}
              {lead.city && lead.city !== lead.address && <p>City (ad form): {lead.city}</p>}
              {lead.leadAt && <p>Came in {lead.leadAt}{lead.isOwner ? ` · owner: ${lead.isOwner}` : ""}</p>}
              {lead.adSet && <p>Ad: {lead.creative || lead.adSet}</p>}
              {lead.sourceNotes && <p>Marketing firm notes: {lead.sourceNotes}</p>}
            </div>
          )}

          {activity.length > 0 && (
            <div className="border-t border-border pt-3">
              <p className="text-xs font-medium text-muted-foreground mb-2">History</p>
              <ul className="space-y-1 text-sm">
                {activity.map((a, i) => (
                  <li key={i} className="flex flex-wrap gap-x-2">
                    <span className="text-muted-foreground whitespace-nowrap">{fmtWhen(a.ts)}</span>
                    <span className="text-muted-foreground capitalize">
                      {activityTypeLabel(a.type)}
                      {isInbound(a) ? " from them" : ""}
                      {a.via === "sheet" ? " (sheet)" : a.via === "voice" ? " (voice)" : a.via === "jarvis" ? " (via Jarvis)" : ""}
                    </span>
                    {a.by && <span className="text-muted-foreground" title={a.by}>{shortBy(a.by)}:</span>}
                    <span className="whitespace-pre-wrap break-words min-w-0">{a.text}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

type ImportBody = { source: "quotes" | "campgrounds" | "contractors"; letter?: number; date?: string };

/**
 * Imports and letter logging. Every button first asks the server for a dry
 * run (counts and names, nothing written); the run happens only after the
 * confirm button. Each run is kept, with an Undo, in the list below.
 */
function ImportPanel({ onDone }: { onDone: () => void }) {
  const { getIdToken } = useAuth();
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [letter, setLetter] = useState("3");
  const [cLetter, setCLetter] = useState("2");
  const today = useToday();
  const [date, setDate] = useState(today);
  const [preview, setPreview] = useState<(ImportPreview & { body: ImportBody }) | null>(null);
  const [runs, setRuns] = useState<ImportRunSummary[] | null>(null);
  const [undoNote, setUndoNote] = useState<{ id: string; text: string; skipped: string[] } | null>(null);

  const call = useCallback(
    async (method: "GET" | "POST", body?: Record<string, unknown>) => {
      const token = await getIdToken();
      if (!token) throw new Error("Session expired, sign in again");
      const res = await fetch("/api/admin/leads/import", {
        method,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Failed (${res.status})`);
      return json;
    },
    [getIdToken]
  );

  const loadRuns = useCallback(async () => {
    try {
      setRuns(((await call("GET")) as { runs: ImportRunSummary[] }).runs);
    } catch {
      setRuns([]);
    }
  }, [call]);
  useEffect(() => {
    loadRuns();
  }, [loadRuns]);

  const check = async (key: string, body: ImportBody) => {
    setBusy(key);
    setMsg("");
    setPreview(null);
    try {
      const p = (await call("POST", { ...body, dryRun: true })) as ImportPreview;
      setPreview({ ...p, body });
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Check failed");
    } finally {
      setBusy("");
    }
  };

  const apply = async () => {
    if (!preview) return;
    setBusy("apply");
    setMsg("");
    try {
      const json = await call("POST", { ...preview.body, confirm: true, expect: preview.counts });
      const skipped = (json.skipped as Array<{ name: string; reason: string }>) || [];
      setMsg(`Done: ${json.created} added, ${json.updated} updated${skipped.length ? `, ${skipped.length} skipped` : ""}.`);
      setPreview(null);
      onDone();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Import failed");
    } finally {
      setBusy("");
      loadRuns();
    }
  };

  const undo = async (r: ImportRunSummary) => {
    const sure = window.confirm(
      `Undo "${runLabel(r)}"? The history lines it added come off, and leads it added go to the trash if nobody has worked them since.`
    );
    if (!sure) return;
    setBusy(`undo-${r.id}`);
    setUndoNote(null);
    try {
      const json = await call("POST", { action: "undo", runId: r.id });
      const parts = [
        json.entriesRemoved ? `${json.entriesRemoved} history lines removed` : "",
        json.datesRestored ? `dates put back on ${json.datesRestored} leads` : "",
        json.leadsRemoved ? `${json.leadsRemoved} added leads removed` : "",
      ].filter(Boolean);
      const skipped = ((json.skipped as Array<{ name: string; reason: string }>) || []).map((s) => `${s.name}: ${s.reason}`);
      setUndoNote({ id: r.id, text: `Undone: ${parts.join(", ") || "nothing left to undo"}.`, skipped });
      onDone();
    } catch (e) {
      setUndoNote({ id: r.id, text: e instanceof Error ? e.message : "Undo failed", skipped: [] });
    } finally {
      setBusy("");
      loadRuns();
    }
  };

  const btn = "px-3 py-2 text-sm border border-border rounded-md hover:bg-muted disabled:opacity-50 flex items-center gap-2";
  const spin = (key: string) => busy === key && <Loader2 className="h-3.5 w-3.5 animate-spin" />;
  const buckets: Array<[string, string[], number]> = preview
    ? [
        ["Add", preview.examples.create, preview.counts.create],
        ["Update", preview.examples.update, preview.counts.update],
        ["Skip", preview.examples.skip, preview.counts.skip],
      ]
    : [];
  return (
    <div className="bg-card border border-border rounded-lg p-4 space-y-3">
      <p className="text-sm text-muted-foreground">
        Each button checks first and shows what would change. Nothing is saved until you confirm. Safe to run more than
        once: nothing gets duplicated.
      </p>
      <div className="flex flex-wrap gap-2 items-center">
        <button className={btn} disabled={!!busy} onClick={() => check("quotes", { source: "quotes" })}>
          {spin("quotes")}
          Pull in website quotes that have no lead
        </button>
        <button className={btn} disabled={!!busy} onClick={() => check("camp", { source: "campgrounds" })}>
          {spin("camp")}
          Add the 106 campgrounds (letters 1 and 2 logged)
        </button>
        <button className={btn} disabled={!!busy} onClick={() => check("contractors", { source: "contractors" })}>
          {spin("contractors")}
          Add the 278 contractors (letter 1 logged on the 94)
        </button>
      </div>
      <div className="flex flex-wrap gap-2 items-center">
        <span className="text-sm">Log a mailed contractor letter on the people who got it:</span>
        <select value={cLetter} onChange={(e) => setCLetter(e.target.value)} className={`${inputCls} w-auto`}>
          <option value="1">Letter 1 (the 94)</option>
          <option value="2">Letter 2 (the 217 core list)</option>
        </select>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={`${inputCls} w-auto`} />
        <button
          className={btn}
          disabled={!!busy}
          onClick={() => check("cletter", { source: "contractors", letter: Number(cLetter), date })}
        >
          {spin("cletter")}
          Check
        </button>
      </div>
      <div className="flex flex-wrap gap-2 items-center">
        <span className="text-sm">Log a mailed letter on every campground on the list:</span>
        <select value={letter} onChange={(e) => setLetter(e.target.value)} className={`${inputCls} w-auto`}>
          {[3, 4, 5, 6].map((n) => (
            <option key={n} value={n}>
              Letter {n}
            </option>
          ))}
        </select>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={`${inputCls} w-auto`} />
        <button
          className={btn}
          disabled={!!busy}
          onClick={() => check("letter", { source: "campgrounds", letter: Number(letter), date })}
        >
          {spin("letter")}
          Check
        </button>
      </div>
      <p className="text-xs text-muted-foreground">
        Logged the wrong date? Undo that batch in the list below, then log the letter again with the right date. Logging
        the same letter again without undoing does nothing, because those leads already have it.
      </p>

      {preview && (
        <div className="border border-primary/40 bg-primary/5 rounded-md p-3 space-y-2 text-sm">
          <p>
            Would add <b>{preview.counts.create}</b>, update <b>{preview.counts.update}</b>, skip{" "}
            <b>{preview.counts.skip}</b>
            {preview.notOnList ? ` (${preview.notOnList} of the skips weren't on that letter's list)` : ""}.
          </p>
          {buckets
            .filter(([, names]) => names.length > 0)
            .map(([label, names, n]) => (
              <details key={label}>
                <summary className="cursor-pointer text-muted-foreground">
                  {label}: {names.slice(0, 3).join(", ")}
                  {n > 3 ? `, and ${n - 3} more` : ""}
                </summary>
                <ul className="text-xs text-muted-foreground list-disc pl-5 mt-1 max-h-48 overflow-y-auto">
                  {names.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                  {n > names.length && <li>...and {n - names.length} more</li>}
                </ul>
              </details>
            ))}
          {preview.counts.create + preview.counts.update > 0 ? (
            <div className="flex flex-wrap gap-2 items-center pt-1">
              <button
                className="px-3 py-2 text-sm bg-primary text-primary-foreground rounded-md disabled:opacity-50 flex items-center gap-2"
                disabled={!!busy}
                onClick={apply}
              >
                {spin("apply")}
                {confirmQuestion(preview)}
              </button>
              <button className={btn} disabled={!!busy} onClick={() => setPreview(null)}>
                Cancel
              </button>
            </div>
          ) : (
            <p className="text-muted-foreground">
              Nothing to do.
              {preview.body.letter
                ? " If this letter was logged with the wrong date, undo that batch below and log it again."
                : ""}
            </p>
          )}
        </div>
      )}
      {msg && <p className="text-sm">{msg}</p>}

      {runs && runs.length > 0 && (
        <div className="border-t border-border pt-3 space-y-2">
          <p className="text-sm font-medium">Recent runs</p>
          <ul className="space-y-2">
            {runs.map((r) => (
              <li key={r.id} className="text-sm flex flex-wrap items-center gap-2">
                <span className="flex-1 min-w-[14rem]">
                  {runLabel(r)}
                  <span className="text-xs text-muted-foreground">
                    {" "}
                    · {r.at ? new Date(r.at).toLocaleString() : ""}
                    {r.by ? ` · ${r.by}` : ""}
                    {r.undoneAt ? ` · undone ${new Date(r.undoneAt).toLocaleString()}` : ""}
                  </span>
                </span>
                {!r.undoneAt && r.status === "applied" && r.counts.create + r.counts.update > 0 && (
                  <button className={btn} disabled={!!busy} onClick={() => undo(r)}>
                    {spin(`undo-${r.id}`)}
                    Undo this batch
                  </button>
                )}
                {undoNote?.id === r.id && (
                  <div className="basis-full text-xs space-y-1">
                    <p>{undoNote.text}</p>
                    {undoNote.skipped.length > 0 && (
                      <ul className="list-disc pl-5 text-muted-foreground max-h-40 overflow-y-auto">
                        {undoNote.skipped.map((x) => (
                          <li key={x}>{x}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/**
 * Filters with a count each. On a phone they sit in one row that scrolls
 * sideways (bleeding to the screen edges) instead of wrapping into four rows
 * of bubbles; the chosen one is scrolled into view. From the small breakpoint
 * up they wrap as before.
 */
function FilterChips({
  chips,
  active,
  onPick,
}: {
  chips: Array<{ key: Filter; label: string; n: number }>;
  active: Filter;
  onPick: (f: Filter) => void;
}) {
  const activeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [active]);
  return (
    <div
      role="tablist"
      aria-label="Lead filters"
      className="flex gap-1.5 overflow-x-auto -mx-4 px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:flex-wrap sm:overflow-visible sm:mx-0 sm:px-0 sm:pb-0"
    >
      {chips.map((c) => {
        const on = active === c.key;
        return (
          <button
            key={c.key}
            ref={on ? activeRef : undefined}
            role="tab"
            aria-selected={on}
            onClick={() => onPick(c.key)}
            className={`shrink-0 flex items-center gap-1.5 pl-3 pr-1.5 py-1.5 ${tap} rounded-full text-sm border transition-colors ${
              on
                ? "bg-primary text-primary-foreground border-primary"
                : c.n === 0
                  ? "border-border text-muted-foreground/60 hover:text-foreground hover:bg-muted"
                  : "border-border text-muted-foreground hover:text-foreground hover:bg-muted"
            }`}
          >
            {c.label}
            <span
              className={`min-w-[1.5rem] px-1.5 py-0.5 rounded-full text-xs tabular-nums text-center ${
                on ? "bg-primary-foreground/20" : "bg-muted"
              }`}
            >
              {c.n}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function QuoteButton({ lead }: { lead: Lead }) {
  const { getIdToken } = useAuth();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const today = useToday();
  const q = lead.quote;
  const many = (lead.quoteCount || 0) > 1;
  const qStatus = statusOn(q, today); // "expired" once past its good-through day
  const label = many
    ? `${lead.quoteCount} quotes · ${qStatus || "draft"}`
    : q && q.version
      ? `Quote · ${q.total ? `$${Math.round(q.total).toLocaleString()}` : ""} · ${qStatus}`
      : lead.quoteId
        ? "Open quote"
        : "Make a quote";
  const go = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setBusy(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error("no token");
      const { quoteId } = await ensureQuoteForLead(lead.id, token);
      router.push(`/admin/quotes/${quoteId}`);
    } catch {
      setBusy(false);
      alert("Couldn't open the quote. Try again.");
    }
  };
  if (lead.stage === "not_a_lead") return null;
  return (
    <button
      onClick={go}
      disabled={busy}
      className={`text-sm sm:text-xs px-2.5 py-1 ${tap} max-w-full rounded-md border flex items-center gap-1 capitalize ${
        q?.status === "accepted"
          ? "border-accent text-accent"
          : q?.version
            ? "border-primary text-primary"
            : "border-border text-muted-foreground hover:text-foreground"
      }`}
    >
      {busy ? <Loader2 className="h-3 w-3 animate-spin shrink-0" /> : <FileText className="h-3 w-3 shrink-0" />}
      <span className="truncate">{label}</span>
    </button>
  );
}

function CloseOut({ lead, onSave }: { lead: Lead; onSave: SaveFn }) {
  const [mode, setMode] = useState<"" | "no" | "not">("");
  const chip = `px-3 py-1 ${tap} rounded-full text-sm sm:text-xs border border-border hover:bg-muted`;
  if (lead.stage === "not_a_lead" || lead.stage === "lost") {
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <span>
          {lead.stage === "not_a_lead"
            ? `Marked not a lead${lead.disqualifyReason ? ` (${DISQUALIFY_LABELS[lead.disqualifyReason as keyof typeof DISQUALIFY_LABELS] ?? lead.disqualifyReason})` : ""}.`
            : `Said no${lead.objection ? ` (${lead.objection})` : ""}.`}
        </span>
        <button
          onClick={() =>
            // The server picks the stage (the one it was closed from) and
            // puts it on today's list.
            onSave(lead, { reopen: true } as Partial<Lead>, { ts: now(), type: "stage", text: "Reopened" })
          }
          className={`underline ${tap} px-1`}
        >
          Reopen
        </button>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      {mode === "" && (
        <>
          <span className="text-xs text-muted-foreground">Close out:</span>
          <button className={chip} onClick={() => setMode("no")}>Said no</button>
          <button className={chip} onClick={() => setMode("not")}>Not a lead</button>
        </>
      )}
      {mode === "no" && (
        <>
          <span className="text-xs text-muted-foreground">Why?</span>
          {LOST_REASONS.map((r) => (
            <button
              key={r}
              className={chip}
              onClick={() =>
                onSave(
                  lead,
                  { stage: "lost", objection: r, nextAction: "", nextActionAt: "" },
                  { ts: now(), type: "stage", text: `Said no: ${r}` }
                )
              }
            >
              {r}
            </button>
          ))}
          <button className={`text-sm sm:text-xs underline text-muted-foreground ${tap} px-1`} onClick={() => setMode("")}>Cancel</button>
        </>
      )}
      {mode === "not" && (
        <>
          <span className="text-xs text-muted-foreground">Why?</span>
          {DISQUALIFY_REASONS.map((r) => (
            <button
              key={r}
              className={chip}
              onClick={() =>
                onSave(
                  lead,
                  { stage: "not_a_lead", disqualifyReason: r, disqualifiedAt: now(), nextAction: "", nextActionAt: "" },
                  { ts: now(), type: "stage", text: `Not a lead: ${DISQUALIFY_LABELS[r]}` }
                )
              }
            >
              {DISQUALIFY_LABELS[r]}
            </button>
          ))}
          <button className={`text-sm sm:text-xs underline text-muted-foreground ${tap} px-1`} onClick={() => setMode("")}>Cancel</button>
        </>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <label className="text-xs font-medium text-muted-foreground">{label}</label>
      {children}
    </div>
  );
}

function AddLeadForm({
  onDone,
  onOpenLead,
  accounts,
}: {
  onDone: () => void;
  onOpenLead: (id: string) => void;
  accounts: Lead[];
}) {
  const { getIdToken } = useAuth();
  // A contractor account calling with new work: the new lead is a job under them.
  const [accountId, setAccountId] = useState("");
  const account = accounts.find((a) => a.id === accountId);
  // The account list can get long: type to find one.
  const [accountQ, setAccountQ] = useState("");
  const accountHits = useMemo(() => {
    const t = accountQ.trim().toLowerCase();
    if (!t) return [];
    return accounts
      .filter((a) => [a.name, a.contactName, a.phone, a.email].some((x) => (x || "").toLowerCase().includes(t)))
      .slice(0, 30);
  }, [accounts, accountQ]);
  const [f, setF] = useState({
    name: "",
    phone: "",
    email: "",
    address: "",
    serviceType: "",
    source: "phone",
    notes: "",
  });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const [dupe, setDupe] = useState<{ id: string; name: string } | null>(null);

  const submit = async (e: React.FormEvent | null, allowDuplicate = false) => {
    e?.preventDefault();
    setSaving(true);
    setErr("");
    setDupe(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error("Session expired, sign in again");
      const r = await createLead(
        account
          ? {
              ...f,
              name: f.name.trim() || `${account.name}: ${f.address.trim() || "new job"}`,
              phone: f.phone || account.phone || "",
              email: f.email || account.email || "",
              contactName: account.contactName || "",
              parentLeadId: account.id,
            }
          : f,
        token,
        { allowDuplicate }
      );
      if (!r.ok) {
        setErr(r.error);
        if (r.duplicateOf) setDupe(r.duplicateOf);
        return;
      }
      onDone();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't add the lead");
    } finally {
      setSaving(false);
    }
  };

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF((p) => ({ ...p, [k]: e.target.value }));

  return (
    <form onSubmit={submit} className="bg-card border border-border rounded-lg p-4 space-y-3">
      {accounts.length > 0 && (
        <div className="block text-sm">
          <span className="text-muted-foreground">Is this new work from a contractor account?</span>
          {account ? (
            <div className="mt-1 flex items-center gap-2 rounded-md border border-primary/50 bg-primary/10 px-3 py-2">
              <span className="flex-1">New job for {account.name || "(no name)"}</span>
              <button type="button" onClick={() => setAccountId("")} className="text-xs underline text-muted-foreground">
                Not a contractor
              </button>
            </div>
          ) : (
            <>
              <input
                value={accountQ}
                onChange={(e) => setAccountQ(e.target.value)}
                placeholder="Search contractors (leave empty for a new lead)"
                aria-label="Contractor account"
                className={`${inputCls} mt-1`}
              />
              {accountQ.trim() && (
                <div className="mt-1 max-h-48 overflow-y-auto rounded-md border border-border divide-y divide-border">
                  {accountHits.length === 0 && <p className="px-3 py-2 text-muted-foreground">No contractor matches.</p>}
                  {accountHits.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => {
                        setAccountId(a.id);
                        setAccountQ("");
                      }}
                      className="w-full text-left px-3 py-2 hover:bg-muted"
                    >
                      {a.name || "(no name)"}
                      {a.contactName ? <span className="text-muted-foreground"> · {a.contactName}</span> : null}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}
      <div className="grid sm:grid-cols-3 gap-3">
        <input
          required={!account}
          value={f.name}
          onChange={set("name")}
          placeholder={account ? `Job name (default: ${account.name}: address)` : "Name *"}
          className={inputCls}
        />
        <input type="tel" value={f.phone} onChange={set("phone")} placeholder="Phone" className={inputCls} />
        <input type="email" value={f.email} onChange={set("email")} placeholder="Email" className={inputCls} />
        <input value={f.address} onChange={set("address")} placeholder="Address" className={inputCls} />
        <input value={f.serviceType} onChange={set("serviceType")} placeholder="What they want (water, power, fiber...)" className={inputCls} />
        <select value={f.source} onChange={set("source")} className={inputCls}>
          {LEAD_SOURCES.map((s) => (
            <option key={s} value={s}>
              {SOURCE_LABELS[s]}
            </option>
          ))}
        </select>
      </div>
      <textarea rows={2} value={f.notes} onChange={set("notes")} placeholder="Notes" className={`${inputCls} resize-none`} />
      {err && <p className="text-sm text-destructive">{err}</p>}
      {dupe && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <button type="button" onClick={() => onOpenLead(dupe.id)} className={`underline text-primary ${tap}`}>
            Open {dupe.name || "that lead"}
          </button>
          {accounts.some((a) => a.id === dupe.id) && (
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setAccountId(dupe.id);
                setDupe(null);
                setErr("They're a contractor account: pick the job details and tap Add to file it under them.");
              }}
              className={`px-3 py-1.5 ${tap} border border-primary text-primary rounded-md`}
            >
              Make it a new job for {dupe.name}
            </button>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={() => submit(null, true)}
            className={`px-3 py-1.5 ${tap} border border-border rounded-md hover:bg-muted`}
          >
            Add anyway
          </button>
        </div>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={saving} className={`px-4 py-2 ${tap} text-sm bg-primary text-primary-foreground rounded-md disabled:opacity-50 flex items-center gap-2`}>
          {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          Add
        </button>
        <button type="button" onClick={onDone} className={`px-4 py-2 ${tap} text-sm border border-border rounded-md hover:bg-muted`}>
          Cancel
        </button>
      </div>
    </form>
  );
}
