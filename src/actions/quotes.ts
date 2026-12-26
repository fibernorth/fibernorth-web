"use server";

import { randomBytes } from "crypto";
import { FieldValue, getFirestore, type Firestore } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";
import { initializeAdminApp } from "@/services/firebase-admin";
import { verifyOwnerCaller, verifyServerActionCaller, type ServerActionCaller } from "@/lib/server-action-auth";
import {
  acceptedSaleTotal,
  computeLineTotals,
  customerContentKey,
  DEFAULT_VALID_DAYS,
  defaultScope,
  expiresAtFor,
  leadQuoteRollup,
  money,
  proposalLines,
  proposalUrl,
  PROPOSAL_COPY_VERSION,
  STANDARD_TERMS,
  workContentKey,
} from "@/lib/proposal";
import { isExpired, leadQuoteFields, leadQuotePatch, readLeadQuotes } from "@/lib/proposal-server";
import { addBusinessDays, contactPatch, todayISO, type Lead, type LeadActivity } from "@/lib/leads";
import { canReplaceNextAction, nextCadenceStep } from "@/lib/cadence";
import { enforceAdminEmailLimit } from "@/lib/rate-limit";
import type { MapAnnotation, Proposal, QuoteLine, QuoteRequest } from "@/lib/types";
import { sendApprovalRequestNotice, sendProposalEmail, sendSubmitterNotice } from "@/services/notifications";
import { submitterTo } from "@/lib/sales-alerts";
import { billPhoneFor } from "@/lib/bill-phone";
import { diffFields, writeAudit } from "@/services/audit";
import { loadApprovalSettings } from "@/services/approvals";
import { approvalReason, isApprover, type AdminRole, type ApprovalSettings } from "@/lib/roles";
import { trashId, trashRecord } from "@/services/trash";
import { loadPricing } from "@/services/pricing";
import { approvalReasonFor } from "@/lib/quote-rules";
import { leadFromWebsiteQuote } from "@/lib/lead-import";
import { canCloseOption, cleanOptionLabel, nextOptionLabel, optionCopyOf, optionsReopenedByUndo } from "@/lib/quote-options";

function db(): Firestore {
  return getFirestore(initializeAdminApp());
}

/** The person to name on a history line. */
function byOf(caller: ServerActionCaller): string {
  return (caller.email || caller.uid).toLowerCase();
}

const EARLY_STAGES = ["new", "attempted", "contacted", "walk_scheduled", "walk_done", "nurture"];

/**
 * Open (or create) the quote for a lead. Idempotent: a double tap returns the
 * same quote. Keeps lead.quoteId and quote.leadId linked both ways.
 */
export async function ensureQuoteForLead(leadId: string, authToken: string): Promise<{ quoteId: string }> {
  const caller = await verifyServerActionCaller(authToken);
  const store = db();
  const leadRef = store.collection("leads").doc(leadId);

  return store.runTransaction(async (tx) => {
    const leadSnap = await tx.get(leadRef);
    if (!leadSnap.exists) throw new Error("Lead not found");
    const lead = leadSnap.data() as Lead;
    const now = new Date().toISOString();

    if (lead.quoteId) {
      const qRef = store.collection("quoteRequests").doc(lead.quoteId);
      const qSnap = await tx.get(qRef);
      if (qSnap.exists) {
        if (!qSnap.get("leadId")) tx.update(qRef, { leadId });
        return { quoteId: lead.quoteId };
      }
    }

    // lead.quoteId is blank or points at a deleted quote. If the lead has
    // other quotes, repair the link to them rather than starting over (and
    // never reset the count to 1).
    const others = await readLeadQuotes(tx, store, leadId);
    if (others.length) {
      const r = leadQuoteRollup(others, todayISO());
      tx.update(leadRef, { ...leadQuotePatch(r), updatedAt: now });
      return { quoteId: r.quoteId };
    }

    const qRef = store.collection("quoteRequests").doc();
    const doc = quoteDocForLead(lead, leadId, now, {}, true);
    tx.set(qRef, doc);
    const activity: LeadActivity = { ts: now, type: "system", text: "Quote started", by: byOf(caller) };
    tx.update(leadRef, {
      ...leadQuotePatch(leadQuoteRollup([{ id: qRef.id, ...doc }], todayISO())),
      activity: FieldValue.arrayUnion(activity),
      touched: true,
      updatedAt: now,
    });
    return { quoteId: qRef.id };
  });
}

/** A fresh quote carrying the lead's contact details, at the given job site. */
function quoteDocForLead(
  lead: Lead,
  leadId: string,
  now: string,
  site: { address?: string; serviceType?: string; description?: string } = {},
  /** The lead's first quote: bring over the map and photos from the website form. */
  withDrawing = false
): Omit<QuoteRequest, "id"> {
  const drawing = withDrawing && lead.siteDrawing ? lead.siteDrawing : null;
  const leadText = lead.sourceNotes || lead.siteDetails || lead.notes || "";
  const photos = withDrawing && Array.isArray(lead.sitePhotos) ? lead.sitePhotos.filter((u) => typeof u === "string" && u) : [];
  return {
    name: lead.name || "",
    phone: lead.phone || "",
    email: lead.email || "",
    address: site.address ?? (lead.address || ""),
    serviceType: site.serviceType ?? (lead.serviceType || ""),
    // A later site's quote starts blank; the first one carries what they told us.
    description: withDrawing && !site.description ? leadText : site.description ?? leadText,
    urgency: "flexible",
    mapAnnotation: drawing,
    mapImageUrl: "",
    propertyPhotos: photos,
    howHeard: lead.source ? String(lead.source) : "",
    status: "contacted",
    notes: "",
    leadId,
    ...(lead.private === true ? { leadPrivate: true } : {}),
    origin: "lead",
    estimateStatus: "draft",
    version: 0,
    createdAt: now,
    updatedAt: now,
  };
}

export interface NewSiteQuoteInput {
  address: string;
  serviceType?: string;
  description?: string;
}

/**
 * Another quote on the same lead, at another job site. A contractor sends
 * one address after another; each gets its own map, its own push to Bore-ON
 * and its own proposal link, while Won/Lost stays on the one lead. The lead's
 * badge is worked out from all its quotes (leadQuoteRollup): a quote that is
 * out with the customer, or accepted, keeps the badge over the new draft.
 */
export async function createQuoteForLead(
  leadId: string,
  input: NewSiteQuoteInput,
  authToken: string
): Promise<{ quoteId: string }> {
  const caller = await verifyServerActionCaller(authToken);
  const address = input.address.trim().slice(0, 300);
  if (!address) throw new Error("Give the job site an address.");
  const store = db();
  const leadRef = store.collection("leads").doc(leadId);

  return store.runTransaction(async (tx) => {
    const leadSnap = await tx.get(leadRef);
    if (!leadSnap.exists) throw new Error("Lead not found");
    const lead = leadSnap.data() as Lead;
    const now = new Date().toISOString();
    const quotes = await readLeadQuotes(tx, store, leadId, lead.quoteId);

    const qRef = store.collection("quoteRequests").doc();
    const doc = quoteDocForLead(lead, leadId, now, {
      address,
      serviceType: (input.serviceType || "").trim().slice(0, 100) || lead.serviceType || "",
      description: (input.description || "").trim().slice(0, 2000),
    }, quotes.length === 0);
    tx.set(qRef, doc);
    const activity: LeadActivity = { ts: now, type: "system", text: `Quote started for ${address}`, by: byOf(caller) };
    tx.update(leadRef, {
      ...leadQuotePatch(leadQuoteFields(quotes, { [qRef.id]: { id: qRef.id, ...doc } }, todayISO())),
      activity: FieldValue.arrayUnion(activity),
      touched: true,
      updatedAt: now,
    });
    return { quoteId: qRef.id };
  });
}

/**
 * Another option on the same quote: a copy of this quote (site, drawing,
 * lines and price) as a new draft, so a different way of doing the job can
 * be priced side by side. Both quotes join one option group; the first is
 * labeled "Option A" if it has no label yet, the copy gets the next letter.
 * Each option is sent with its own link, and accepting one closes the rest
 * (src/app/api/proposals/[token]/respond).
 */
