import { NextResponse } from "next/server";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { scanKeyMatches, secretMatches } from "@/lib/bid-feed-auth";
import { initializeAdminApp } from "@/services/firebase-admin";
import { loadReps, sendDayReport } from "@/services/notifications";
import { cronAuthorized, DIGEST_LEASE_MS } from "@/lib/sales-alerts";
import { buildDayReport, dayReportEmail } from "@/lib/day-report";
import { todayISO, type Lead } from "@/lib/leads";
import type { QuoteRequest } from "@/lib/types";

// The 3 PM check: a weekday email to Bill only (bill@fibernorth.com) with
// what the team did on leads today, what is still due or overdue, who is
// waiting on a reply, and the quotes to resend or close.
//
// Same auth as the morning list (src/app/api/cron/morning): CRON_SECRET as a
// Bearer token, Vercel's cron call, or the Bid feed key in x-bids-secret so a
// scheduled task can run it. Production isn't on Vercel: something has to
// call this at 3 PM Detroit time on weekdays.
//
// Once a day: integrationStatus/afternoonReport holds the day it was sent;
// a repeat call sends nothing. ?preview=1 returns the report and the email
// without sending.

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const LEAD_FIELDS = [
  "name",
  "stage",
  "nextAction",
  "nextActionAt",
  "nextActionAuto",
  "lastContactAt",
  "contactEveryDays",
  "appointmentAt",
  "jobDoneAt",
  "jobScheduledAt",
  "paidAt",
  "isAccount",
  "private",
  "owner",
  "quote",
  "quoteId",
  "externalId",
  "activity",
] as const;

async function bidFeedKeyMatches(store: Firestore, given: string): Promise<boolean> {
  if (scanKeyMatches(given)) return true;
  const expected = String((await store.collection("integrationSecrets").doc("bidFeed").get()).data()?.secret || "");
  return secretMatches(given, expected);
}

export async function GET(request: Request) {
  const ok = cronAuthorized(
    {
      authorization: request.headers.get("authorization"),
      vercelCron: request.headers.get("x-vercel-cron"),
      userAgent: request.headers.get("user-agent"),
    },
    process.env.CRON_SECRET
  );
  const store = getFirestore(initializeAdminApp());
  const bidKey = request.headers.get("x-bids-secret") || "";
  const bidOk = bidKey ? await bidFeedKeyMatches(store, bidKey) : false;
  if (!ok && !bidOk) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const today = todayISO();
  const preview = new URL(request.url).searchParams.get("preview") === "1";

  const load = async () => {
    const [leadSnap, quoteSnap, reps] = await Promise.all([
      store.collection("leads").select(...LEAD_FIELDS).get(),
      store.collection("quoteRequests").where("estimateStatus", "in", ["draft", "sent", "viewed"]).get(),
      loadReps(),
    ]);
    const leads = leadSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Lead, "id">) }) as Lead);
    const quotes = quoteSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<QuoteRequest, "id">) }) as QuoteRequest);
    const names = Object.fromEntries(reps.filter((r) => r.name).map((r) => [r.email, r.name.split(/\s+/)[0]]));
    return buildDayReport(leads, quotes, today, names);
  };

  if (preview) {
    const report = await load();
    return NextResponse.json({ ok: true, preview: true, today, counts: counts(report), email: dayReportEmail(report) });
  }

  const ref = store.collection("integrationStatus").doc("afternoonReport");
  const nowIso = new Date().toISOString();
  const send = await store.runTransaction(async (tx) => {
    const d = (await tx.get(ref)).data() as { day?: string; state?: string; claimedAt?: string } | undefined;
    if (d?.day === today && d.state === "done") return false;
    // Another run is sending right now (unless it died over the lease).
    if (d?.day === today && d.state === "sending" && Date.now() - Date.parse(d.claimedAt || "") < DIGEST_LEASE_MS) return false;
    tx.set(ref, { day: today, state: "sending", claimedAt: nowIso }, { merge: true });
    return true;
  });
  if (!send) return NextResponse.json({ ok: true, skipped: "Already sent today" });

  try {
    const report = await load();
    const sent = await sendDayReport(dayReportEmail(report));
    await ref.set(
      { state: sent ? "done" : "failed", finishedAt: new Date().toISOString(), counts: counts(report) },
      { merge: true }
    );
    return NextResponse.json({ ok: sent, counts: counts(report) }, { status: sent ? 200 : 502 });
  } catch (err) {
    console.error("3 PM check failed:", err);
    await ref.set({ state: "failed", error: err instanceof Error ? err.message : String(err), errorAt: new Date().toISOString() }, { merge: true }).catch(() => {});
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

function counts(r: ReturnType<typeof buildDayReport>) {
  return {
    worked: r.people.map((p) => ({ name: p.name, leads: p.leads.length })),
    due: r.due.length,
    waiting: r.due.filter((d) => d.waiting).length,
    staleQuotes: r.stale.length,
  };
}