export async function addQuoteOption(
  quoteId: string,
  authToken: string,
  label?: string
): Promise<{ quoteId: string; label: string }> {
  const caller = await verifyServerActionCaller(authToken);
  const store = db();
  const srcRef = store.collection("quoteRequests").doc(quoteId);

  return store.runTransaction(async (tx) => {
    const srcSnap = await tx.get(srcRef);
    if (!srcSnap.exists) throw new Error("Quote not found");
    const src = { id: srcSnap.id, ...(srcSnap.data() as Omit<QuoteRequest, "id">) } as QuoteRequest;
    const leadId = src.leadId || "";
    const leadRef = leadId ? store.collection("leads").doc(leadId) : null;
    const leadSnap = leadRef ? await tx.get(leadRef) : null;
    const lead = leadSnap?.exists ? (leadSnap.data() as Lead) : null;
    const leadQuotes = lead ? await readLeadQuotes(tx, store, leadId, lead.quoteId) : [];
    const group = src.optionGroup || src.id;
    const inGroup = src.optionGroup
      ? (leadId ? leadQuotes : [src]).filter((q) => (q as QuoteRequest).optionGroup === group || q.id === src.id)
      : [src];
    if (inGroup.length >= 6) throw new Error("That's six options already. Delete one before adding another.");

    const now = new Date().toISOString();
    const srcLabel = cleanOptionLabel(src.optionLabel) || (src.optionGroup ? "" : "Option A");
    const labels = inGroup.map((q) => (q.id === src.id ? srcLabel : (q as QuoteRequest).optionLabel));
    const newLabel = cleanOptionLabel(label) || nextOptionLabel(labels);

    const qRef = store.collection("quoteRequests").doc();
    const doc: Omit<QuoteRequest, "id"> = {
      ...(optionCopyOf(src) as Omit<QuoteRequest, "id">),
      status: "contacted",
      notes: "",
      origin: src.origin === "website" ? "lead" : src.origin || "lead",
      estimateStatus: "draft",
      version: 0,
      optionGroup: group,
      optionLabel: newLabel,
      contentChangedAt: now,
      createdAt: now,
      updatedAt: now,
    };
    tx.set(qRef, doc);
    if (!src.optionGroup || src.optionLabel !== srcLabel) {
      tx.update(srcRef, { optionGroup: group, optionLabel: srcLabel, updatedAt: now });
    }
    if (leadRef && lead) {
      const act: LeadActivity = {
        ts: now,
        type: "system",
        text: `${newLabel} started from ${srcLabel || "the quote"}${src.address ? ` (${src.address})` : ""}`,
        by: byOf(caller),
      };
      tx.update(leadRef, {
        ...leadQuotePatch(
          leadQuoteFields(
            leadQuotes,
            { [src.id]: { ...src, optionGroup: group, optionLabel: srcLabel }, [qRef.id]: { id: qRef.id, ...doc } },
            todayISO()
          )
        ),
        activity: FieldValue.arrayUnion(act),
        touched: true,
        updatedAt: now,
      });
    }
    return { quoteId: qRef.id, label: newLabel };
  });
}

/**
 * Rename an option ("Option B: 2 in conduit"). The customer sees the new
 * name on the next send; a link already sent keeps the name it went with.
 */
export async function renameQuoteOption(quoteId: string, label: string, authToken: string): Promise<{ label: string }> {
  await verifyServerActionCaller(authToken);
  const clean = cleanOptionLabel(label);
  if (!clean) throw new Error("Give the option a name.");
  const ref = db().collection("quoteRequests").doc(quoteId);
  const snap = await ref.get();
  if (!snap.exists) throw new Error("Quote not found");
  if (!snap.get("optionGroup")) throw new Error("This quote has no options. Add one first.");
  await ref.update({ optionLabel: clean, updatedAt: new Date().toISOString() });
  return { label: clean };
}

/**
 * Close one option (the customer went with another, or doesn't want it).
 * Options stay open side by side until the office does this: some are "or"
 * (pick one), some are "and" (approve several). Its link then says it is
 * closed and can't be accepted. Reopen puts it back as it was.
 */
export async function closeQuoteOption(quoteId: string, authToken: string): Promise<{ ok: true }> {
  return setOptionClosed(quoteId, true, authToken);
}

export async function reopenQuoteOption(quoteId: string, authToken: string): Promise<{ ok: true }> {
  return setOptionClosed(quoteId, false, authToken);
}

/**
 * How a quote's options relate: "pick" (the customer picks one; accepting
 * one closes the others) or "add" (add-ons: several can be accepted). Set
 * on every option in the group. Links already sent keep the wording they
 * went with until they're sent again.
 */
export async function setOptionMode(quoteId: string, mode: "pick" | "add", authToken: string): Promise<{ ok: true }> {
  const caller = await verifyServerActionCaller(authToken);
  if (mode !== "pick" && mode !== "add") throw new Error("Pick one or add-ons.");
  const store = db();
  const snap = await store.collection("quoteRequests").doc(quoteId).get();
  if (!snap.exists) throw new Error("Quote not found");
  const quote = { id: snap.id, ...(snap.data() as Omit<QuoteRequest, "id">) } as QuoteRequest;
  if (!quote.optionGroup) throw new Error("This quote has no options.");
  const group = quote.leadId
    ? (await store.collection("quoteRequests").where("leadId", "==", quote.leadId).get()).docs.filter(
        (d) => d.get("optionGroup") === quote.optionGroup
      )
    : [snap];
  const now = new Date().toISOString();
  const batch = store.batch();
  for (const d of group) batch.update(d.ref, { optionMode: mode, updatedAt: now });
  if (quote.leadId) {
    const act: LeadActivity = {
      ts: now,
      type: "system",
      text: mode === "pick" ? "Options set to pick one: accepting one closes the others" : "Options set to add-ons: the customer can accept several",
      by: byOf(caller),
    };
    batch.update(store.collection("leads").doc(quote.leadId), { activity: FieldValue.arrayUnion(act), updatedAt: now });
  }
  await batch.commit();
  return { ok: true };
}

async function setOptionClosed(quoteId: string, close: boolean, authToken: string): Promise<{ ok: true }> {
  const caller = await verifyServerActionCaller(authToken);
  const store = db();
  const qRef = store.collection("quoteRequests").doc(quoteId);
  await store.runTransaction(async (tx) => {
    const qSnap = await tx.get(qRef);
    if (!qSnap.exists) throw new Error("Quote not found");
    const quote = { id: qSnap.id, ...(qSnap.data() as Omit<QuoteRequest, "id">) } as QuoteRequest;
    if (!quote.optionGroup) throw new Error("Only an option can be closed here.");
    if (close && !canCloseOption(quote)) {
      throw new Error(quote.estimateStatus === "accepted" ? "The customer accepted this option. Undo the acceptance first." : "Already closed.");
    }
    if (!close && !quote.optionClosedAt) throw new Error("This option isn't closed.");
    const pRef = quote.proposalId ? store.collection("proposals").doc(quote.proposalId) : null;
    const pSnap = pRef ? await tx.get(pRef) : null;
    const leadRef = quote.leadId ? store.collection("leads").doc(quote.leadId) : null;
    const leadSnap = leadRef ? await tx.get(leadRef) : null;
    const lead = leadSnap?.exists ? (leadSnap.data() as Lead) : null;
    const leadQuotes = lead ? await readLeadQuotes(tx, store, quote.leadId!, lead.quoteId) : [];

    const now = new Date().toISOString();
    const by = byOf(caller);
    const label = cleanOptionLabel(quote.optionLabel) || "Option";
    let next: QuoteRequest;
    if (close) {
      const patch = {
        statusBeforeClose: quote.estimateStatus || ("draft" as const),
        estimateStatus: "declined" as const,
        optionClosedAt: now,
        optionClosedBy: by,
        updatedAt: now,
      };
      tx.update(qRef, patch);
      next = { ...quote, ...patch };
      const ps = pSnap?.exists ? String(pSnap.get("status")) : "";
      if (pRef && ["sent", "viewed", "declined"].includes(ps)) {
        tx.update(pRef, { statusBeforeClose: ps, status: "declined", closedAt: now });
      }
    } else {
      const back = quote.statusBeforeClose || "sent";
      tx.update(qRef, {
        estimateStatus: back,
        optionClosedAt: FieldValue.delete(),
        optionClosedBy: FieldValue.delete(),
        optionClosedFor: FieldValue.delete(),
        statusBeforeClose: FieldValue.delete(),
        updatedAt: now,
      });
      next = { ...quote, estimateStatus: back, optionClosedAt: undefined, optionClosedBy: undefined, optionClosedFor: undefined };
      if (pRef && pSnap?.exists && pSnap.get("closedAt")) {
        tx.update(pRef, {
          status: pSnap.get("statusBeforeClose") || "sent",
          closedAt: FieldValue.delete(),
          statusBeforeClose: FieldValue.delete(),
        });
      }
    }
    if (leadRef && lead) {
      const act: LeadActivity = { ts: now, type: "quote", text: `${label} ${close ? "closed" : "reopened"}`, by };
      tx.update(leadRef, {
        ...leadQuotePatch(leadQuoteFields(leadQuotes, { [quote.id]: next }, todayISO())),
        activity: FieldValue.arrayUnion(act),
        touched: true,
        updatedAt: now,
      });
    }
  });
  return { ok: true };
}

/**
 * The address found on the quote's map, kept where people look for it. A
 * lead from the ad sheet arrives with no address; the estimator finds it on
 * the map while quoting. Fills the quote's and the lead's address only when
 * they are blank, so a hand-typed one is never overwritten.
 */
export async function syncQuoteAddress(quoteId: string, address: string, authToken: string): Promise<void> {
  await verifyServerActionCaller(authToken);
  const clean = address.trim().slice(0, 400);
  if (!clean) return;
  const store = db();
  const qRef = store.collection("quoteRequests").doc(quoteId);
  const qSnap = await qRef.get();
  if (!qSnap.exists) return;
  const quote = qSnap.data() as Omit<QuoteRequest, "id">;
  const now = new Date().toISOString();
  const batch = store.batch();
  if (!quote.address) batch.update(qRef, { address: clean, updatedAt: now });
  if (quote.leadId) {
    const leadRef = store.collection("leads").doc(quote.leadId);
    const leadSnap = await leadRef.get();
    if (leadSnap.exists && !leadSnap.get("address")) batch.update(leadRef, { address: clean, updatedAt: now });
  }
  await batch.commit();
}

export interface SendProposalInput {
  to: string;
  message: string;
  scopeText: string;
  validDays: number;
  sendEmail: boolean;
}

export interface SendProposalResult {
  url: string;
  version: number;
  emailed: boolean;
  emailError?: string;
  /** It went to the approval queue instead of the customer. */
  submitted?: boolean;
}

/** The caller's role, for callers built before roles existed (tests). */
function roleOfCaller(caller: ServerActionCaller): AdminRole {
  return caller.role ?? (caller.owner ? "owner" : "staff");
}

/**
 * Send the quote, or (a sales account, when approvalReason says so) submit
 * it to the approval queue instead: nothing goes to the customer until an
 * approver presses Approve & send. Approvers' own quotes go at once.
 */
export async function sendProposal(
  quoteId: string,
  input: SendProposalInput,
  authToken: string
): Promise<SendProposalResult> {
  const caller = await verifyServerActionCaller(authToken);
  const store = db();
  const role = roleOfCaller(caller);
  const settings = await loadApprovalSettings(store);
  const approver = isApprover({ role, email: caller.email }, settings);
  const reasonFor = (q: { needsApprovalReason?: string }) =>
    approvalReason({ role, trainingMode: settings.trainingMode, needsApprovalReason: q.needsApprovalReason, isApprover: approver });
  if (role === "sales") {
    const snap = await store.collection("quoteRequests").doc(quoteId).get();
    if (!snap.exists) throw new Error("Quote not found");
    const reason = reasonFor(snap.data() as QuoteRequest);
    if (reason) return submitForApproval(store, quoteId, input, caller, reason, settings);
  }
  // An approver's plain Send on a waiting quote approves it: the submitter
  // hears it went out, the same as Approve & send.
  const waiting = approver
    ? await store
        .collection("quoteRequests")
        .doc(quoteId)
        .get()
        .then((s) => (s.exists && s.get("approvalStatus") === "pending" ? (s.data() as QuoteRequest) : null))
        .catch(() => null)
    : null;
  const out = await deliverProposal(store, quoteId, input, {
    actor: caller,
    approver,
    sentBy: caller.email || caller.uid,
    senderEmail: caller.email || undefined,
    // Re-checked inside the send, in case the price rules flagged it meanwhile.
    recheck: role === "sales" ? reasonFor : undefined,
  });
  if (waiting) await tellSubmitterApproved(store, quoteId, waiting, caller, out);
  return out;
}

interface DeliverOpts {
  /** Who pressed the button (rate limit, history line). */
  actor: ServerActionCaller;
  /** The actor may approve: a pending quote they send counts as approved. */
  approver: boolean;
  /** Recorded on the proposal (the sales account, for an approved quote). */
  sentBy: string;
  /** Gets a copy of the customer's email. */
  senderEmail?: string;
  /** Set by Approve & send. */
  approvedBy?: string;
  /** A reason here refuses the send (it now needs approval). */
  recheck?: (q: QuoteRequest) => string | null;
}

/**
 * Snapshot the saved quote into an immutable proposal, supersede the old
 * version, update the quote and lead, then email the link. Totals are
 * recomputed here; the client's numbers are never trusted.
 */
async function deliverProposal(
  store: Firestore,
  quoteId: string,
  input: SendProposalInput,
  opts: DeliverOpts
): Promise<SendProposalResult> {
  const caller = opts.actor;
  const qRef = store.collection("quoteRequests").doc(quoteId);
  const token = randomBytes(24).toString("base64url");
  const now = new Date();
  const nowIso = now.toISOString();
  const validDays = Math.min(Math.max(Math.round(input.validDays || DEFAULT_VALID_DAYS), 1), 120);
  // Good through the whole last day, Detroit time.
  const expiresAt = expiresAtFor(now, validDays);
  const to = input.to.trim().toLowerCase();
  // Check the email limit before anything is written, so a refusal doesn't
  // leave a half-sent version behind.
  if (input.sendEmail && to) await enforceAdminEmailLimit(caller.uid);

  const result = await store.runTransaction(async (tx) => {
    const qSnap = await tx.get(qRef);
    if (!qSnap.exists) throw new Error("Quote not found");
    const quote = { id: qSnap.id, ...(qSnap.data() as Omit<QuoteRequest, "id">) } as QuoteRequest;
    if (opts.recheck?.(quote)) throw new Error("This quote now needs approval. Press Submit for approval.");
    if (quote.optionClosedAt) throw new Error("This option is closed. Reopen it before sending.");
    // A quote in the approval queue goes out only through an approver.
    if (quote.approvalStatus === "pending" && !opts.approver && !opts.recheck) {
      throw new Error("This quote is waiting for approval. An approver sends it.");
    }

    // $0 lines with a description stay on the customer's copy: work as "Included", materials as "Not included".
    const lines: QuoteLine[] = proposalLines(quote.quoteLines, quote.quotedPrice).map((l) => ({
      description: l.description,
      kind: l.kind,
      qty: Number(l.qty) || 0,
      unitPrice: Number(l.unitPrice) || 0,
    }));
    const totals = computeLineTotals(lines);

    const leadId = quote.leadId || "";
    const leadRef = leadId ? store.collection("leads").doc(leadId) : null;
    const leadSnap = leadRef ? await tx.get(leadRef) : null;
    const leadQuotes = leadSnap?.exists ? await readLeadQuotes(tx, store, leadId, leadSnap.get("quoteId")) : [];

    const oldToken = quote.proposalId || "";
    const oldRef = oldToken ? store.collection("proposals").doc(oldToken) : null;
    const oldSnap = oldRef ? await tx.get(oldRef) : null;
    if (oldSnap?.exists && oldSnap.get("status") === "accepted") {
      throw new Error("This quote was already accepted. Start a new quote for changes.");
    }

    const version = (quote.version || 0) + 1;
    const scopeText = input.scopeText.trim() || defaultScope(quote.serviceType, quote.mapAnnotation?.runFeet);
    const proposal: Proposal = {
      quoteId,
      leadId,
      version,
      status: "sent",
      customer: {
        name: quote.name || "",
        email: to || quote.email || "",
        phone: quote.phone || "",
        address: quote.address || "",
      },
      billPhone: billPhoneFor(leadSnap?.exists ? leadSnap.get("source") : ""),
      scopeText,
      terms: STANDARD_TERMS,
      copyVersion: PROPOSAL_COPY_VERSION,
      lines,
      totals,
      annotation: quote.mapAnnotation ?? null,
      ...(quote.boreOnPlanImageUrl ? { planImageUrl: quote.boreOnPlanImageUrl } : {}),
      ...(quote.optionGroup && cleanOptionLabel(quote.optionLabel) ? { optionLabel: cleanOptionLabel(quote.optionLabel) } : {}),
      ...(quote.optionGroup ? { optionMode: quote.optionMode === "add" ? ("add" as const) : ("pick" as const) } : {}),
      sentAt: nowIso,
      sentBy: opts.sentBy,
      ...(opts.approvedBy ? { approvedBy: opts.approvedBy } : {}),
      sentTo: to,
      expiresAt,
      viewCount: 0,
    };
    tx.set(store.collection("proposals").doc(token), proposal);
    if (oldSnap?.exists) tx.update(oldRef!, { status: "superseded", supersededBy: token });

    tx.update(qRef, {
      estimateStatus: "sent",
      version,
      proposalId: token,
      sentAt: nowIso,
      expiresAt,
      scopeText,
      quotedPrice: totals.total,
      // What the customer got, kept apart from later edits to the draft.
      sentTotal: totals.total,
      sentVersion: version,
      status: "quoted",
      // Opens are counted per version; the new link starts at zero.
      viewCount: 0,
      viewedAt: FieldValue.delete(),
      lastViewedAt: FieldValue.delete(),
      ...approvalFieldsOnSend(quote, opts, nowIso),
      updatedAt: nowIso,
    });

    if (leadRef && leadSnap?.exists) {
      const lead = leadSnap.data() as Lead;
      const act: LeadActivity = {
        ts: nowIso,
        type: "quote",
        text: `${proposal.optionLabel ? `${proposal.optionLabel} ` : ""}Quote v${version} sent${to ? ` to ${to}` : ""}: ${money(totals.total)}${opts.approvedBy ? ` (approved by ${opts.approvedBy})` : ""}`,
        by: byOf(caller),
      };
      const today = todayISO(now);
      const stage = EARLY_STAGES.includes(String(lead.stage)) ? "quoted" : String(lead.stage);
      // The badge from all the lead's quotes, this one as it is now sent.
      const rollup = leadQuoteFields(
        leadQuotes,
        {
          [quoteId]: {
            ...quote,
            estimateStatus: "sent",
            version,
            proposalId: token,
            sentAt: nowIso,
            expiresAt,
            sentTotal: totals.total,
            viewedAt: undefined,
          },
        },
        today
      );
      const badge = rollup.quote ?? { status: "sent", total: totals.total, version, sentAt: nowIso, expiresAt, url: proposalUrl(token) };
      // First step of the quote follow-up schedule (day 2 text), unless Bill
      // has his own next action set for a later day.
      const step = nextCadenceStep({ ...lead, stage, quote: badge, activity: [...(lead.activity || []), act] }, today);
      const next = canReplaceNextAction(lead, today)
        ? step
          ? { nextAction: step.label, nextActionAt: step.date, nextActionAuto: true }
          : { nextAction: "Follow up on quote", nextActionAt: addBusinessDays(today, 3), nextActionAuto: false }
        : {};
      tx.update(leadRef, {
        ...contactPatch(lead, act, today),
        stage,
        ...next,
        ...leadQuotePatch(rollup),
        activity: [...(lead.activity || []), act],
        touched: true,
        updatedAt: nowIso,
      });
    }

    return {
      version,
      customerName: quote.name || "",
      address: quote.address || "",
      total: totals.total,
      scopeText,
      phone: proposal.billPhone,
      optionLabel: proposal.optionLabel,
    };
  });

  const url = proposalUrl(token);
  let emailed = false;
  let emailError: string | undefined;
  if (input.sendEmail && to) {
    const sent = await emailProposal(store, quoteId, {
      senderEmail: opts.senderEmail,
      to,
      customerName: result.customerName,
      address: result.address,
      phone: result.phone,
      optionLabel: result.optionLabel,
      url,
      total: result.total,
      version: result.version,
      message: input.message,
      expiresAt,
    });
    emailed = sent.ok;
    emailError = sent.error;
  }
  return { url, version: result.version, emailed, emailError };
}

/**
 * What a send does to the approval fields. Approved (by the button, or an
 * approver sending a pending quote): approvedBy kept, the queue fields
 * cleared. A sales account sending one that no longer needs approval (a
 * sent-back quote, training mode since turned off): the queue fields cleared.
 */
function approvalFieldsOnSend(quote: QuoteRequest, opts: DeliverOpts, nowIso: string): Record<string, unknown> {
  const approvedBy = opts.approvedBy || (opts.approver && quote.approvalStatus === "pending" ? opts.actor.email || opts.actor.uid : "");
  if (approvedBy) {
    return { approvalStatus: "approved", approvedBy, approvedAt: nowIso, pendingSend: FieldValue.delete(), approvalNote: FieldValue.delete() };
  }
  if (quote.approvalStatus) {
    return {
      approvalStatus: FieldValue.delete(),
      approvalReason: FieldValue.delete(),
      pendingSend: FieldValue.delete(),
      approvalNote: FieldValue.delete(),
    };
  }
  return {};
}

/**
 * Put a sales account's quote in the approval queue: the send as they set
 * it up (address, note, days, email or link only) is kept on the quote,
 * the lead gets a history line, and the approvers are told. Nothing goes to
 * the customer.
 */
async function submitForApproval(
  store: Firestore,
  quoteId: string,
  input: SendProposalInput,
  caller: ServerActionCaller,
  reason: string,
  settings: ApprovalSettings
): Promise<SendProposalResult> {
  const qRef = store.collection("quoteRequests").doc(quoteId);
  const nowIso = new Date().toISOString();
  const by = byOf(caller);
  const pendingSend = {
    to: input.to.trim().toLowerCase().slice(0, 200),
    message: String(input.message || "").slice(0, 4000),
    scopeText: String(input.scopeText || "").slice(0, 4000),
    validDays: Math.min(Math.max(Math.round(input.validDays || DEFAULT_VALID_DAYS), 1), 120),
    sendEmail: input.sendEmail === true,
  };
  const r = await store.runTransaction(async (tx) => {
    const qSnap = await tx.get(qRef);
    if (!qSnap.exists) throw new Error("Quote not found");
    const quote = { id: qSnap.id, ...(qSnap.data() as Omit<QuoteRequest, "id">) } as QuoteRequest;
    if (quote.estimateStatus === "accepted") throw new Error("This quote was already accepted. Start a new quote for changes.");
    const total = computeLineTotals(
      proposalLines(quote.quoteLines, quote.quotedPrice).map((l) => ({
        description: l.description,
        kind: l.kind,
        qty: Number(l.qty) || 0,
        unitPrice: Number(l.unitPrice) || 0,
      }))
    ).total;
    const version = (quote.version || 0) + 1;
    const leadRef = quote.leadId ? store.collection("leads").doc(quote.leadId) : null;
    const leadSnap = leadRef ? await tx.get(leadRef) : null;
    tx.update(qRef, {
      approvalStatus: "pending",
      approvalReason: reason,
      submittedBy: by,
      submittedAt: nowIso,
      pendingSend,
      approvalNote: FieldValue.delete(),
      returnedBy: FieldValue.delete(),
      returnedAt: FieldValue.delete(),
      updatedAt: nowIso,
    });
    if (leadRef && leadSnap?.exists) {
      const act: LeadActivity = { ts: nowIso, type: "system", text: `Quote v${version} submitted for approval: ${money(total)}`, by };
      tx.update(leadRef, { activity: FieldValue.arrayUnion(act), updatedAt: nowIso });
    }
    return { version, total, name: quote.name || "" };
  });
  await sendApprovalRequestNotice({
    customerName: r.name,
    total: r.total,
    quoteId,
    submittedBy: by,
    reason,
    approvers: settings.approvers,
  }).catch((e) => console.error("Approval notice failed:", e));
  return { url: "", version: r.version, emailed: false, submitted: true };
}

/** Approvers only (owners, or on the Settings list, never sales). */
async function verifyApprover(authToken: string): Promise<{ caller: ServerActionCaller; settings: ApprovalSettings; store: Firestore }> {
  const caller = await verifyServerActionCaller(authToken);
  const store = db();
  const settings = await loadApprovalSettings(store);
  if (!isApprover({ role: roleOfCaller(caller), email: caller.email }, settings)) {
    throw new Error("Only an approver can do that.");
  }
  return { caller, settings, store };
}

/**
 * Approve & send: sends the quote exactly as the sales account set it up
 * (or with the approver's changes to the address, note or days), through
 * the same path as any send, recording who approved it.
 */
export async function approveAndSendQuote(
  quoteId: string,
  input: SendProposalInput | null,
  authToken: string
): Promise<SendProposalResult> {
  const { caller, store } = await verifyApprover(authToken);
  const snap = await store.collection("quoteRequests").doc(quoteId).get();
  if (!snap.exists) throw new Error("Quote not found");
  const quote = snap.data() as QuoteRequest;
  if (quote.approvalStatus !== "pending") throw new Error("This quote isn't waiting for approval.");
  const send = input ?? quote.pendingSend;
  if (!send) throw new Error("The submitted send is missing. Use Send instead.");
  const out = await deliverProposal(store, quoteId, send, {
    actor: caller,
    approver: true,
    sentBy: quote.submittedBy || caller.email || caller.uid,
    // The email goes out from the salesperson who submitted it (their own
    // address, name and phone), not the approver; they get the copy too.
    senderEmail: quote.submittedBy && quote.submittedBy.includes("@") ? quote.submittedBy : caller.email || undefined,
    approvedBy: byOf(caller),
  });
  await writeAudit({
    actor: caller,
    action: "quote.approve",
    target: { col: "quoteRequests", id: quoteId },
    before: { approvalStatus: "pending", submittedBy: quote.submittedBy ?? null },
    after: { approvalStatus: "approved", version: out.version },
  }).catch(() => {});
  await tellSubmitterApproved(store, quoteId, quote, caller, out);
  return out;
}

/**
 * An approver sent a quote a salesperson submitted: tell the salesperson it
 * went out (not when the approver submitted it). Never throws.
 */
async function tellSubmitterApproved(
  store: Firestore,
  quoteId: string,
  quote: QuoteRequest,
  caller: ServerActionCaller,
  out: SendProposalResult
): Promise<void> {
  const tell = submitterTo(quote.submittedBy, caller.email);
  if (!tell) return;
  const sentTotal = await store
    .collection("quoteRequests")
    .doc(quoteId)
    .get()
    .then((s) => s.get("sentTotal") as number | undefined)
    .catch(() => undefined);
  await sendSubmitterNotice(tell, {
    kind: "approved",
    customerName: quote.name || "",
    total: typeof sentTotal === "number" ? sentTotal : quote.quotedPrice ?? null,
    quoteId,
    leadId: quote.leadId,
    emailed: out.emailed,
  });
}

/**
 * Send back: the quote leaves the queue with the approver's note, which the
 * salesperson sees on the quote and on the lead's history.
 */
export async function sendBackQuote(
  quoteId: string,
  note: string,
  authToken: string
): Promise<{ ok: true }> {
  const { caller, store } = await verifyApprover(authToken);
  const clean = String(note || "").trim().slice(0, 2000);
  if (!clean) throw new Error("Add a note saying what to change.");
  const qRef = store.collection("quoteRequests").doc(quoteId);
  const nowIso = new Date().toISOString();
  const by = byOf(caller);
  const returned = await store.runTransaction(async (tx) => {
    const qSnap = await tx.get(qRef);
    if (!qSnap.exists) throw new Error("Quote not found");
    const quote = qSnap.data() as QuoteRequest;
    if (quote.approvalStatus !== "pending") throw new Error("This quote isn't waiting for approval.");
    const leadRef = quote.leadId ? store.collection("leads").doc(quote.leadId) : null;
    const leadSnap = leadRef ? await tx.get(leadRef) : null;
    tx.update(qRef, { approvalStatus: "returned", approvalNote: clean, returnedBy: by, returnedAt: nowIso, updatedAt: nowIso });
    if (leadRef && leadSnap?.exists) {
      const act: LeadActivity = { ts: nowIso, type: "system", text: `Quote v${(quote.version || 0) + 1} sent back: ${clean}`, by };
      tx.update(leadRef, { activity: FieldValue.arrayUnion(act), updatedAt: nowIso });
    }
    await writeAudit(
      {
        actor: caller,
        action: "quote.sendBack",
        target: { col: "quoteRequests", id: quoteId },
        before: { approvalStatus: "pending", submittedBy: quote.submittedBy ?? null },
        after: { approvalStatus: "returned", approvalNote: clean },
      },
      { db: store, writer: tx }
    );
    return quote;
  });
  // Tell the salesperson, with the note (not when the approver submitted it).
  await sendSubmitterNotice(submitterTo(returned.submittedBy, caller.email), {
    kind: "returned",
    customerName: returned.name || "",
    total: returned.quotedPrice ?? null,
    quoteId,
    leadId: returned.leadId,
    note: clean,
  });
  return { ok: true };
}

/**
 * The name and phone the quote email is signed with: the sender's own
 * profile (Admin -> My info), found by their email. Blank when none.
 */
async function senderProfile(store: Firestore, email?: string): Promise<{ senderName?: string; senderPhone?: string }> {
  const e = (email || "").trim().toLowerCase();
  if (!e.includes("@")) return {};
  try {
    const snap = await store.collection("adminUsers").where("email", "==", e).limit(1).get();
    let d: Record<string, unknown> | undefined = snap.docs[0]?.data();
    if (!d) {
      // Profiles saved before the email field was kept: find them by sign-in.
      const user = await getAuth(initializeAdminApp()).getUserByEmail(e).catch(() => null);
      d = user ? (await store.collection("adminUsers").doc(user.uid).get()).data() : undefined;
    }
    d = d || {};
    return {
      ...(typeof d.name === "string" && d.name.trim() ? { senderName: d.name.trim() } : {}),
      ...(typeof d.phone === "string" && d.phone.trim() ? { senderPhone: d.phone.trim() } : {}),
    };
  } catch {
    return {};
  }
}

/**
 * Send the quote email and keep a record of the try on the quote, so
 * "did it go?" has an answer a day later: who, when, which version, and
 * Resend's message id or its error.
 */
async function emailProposal(
  store: Firestore,
  quoteId: string,
  data: Parameters<typeof sendProposalEmail>[0]
): Promise<{ ok: boolean; error?: string }> {
  const at = new Date().toISOString();
  try {
    const r = await sendProposalEmail({ ...(await senderProfile(store, data.senderEmail)), ...data });
    await store.collection("quoteRequests").doc(quoteId).update({
      lastEmail: { to: data.to, at, version: data.version, id: r.id, bcc: r.bcc },
    });
    return { ok: true };
  } catch (e) {
    const error = e instanceof Error ? e.message : "Email failed";
    await store
      .collection("quoteRequests")
      .doc(quoteId)
      .update({ lastEmail: { to: data.to, at, version: data.version, error } })
      .catch(() => {});
    return { ok: false, error };
  }
}

/**
 * Email the current version again, without making a new version: for a
 * customer who never got it, or a second address. Same BCC, same record.
 */
export async function resendProposalEmail(
  quoteId: string,
  input: { to: string; message: string },
  authToken: string
): Promise<{ emailed: boolean; emailError?: string; version: number }> {
  const caller = await verifyServerActionCaller(authToken);
  const to = input.to.trim().toLowerCase();
  if (!to.includes("@")) throw new Error("Enter the customer's email address.");
  const store = db();
  const qSnap = await store.collection("quoteRequests").doc(quoteId).get();
  if (!qSnap.exists) throw new Error("Quote not found");
  const quote = qSnap.data() as Omit<QuoteRequest, "id">;
  if (!quote.proposalId) throw new Error("Send the quote first.");
  const pSnap = await store.collection("proposals").doc(quote.proposalId).get();
  if (!pSnap.exists) throw new Error("The sent proposal is missing.");
  const p = pSnap.data() as Proposal;
  if (p.status === "superseded") throw new Error("A newer version exists; send that one.");
  if (p.status === "accepted") throw new Error("The customer already accepted this quote.");
  // The link on an expired proposal only says "This quote expired". Send a
  // fresh version instead (same price, new date).
  if (isExpired(p)) {
    const on = new Date(p.expiresAt).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Detroit" });
    throw new Error(`Version ${p.version} expired ${on}, so its link won't work. Send a fresh copy with a new date instead.`);
  }

  await enforceAdminEmailLimit(caller.uid);
  const sent = await emailProposal(store, quoteId, {
    senderEmail: caller.email || undefined,
    to,
    customerName: p.customer.name,
    address: p.customer.address,
    phone: p.billPhone,
    optionLabel: p.optionLabel,
    url: proposalUrl(quote.proposalId),
    total: p.totals.total,
    version: p.version,
    message: input.message,
    expiresAt: p.expiresAt,
  });

  if (sent.ok && quote.leadId) {
    const leadRef = store.collection("leads").doc(quote.leadId);
    const leadSnap = await leadRef.get();
    if (leadSnap.exists) {
      const now = new Date().toISOString();
      const act: LeadActivity = { ts: now, type: "quote", text: `Quote v${p.version} emailed again to ${to}`, by: byOf(caller) };
      await leadRef.update({ activity: FieldValue.arrayUnion(act), updatedAt: now });
    }
  }
  return { emailed: sent.ok, emailError: sent.error, version: p.version };
}

/**
 * Take back an acceptance that was a test or a slip. The proposal goes back
 * to sent (or viewed), the quote can be revised and re-sent, and the lead
 * returns to Quoted. The customer's link keeps working. Logged on the lead
 * with who did it.
 */
export async function undoAcceptance(quoteId: string, authToken: string): Promise<{ ok: true }> {
  const caller = await verifyServerActionCaller(authToken);
  const store = db();
  const qRef = store.collection("quoteRequests").doc(quoteId);
  const now = new Date().toISOString();

  await store.runTransaction(async (tx) => {
    const qSnap = await tx.get(qRef);
    if (!qSnap.exists) throw new Error("Quote not found");
    const quote = qSnap.data() as Omit<QuoteRequest, "id">;
    if (quote.estimateStatus !== "accepted") throw new Error("This quote isn't accepted.");
    const pRef = quote.proposalId ? store.collection("proposals").doc(quote.proposalId) : null;
    const pSnap = pRef ? await tx.get(pRef) : null;
    const p = pSnap?.exists ? (pSnap.data() as Proposal) : null;
    const leadRef = quote.leadId ? store.collection("leads").doc(quote.leadId) : null;
    const leadSnap = leadRef ? await tx.get(leadRef) : null;
    const lead = leadSnap?.exists ? (leadSnap.data() as Lead) : null;
    const leadQuotes = lead ? await readLeadQuotes(tx, store, quote.leadId!, lead.quoteId) : [];
    // Other accepted quotes on the same lead still count toward the sale.
    const siblings = quote.leadId
      ? (await tx.get(store.collection("proposals").where("leadId", "==", quote.leadId))).docs
      : [];
    const allAccepted = acceptedSaleTotal(siblings.map((d) => d.data() as Proposal));
    const othersAccepted = acceptedSaleTotal(
      siblings.filter((d) => d.id !== quote.proposalId).map((d) => d.data() as Proposal)
    );

    const back: "sent" | "viewed" = p?.viewedAt ? "viewed" : "sent";
    // Pick-one options this acceptance closed come back open.
    const reopening = optionsReopenedByUndo({ ...quote, id: quoteId } as QuoteRequest, leadQuotes as QuoteRequest[]);
    const reopenedPatches: Record<string, QuoteRequest> = {};
    for (const o of reopening) {
      const status = o.statusBeforeClose || "sent";
      tx.update(store.collection("quoteRequests").doc(o.id), {
        estimateStatus: status,
        optionClosedAt: FieldValue.delete(),
        optionClosedBy: FieldValue.delete(),
        optionClosedFor: FieldValue.delete(),
        statusBeforeClose: FieldValue.delete(),
        updatedAt: now,
      });
      reopenedPatches[o.id] = { ...o, estimateStatus: status, optionClosedAt: undefined, optionClosedFor: undefined };
      const pd = o.proposalId ? siblings.find((d) => d.id === o.proposalId) : undefined;
      if (pd && pd.get("closedAt")) {
        tx.update(pd.ref, {
          status: pd.get("statusBeforeClose") || "sent",
          closedAt: FieldValue.delete(),
          statusBeforeClose: FieldValue.delete(),
        });
      }
    }
    if (pRef && p) {
      // The customer's e-signature evidence is kept, not erased: it moves to
      // acceptanceHistory with who undid it and when.
      const evidence = {
        acceptedAt: p.acceptedAt || "",
        acceptedName: p.acceptedName || "",
        acceptedIp: p.acceptedIp || "",
        acceptedUa: p.acceptedUa || "",
        undoneAt: now,
        undoneBy: byOf(caller),
      };
      tx.update(pRef, {
        status: back,
        acceptanceHistory: FieldValue.arrayUnion(evidence),
        acceptedAt: FieldValue.delete(),
        acceptedName: FieldValue.delete(),
        acceptedIp: FieldValue.delete(),
        acceptedUa: FieldValue.delete(),
      });
    }
    tx.update(qRef, { estimateStatus: back, acceptedAt: FieldValue.delete(), updatedAt: now });

    if (leadRef && lead) {
      const today = todayISO();
      const total = p?.totals.total ?? quote.quotedPrice ?? null;
      // A system line: it isn't a touch with the customer, so it must not
      // count toward the follow-up schedule or reach the sheet's notes.
      const history: LeadActivity[] = [
        {
          ts: now,
          type: "system",
          text: `Acceptance of quote v${quote.version || 1} undone by ${caller.email || "admin"} (it was a test or a slip)`,
          by: byOf(caller),
        },
      ];
      if (reopening.length) {
        history.push({
          ts: now,
          type: "system",
          text: `${reopening.map((o) => cleanOptionLabel(o.optionLabel) || "Option").join(", ")} reopened (they were closed when this option was accepted)`,
          by: byOf(caller),
        });
      }
      // Only touch a sale amount we set: this quote's total, or the sum of
      // accepted quotes. One typed by hand is left alone.
      const ours = [allAccepted.toFixed(2), ...(total !== null ? [total.toFixed(2)] : [])];
      const resetSale = !!lead.saleAmount && ours.includes(String(lead.saleAmount));
      // Another site on this lead is still accepted: the job is still won,
      // so the lead keeps its stage and next step. Only the log changes.
      const staysWon = lead.stage === "won" && othersAccepted > 0;
      const backToQuoted = lead.stage === "won" && !staysWon;
      if (backToQuoted && lead.referralFeeStatus === "paid") {
        history.push({
          ts: now,
          type: "system",
          text: "Check the referral fee: it was already marked paid on this job, which is no longer won",
          by: byOf(caller),
        });
      }
      const followUp =
        backToQuoted || !["won", "lost", "not_a_lead"].includes(String(lead.stage))
          ? { nextAction: "Follow up on quote", nextActionAt: today, nextActionAuto: false }
          : {};
      tx.update(leadRef, {
        ...(backToQuoted ? { stage: "quoted", jobDoneAt: "" } : {}),
        ...(resetSale
          ? {
              saleAmount: othersAccepted > 0 ? othersAccepted.toFixed(2) : "",
              saleAmountNum: othersAccepted > 0 ? Math.round(othersAccepted * 100) / 100 : null,
            }
          : {}),
        ...followUp,
        ...leadQuotePatch(
          leadQuoteFields(
            leadQuotes,
            { ...reopenedPatches, [quoteId]: { ...quote, id: quoteId, estimateStatus: back, acceptedAt: undefined } },
            today
          )
        ),
        activity: FieldValue.arrayUnion(...history),
        touched: true,
        updatedAt: now,
      });
    }
    await writeAudit(
      {
        actor: caller,
        action: "quote.undoAcceptance",
        target: { col: "quoteRequests", id: quoteId },
        before: { estimateStatus: "accepted", acceptedName: p?.acceptedName ?? null, acceptedAt: p?.acceptedAt ?? quote.acceptedAt ?? null },
        after: { estimateStatus: back },
        note: p ? `proposal ${quote.proposalId}; evidence kept in acceptanceHistory` : undefined,
      },
      { db: store, writer: tx }
    );
  });

  return { ok: true };
}

/**
 * Delete a quote without leaving loose ends, in one transaction: every
 * proposal link sent from it is voided (the customer's page says the quote
 * is no longer available and can't be accepted), the quote is deleted, and
 * the lead's quoteId, badge and count are worked out again from the quotes
 * it has left. An accepted quote is refused: undo the acceptance first, so
 * the sale and stage are dealt with on purpose.
 */
export async function deleteQuote(quoteId: string, authToken: string): Promise<{ ok: true }> {
  const caller = await verifyOwnerCaller(authToken);
  if (!quoteId) throw new Error("No quote given.");
  const store = db();
  const qRef = store.collection("quoteRequests").doc(quoteId);
  const now = new Date().toISOString();

  await store.runTransaction(async (tx) => {
    // ---- reads ----
    const qSnap = await tx.get(qRef);
    if (!qSnap.exists) return; // already gone
    const quote = { id: quoteId, ...(qSnap.data() as Omit<QuoteRequest, "id">) } as QuoteRequest;
    if (quote.estimateStatus === "accepted") {
      throw new Error("The customer accepted this quote. Undo the acceptance first, then delete it.");
    }
    const proposals = (await tx.get(store.collection("proposals").where("quoteId", "==", quoteId))).docs;
    // Website quotes imported before the two-way link carry no leadId.
    let leadId = quote.leadId || "";
    if (!leadId) {
      const found = await tx.get(store.collection("leads").where("quoteId", "==", quoteId).limit(1));
      leadId = found.empty ? "" : found.docs[0].id;
    }
    const leadRef = leadId ? store.collection("leads").doc(leadId) : null;
    const leadSnap = leadRef ? await tx.get(leadRef) : null;
    const lead = leadSnap?.exists ? (leadSnap.data() as Lead) : null;
    const leadQuotes = lead ? await readLeadQuotes(tx, store, leadId, lead.quoteId) : [];

    // ---- writes ----
    const voided: string[] = [];
    for (const d of proposals) {
      const status = String(d.get("status") || "");
      if (status !== "accepted" && status !== "void") {
        tx.update(d.ref, { status: "void", voidedAt: now });
        voided.push(d.id);
      }
    }
    // Soft delete: the quote goes to the trash (Admin -> Trash can restore
    // it, as a draft; the voided links stay void).
    const { id: _id, ...quoteData } = quote;
    const note = voided.length
      ? `${voided.length} proposal link${voided.length === 1 ? " was" : "s were"} voided`
      : "";
    tx.set(
      store.collection("trash").doc(trashId("quoteRequests", quoteId)),
      {
        ...trashRecord("quoteRequests", quoteId, quoteData as Record<string, unknown>, caller, now, note || undefined),
        voidedProposals: voided,
      }
    );
    tx.delete(qRef);
    await writeAudit(
      {
        actor: caller,
        action: "quote.delete",
        target: { col: "quoteRequests", id: quoteId },
        before: { name: quote.name, address: quote.address, estimateStatus: quote.estimateStatus ?? null, version: quote.version ?? 0, leadId: leadId || null },
        after: null,
        note: note || undefined,
      },
      { db: store, writer: tx }
    );
    if (leadRef && lead) {
      const where = quote.address ? ` for ${quote.address}` : "";
      const act: LeadActivity = {
        ts: now,
        type: "system",
        text: `Quote${where} deleted by ${caller.email || "admin"}${quote.version ? ` (its link now says it's no longer available)` : ""}. It can be restored from the trash.`,
        by: byOf(caller),
      };
      tx.update(leadRef, {
        ...leadQuotePatch(leadQuoteFields(leadQuotes, { [quoteId]: null }, todayISO())),
        activity: FieldValue.arrayUnion(act),
        updatedAt: now,
      });
    }
  });
  return { ok: true };
}

export interface QuoteContactInput {
  name: string;
  phone: string;
  email: string;
  address: string;
  /**
   * The details as the form showed them when editing began. A field someone
   * else changed since is refused instead of overwritten.
   */
  base?: { name?: string; phone?: string; email?: string; address?: string };
}

const CONTACT_LABELS = { name: "Name", phone: "Phone", email: "Email", address: "Address" } as const;

/**
 * Fix the customer's name or contact details on a quote. The linked lead
 * follows for any field that still matched the quote's old value, so the two
 * stay in step without overwriting something typed on the lead on purpose.
 * Proposals already sent are frozen snapshots and are left alone; re-send to
 * put the corrected details in front of the customer.
 */
export async function updateQuoteContact(
  quoteId: string,
  input: QuoteContactInput,
  authToken: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const caller = await verifyServerActionCaller(authToken);
  const clean = {
    name: input.name.trim().slice(0, 200),
    phone: input.phone.trim().slice(0, 40),
    email: input.email.trim().toLowerCase().slice(0, 200),
    address: input.address.trim().slice(0, 400),
  };
  if (!clean.name) return { ok: false, error: "The customer needs a name." };
  const store = db();
  const qRef = store.collection("quoteRequests").doc(quoteId);
  const now = new Date().toISOString();
  const by = byOf(caller);

  return store.runTransaction(async (tx) => {
    const qSnap = await tx.get(qRef);
    if (!qSnap.exists) return { ok: false as const, error: "Quote not found" };
    const quote = qSnap.data() as Omit<QuoteRequest, "id">;
    const leadRef = quote.leadId ? store.collection("leads").doc(quote.leadId) : null;
    const leadSnap = leadRef ? await tx.get(leadRef) : null;
    if (input.base) {
      const stale = (Object.keys(CONTACT_LABELS) as Array<keyof typeof CONTACT_LABELS>).filter((k) => {
        const b = input.base?.[k];
        if (b === undefined) return false;
        const stored = (quote[k] || "").trim();
        return stored !== clean[k] && stored !== String(b).trim() && stored.toLowerCase() !== String(b).trim().toLowerCase();
      });
      if (stale.length) {
        return {
          ok: false as const,
          error: `Not saved: ${stale.map((k) => `${CONTACT_LABELS[k]} is now "${quote[k] || "(blank)"}"`).join("; ")}. Someone changed it after you opened the form. Your typed values are still here; check them and save again.`,
        };
      }
    }
    // Name and address print on the proposal: a change there means a sent
    // quote is out of date. Email and phone don't show on it.
    const shown = clean.name !== (quote.name || "").trim() || clean.address !== (quote.address || "").trim();
    const diff = diffFields(quote as unknown as Record<string, unknown>, clean);
    if (!diff.changed.length) return { ok: true as const };
    tx.update(qRef, { ...clean, updatedAt: now, ...(shown ? { contentChangedAt: now } : {}) });
    if (leadRef && leadSnap?.exists) {
      const lead = leadSnap.data() as Lead;
      const patch: Record<string, string> = {};
      const lines: LeadActivity[] = [];
      for (const k of ["name", "phone", "email", "address"] as const) {
        const old = (quote[k] || "").trim();
        if (clean[k] !== old && ((lead[k] || "").trim() === old || !lead[k])) {
          patch[k] = clean[k];
          if ((lead[k] || "").trim() !== clean[k]) {
            lines.push({
              ts: now,
              type: "system",
              text: `${CONTACT_LABELS[k]}: ${(lead[k] || "").trim() || "(blank)"} → ${clean[k] || "(blank)"} (fixed on the quote)`,
              by,
            });
          }
        }
      }
      if (Object.keys(patch).length) {
        tx.update(leadRef, {
          ...patch,
          ...(lines.length ? { activity: FieldValue.arrayUnion(...lines) } : {}),
          touched: true,
          updatedAt: now,
        });
      }
    }
    await writeAudit(
      {
        actor: caller,
        action: "quote.contact",
        target: { col: "quoteRequests", id: quoteId },
        before: diff.before,
        after: diff.after,
        note: quote.leadId ? `lead ${quote.leadId}` : undefined,
      },
      { db: store, writer: tx }
    );
    return { ok: true as const };
  });
}

/**
 * The linked lead's current contact details. The quote copies them once
 * when it is made; a fix made later on the lead card only lives on the lead,
 * so the send panel asks for them here.
 */
export async function getLeadContact(
  leadId: string,
  authToken: string
): Promise<{ name: string; email: string; phone: string } | null> {
  const caller = await verifyServerActionCaller(authToken);
  if (!leadId) return null;
  const snap = await db().collection("leads").doc(leadId).get();
  if (!snap.exists) return null;
  if (!caller.owner && snap.get("private") === true) return null;
  const lead = snap.data() as Lead;
  return { name: lead.name || "", email: (lead.email || "").trim().toLowerCase(), phone: lead.phone || "" };
}

export interface QuoteWorkInput {
  mapAnnotation: MapAnnotation | null;
  quotedPrice: number | null;
  quoteLines: QuoteLine[] | null;
  scopeText: string;
  /**
   * workContentKey of the saved quote the screen was loaded from (or last
   * saved). When the stored quote no longer matches, someone else saved in
   * between: nothing is written and `conflict` comes back true.
   */
  expectKey?: string;
  /** Crew and footage the labor was priced for (src/lib/quote-rules.ts). */
  people?: number;
  days?: number;
  lineFeet?: number[];
}

/**
 * Save the workbench: drawing, price, lines and scope. Writes nothing when
 * nothing changed, so pressing Save twice doesn't make a sent quote look
 * edited. contentChangedAt moves only when something the customer sees
 * changed; the send panel compares it with sentAt to offer a revision.
 * Refuses (conflict) to write over a quote changed by someone else since
 * the screen loaded it.
 */
export async function saveQuoteWork(
  quoteId: string,
  input: QuoteWorkInput,
  authToken: string
): Promise<{ wrote: boolean; changed: boolean; conflict?: boolean; key: string }> {
  await verifyServerActionCaller(authToken);
  const store = db();
  const qRef = store.collection("quoteRequests").doc(quoteId);
  const scopeText = (input.scopeText || "").trim().slice(0, 4000);
  const quotedPrice =
    typeof input.quotedPrice === "number" && Number.isFinite(input.quotedPrice) && input.quotedPrice >= 0
      ? Math.round(input.quotedPrice * 100) / 100
      : null;
  // Round-trip through JSON: drops undefined fields Firestore would reject.
  const plain = <T,>(v: T): T => (v == null ? v : (JSON.parse(JSON.stringify(v)) as T));
  const quoteLines = input.quoteLines && input.quoteLines.length ? plain(input.quoteLines.slice(0, 200)) : null;
  const mapAnnotation = plain(input.mapAnnotation ?? null);
  const now = new Date().toISOString();
  const crewNum = (v: unknown, max: number) =>
    typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.min(max, Math.round(v * 100) / 100) : undefined;
  const { rules } = await loadPricing(store);

  return store.runTransaction(async (tx) => {
    const snap = await tx.get(qRef);
    if (!snap.exists) throw new Error("Quote not found");
    const quote = snap.data() as Omit<QuoteRequest, "id">;
    const next = { mapAnnotation, quotedPrice, quoteLines, scopeText };
    // Crew and footage: what the screen sent, else what's stored, else the defaults.
    const people = crewNum(input.people, 100) ?? quote.people ?? rules.defaultPeople;
    const days = crewNum(input.days, 365) ?? quote.days ?? rules.defaultDays;
    const lineFeet = Array.isArray(input.lineFeet)
      ? input.lineFeet.slice(0, 100).map((f) => crewNum(f, 100_000) ?? 0).filter((f) => f > 0)
      : quote.lineFeet ?? [];
    // Read by the approval queue: labor under the owner's rules needs his OK.
    const needsApprovalReason = approvalReasonFor(next, { people, days, lines: lineFeet.map((feet) => ({ feet })) }, rules);
    const crew = { people, days, lineFeet, needsApprovalReason };
    const crewChanged =
      quote.people !== people ||
      quote.days !== days ||
      JSON.stringify(quote.lineFeet ?? []) !== JSON.stringify(lineFeet) ||
      (quote.needsApprovalReason ?? "") !== needsApprovalReason;
    const changed = customerContentKey(next) !== customerContentKey(quote);
    const stored = workContentKey(quote);
    const nextKey = workContentKey(next);
    if (input.expectKey !== undefined && input.expectKey !== stored && nextKey !== stored) {
      return { wrote: false, changed: false, conflict: true, key: stored };
    }
    const wantsStatus = quotedPrice !== null && quote.status === "new";
    if (!wantsStatus && nextKey === stored && !crewChanged) {
      return { wrote: false, changed: false, key: stored };
    }
    tx.update(qRef, {
      ...next,
      ...crew,
      ...(wantsStatus ? { status: "quoted" } : {}),
      ...(changed ? { contentChangedAt: now } : {}),
      updatedAt: now,
    });
    return { wrote: true, changed, key: nextKey };
  });
}

/**
 * Ask Resend what happened to the last quote email: delivered, bounced,
 * marked as spam, opened... so "did he get it?" has a real answer.
 */
export async function checkEmailDelivery(
  quoteId: string,
  authToken: string
): Promise<{ status: string; detail: string }> {
  await verifyServerActionCaller(authToken);
  const store = db();
  const qSnap = await store.collection("quoteRequests").doc(quoteId).get();
  const last = qSnap.get("lastEmail") as { id?: string; to?: string; error?: string } | undefined;
  if (!last) return { status: "none", detail: "No email has been recorded for this quote yet." };
  if (last.error) return { status: "failed", detail: `The send itself failed: ${last.error}` };
  if (!last.id) return { status: "unknown", detail: "No tracking id was saved for the last email." };
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return { status: "unknown", detail: "Email isn't set up on the server." };
  const res = await fetch(`https://api.resend.com/emails/${encodeURIComponent(last.id)}`, {
    headers: { Authorization: `Bearer ${apiKey}` },
    cache: "no-store",
  });
  if (!res.ok) return { status: "unknown", detail: `Couldn't reach the mail service (${res.status}).` };
  const j = (await res.json().catch(() => ({}))) as { last_event?: string; to?: string[] };
  const ev = (j.last_event || "unknown").toLowerCase();
  const plain: Record<string, string> = {
    delivered: `Delivered to ${last.to}. If they can't find it, it's in their spam or junk folder.`,
    opened: `${last.to} opened the email.`,
    clicked: `${last.to} clicked the quote link.`,
    bounced: `Bounced. ${last.to} is not a working address. Get the right email and send it again.`,
    complained: `${last.to} marked it as spam.`,
    suppressed: `Not sent. ${last.to} is on the mail service's block list because an earlier email to it bounced or was marked as spam. Check the address with the customer. If it's right, remove it from Suppressions in the Resend dashboard, then Send again.`,
    delivery_delayed: `Delivery to ${last.to} is delayed. The receiving server is slow or deferring it.`,
    sent: `Sent, waiting on ${last.to}'s mail server to accept it.`,
    queued: "Queued to send.",
    scheduled: "Scheduled to send.",
  };
  return { status: ev, detail: plain[ev] || `Mail service status: ${ev}.` };
}

const QUOTE_LIST_STATUSES = ["new", "contacted", "quoted", "closed"] as const;

/**
 * The Quotes list's own fields: the request's triage status and Bill's
 * internal notes. Neither is seen by the customer, so neither counts as a
 * content change.
 */
export async function updateQuoteListFields(
  quoteId: string,
  input: { status?: string; notes?: string; baseNotes?: string },
  authToken: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const caller = await verifyServerActionCaller(authToken);
  const patch: Record<string, unknown> = {};
  if (input.status !== undefined) {
    if (!(QUOTE_LIST_STATUSES as readonly string[]).includes(input.status)) return { ok: false, error: "Unknown status" };
    patch.status = input.status;
  }
  if (input.notes !== undefined) patch.notes = String(input.notes).slice(0, 5000);
  if (Object.keys(patch).length === 0) return { ok: true };
  const store = db();
  const ref = store.collection("quoteRequests").doc(quoteId);
  return store.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return { ok: false as const, error: "Quote not found" };
    const quote = snap.data() as Omit<QuoteRequest, "id">;
    if (input.notes !== undefined && input.baseNotes !== undefined) {
      const stored = quote.notes || "";
      if (stored !== input.baseNotes && stored !== patch.notes) {
        return {
          ok: false as const,
          error: "Not saved: these notes were changed by someone else after you started typing. Your text is still in the box; copy it, reload, and add it again.",
        };
      }
    }
    const diff = diffFields(quote as unknown as Record<string, unknown>, patch);
    if (!diff.changed.length) return { ok: true as const };
    tx.update(ref, { ...patch, updatedAt: new Date().toISOString() });
    await writeAudit(
      { actor: caller, action: "quote.listFields", target: { col: "quoteRequests", id: quoteId }, before: diff.before, after: diff.after },
      { db: store, writer: tx }
    );
    return { ok: true as const };
  });
}

/**
 * Put a quote that has no lead onto one (owner only). Two-way, in one
 * transaction: quote.leadId is set, and the lead's quote badge, quoteId and
 * quoteCount are worked out again from all of its quotes. `leadId` "" makes
 * a new lead from the quote's own contact details instead. A lead that
 * pointed at the quote from the old one-way link gives it up (its badge is
 * worked out again too). A quote already on a lead that exists is refused:
 * it isn't loose. Both sides get a history line, and the move is audited.
 */
export async function attachQuoteToLead(
  quoteId: string,
  leadId: string,
  authToken: string
): Promise<{ ok: true; leadId: string } | { ok: false; error: string }> {
  let caller: ServerActionCaller;
  try {
    caller = await verifyOwnerCaller(authToken);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Not authorized" };
  }
  const bad = (id: unknown) => typeof id !== "string" || id.includes("/") || id.length > 200;
  if (!quoteId || bad(quoteId)) return { ok: false, error: "Bad quote id" };
  if (bad(leadId)) return { ok: false, error: "Bad lead id" };
  const store = db();
  const leads = store.collection("leads");
  const qRef = store.collection("quoteRequests").doc(quoteId);
  const by = byOf(caller);
  try {
    const linkedId = await store.runTransaction(async (tx) => {
      // ---- reads ----
      const qSnap = await tx.get(qRef);
      if (!qSnap.exists) throw new Error("That quote no longer exists.");
      const quote = { id: quoteId, ...(qSnap.data() as Omit<QuoteRequest, "id">) } as QuoteRequest;
      if (quote.leadId) {
        const cur = await tx.get(leads.doc(quote.leadId));
        if (cur.exists) {
          if (quote.leadId === leadId) return leadId;
          throw new Error(`This quote is already on ${cur.get("name") || "a lead"}.`);
        }
      }
      // Leads pointing at it from the old one-way link.
      const pointing = (await tx.get(leads.where("quoteId", "==", quoteId).limit(5))).docs.filter((d) => d.id !== leadId);
      const oldLeads = await Promise.all(
        pointing.map(async (d) => ({ snap: d, quotes: await readLeadQuotes(tx, store, d.id, quoteId) }))
      );
      const targetRef = leadId ? leads.doc(leadId) : leads.doc();
      let target: Lead | null = null;
      let targetQuotes: Awaited<ReturnType<typeof readLeadQuotes>> = [];
      if (leadId) {
        const ls = await tx.get(targetRef);
        if (!ls.exists) throw new Error("That lead no longer exists (it may be in the Trash).");
        target = { id: ls.id, ...(ls.data() as Omit<Lead, "id">) } as Lead;
        targetQuotes = await readLeadQuotes(tx, store, leadId, target.quoteId);
      }

      // ---- writes ----
      const now = new Date().toISOString();
      const today = todayISO();
      const where = quote.address ? ` for ${quote.address}` : "";
      const isPrivate = target ? target.private === true : quote.leadPrivate === true;
      const linked = { ...quote, leadId: targetRef.id } as QuoteRequest;
      tx.update(qRef, { leadId: targetRef.id, leadPrivate: isPrivate ? true : FieldValue.delete(), updatedAt: now });
      if (target) {
        const line: LeadActivity = { ts: now, type: "system", text: `Quote${where} attached to this lead by ${by}`, by };
        tx.update(targetRef, {
          ...leadQuotePatch(leadQuoteFields(targetQuotes, { [quoteId]: linked }, today)),
          activity: FieldValue.arrayUnion(line),
          touched: true,
          updatedAt: now,
        });
      } else {
        const doc = leadFromWebsiteQuote(linked, now, today);
        const line: LeadActivity = { ts: now, type: "system", text: `Made from a quote${where} that had no lead, by ${by}`, by };
        tx.create(targetRef, {
          ...doc,
          source: quote.origin === "lead" ? "other" : "website",
          activity: [...((doc.activity as LeadActivity[]) || []), line],
          ...(isPrivate ? { private: true } : {}),
          touched: true,
        });
      }
      for (const o of oldLeads) {
        const line: LeadActivity = { ts: now, type: "system", text: `Quote${where} moved to another lead by ${by}`, by };
        tx.update(o.snap.ref, {
          ...leadQuotePatch(leadQuoteFields(o.quotes, { [quoteId]: null }, today)),
          activity: FieldValue.arrayUnion(line),
          updatedAt: now,
        });
      }
      await writeAudit(
        {
          actor: caller,
          action: "quote.attachLead",
          target: { col: "quoteRequests", id: quoteId },
          before: { leadId: quote.leadId || null, pointedAtBy: pointing.map((d) => d.id) },
          after: { leadId: targetRef.id, newLead: !target },
          note: target ? `Attached to ${target.name || targetRef.id}` : "Made a new lead from the quote",
        },
        { db: store, writer: tx }
      );
      return targetRef.id;
    });
    return { ok: true, leadId: linkedId };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't attach the quote" };
  }
}
