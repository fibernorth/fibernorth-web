"use server";

import { getFirestore } from "firebase-admin/firestore";
import { initializeAdminApp } from "@/services/firebase-admin";
import { verifyServerActionCaller } from "@/lib/server-action-auth";
import { assertNotSales } from "@/lib/roles";

// Admin -> Settings reads integration status through here instead of reading
// integrationSecrets/* in the browser (firestore.rules denies client reads).
// Only non-secret fields and "set / last 4" hints ever leave the server.
// Saving still goes through updateIntegrationSecret in crud.ts.

export interface SecretHint {
  set: boolean;
  last4: string; // "" when not set or too short to hint safely
}

export interface IntegrationStatus {
  boreOn: { baseUrl: string; apiKey: SecretHint; webhookSecret: SecretHint; connectedAt: string; connectedCompany: string };
  leadsSync: {
    secret: SecretHint;
    writeBack: boolean;
    /** Last sync's check of the sheet against the CRM (integrationStatus/leadsSync). */
    lastSyncAt: string;
    sheetRows: number;
    matched: number;
    missingCount: number;
    missing: Array<{ id: string; name: string }>;
    missingChecked: boolean;
    /** Set when the last run was held back by the safety brake. */
    tripped: { reason: string; at: string } | null;
    deferred: number;
  };
  anthropic: { apiKey: SecretHint };
  /** Claude's daily bid scan posting to the Bid Board. */
  bidFeed: { secret: SecretHint; lastImportAt: string; created: number; updated: number };
  /** Meta and Google Ads lead forms straight into the CRM (/api/leads/meta, /api/leads/google). */
  adLeads: {
    googleKey: SecretHint;
    metaVerifyToken: SecretHint;
    metaAppSecret: SecretHint;
    metaPageToken: SecretHint;
    /** Who new leads go to; blank means Maddy. */
    defaultOwner: string;
    metaLastLeadAt: string;
    metaLastError: string;
    metaLastErrorAt: string;
    googleLastLeadAt: string;
    googleLastTestAt: string;
    googleLastError: string;
    googleLastErrorAt: string;
  };
  /** Jarvis (scheduled Claude assistant) logging leads through /api/leads/feed. */
  jarvisFeed: { secret: SecretHint; lastImportAt: string; created: number; updated: number };
  googleCalendar: {
    clientId: string;
    clientSecret: SecretHint;
    connected: boolean;
    accountEmail: string;
    calendarId: string;
    /** Last calendar sync that worked / failed (integrationStatus/googleCalendar). */
    lastOkAt: string;
    lastError: string;
    lastErrorAt: string;
  };
  /** Lead replies read from bill@'s Gmail (integrationSecrets/gmail, integrationStatus/gmail). */
  gmail: {
    connected: boolean;
    accountEmail: string;
    connectedAt: string;
    lastOkAt: string;
    lastError: string;
    lastErrorAt: string;
    /** Replies logged by the last check, and since connecting. */
    lastLogged: number;
    totalLogged: number;
    lastScanned: number;
  };
  quickbooks: {
    clientId: string;
    clientSecret: SecretHint;
    /** Has a refresh token and a company (realm) id. */
    connected: boolean;
    companyName: string;
    connectedAt: string;
    /** Send an estimate when a customer accepts online (default on). */
    autoSend: boolean;
    refreshTokenExpiresAt: string;
    /** integrationStatus/quickbooks. */
    lastOkAt: string;
    lastError: string;
    lastErrorAt: string;
  };
}

function hint(value: unknown): SecretHint {
  if (typeof value !== "string" || !value.trim()) return { set: false, last4: "" };
  const v = value.trim();
  return { set: true, last4: v.length >= 12 ? v.slice(-4) : "" };
}

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export async function getIntegrationStatus(authToken: string): Promise<IntegrationStatus> {
  // Settings screen: not for sales accounts.
  assertNotSales(await verifyServerActionCaller(authToken));
  const db = getFirestore(initializeAdminApp());
  const col = db.collection("integrationSecrets");
  const statusDoc = (id: string) =>
    db
      .collection("integrationStatus")
      .doc(id)
      .get()
      .then((snap) => (snap.data() ?? {}) as Record<string, unknown>);
  const [[boreOn, leadsSync, anthropic, cal, bidFeed, qbo, gmail, jarvisFeed, adLeads], calStatus, syncStatus, bidStatus, qboStatus, gmailStatus, jarvisStatus, adStatus] = await Promise.all([
    Promise.all(
      ["boreOn", "leadsSync", "anthropic", "googleCalendar", "bidFeed", "quickbooks", "gmail", "jarvisFeed", "adLeads"].map(async (id) => {
        const snap = await col.doc(id).get();
        return (snap.data() ?? {}) as Record<string, unknown>;
      })
    ),
    statusDoc("googleCalendar"),
    statusDoc("leadsSync"),
    statusDoc("bidFeed"),
    statusDoc("quickbooks"),
    statusDoc("gmail"),
    statusDoc("jarvisFeed"),
    statusDoc("adLeads"),
  ]);
  const num = (v: unknown) => (typeof v === "number" ? v : 0);

  return {
    boreOn: {
      baseUrl: str(boreOn.baseUrl),
      apiKey: hint(boreOn.apiKey),
      webhookSecret: hint(boreOn.webhookSecret),
      // Set when the connection was made through "Connect to Bore-ON".
      connectedAt: str(boreOn.connectedAt),
      connectedCompany: str(boreOn.connectedCompany),
    },
    leadsSync: {
      secret: hint(leadsSync.secret),
      // Default ON: only an explicit false turns write-back off.
      writeBack: leadsSync.writeBack !== false,
      lastSyncAt: str(syncStatus.lastSyncAt),
      sheetRows: num(syncStatus.sheetRows),
      matched: num(syncStatus.matched),
      missingCount: num(syncStatus.missingCount),
      missing: Array.isArray(syncStatus.missing)
        ? (syncStatus.missing as Array<{ id?: unknown; name?: unknown }>).map((m) => ({ id: str(m.id), name: str(m.name) }))
        : [],
      missingChecked: syncStatus.missingChecked === true,
      tripped:
        syncStatus.tripped && typeof syncStatus.tripped === "object"
          ? {
              reason: str((syncStatus.tripped as Record<string, unknown>).reason),
              at: str((syncStatus.tripped as Record<string, unknown>).at),
            }
          : null,
      deferred: num(syncStatus.deferred),
    },
    anthropic: { apiKey: hint(anthropic.apiKey) },
    bidFeed: {
      secret: hint(bidFeed.secret),
      lastImportAt: str(bidStatus.lastImportAt),
      created: num(bidStatus.created),
      updated: num(bidStatus.updated),
    },
    jarvisFeed: {
      secret: hint(jarvisFeed.secret),
      lastImportAt: str(jarvisStatus.lastImportAt),
      created: num(jarvisStatus.created),
      updated: num(jarvisStatus.updated),
    },
    adLeads: {
      googleKey: hint(adLeads.googleKey),
      metaVerifyToken: hint(adLeads.metaVerifyToken),
      metaAppSecret: hint(adLeads.metaAppSecret),
      metaPageToken: hint(adLeads.metaPageToken),
      defaultOwner: str(adLeads.defaultOwner),
      metaLastLeadAt: str(adStatus.metaLastLeadAt),
      metaLastError: str(adStatus.metaLastError),
      metaLastErrorAt: str(adStatus.metaLastErrorAt),
      googleLastLeadAt: str(adStatus.googleLastLeadAt),
      googleLastTestAt: str(adStatus.googleLastTestAt),
      googleLastError: str(adStatus.googleLastError),
      googleLastErrorAt: str(adStatus.googleLastErrorAt),
    },
    googleCalendar: {
      clientId: str(cal.clientId),
      clientSecret: hint(cal.clientSecret),
      connected: Boolean(cal.refreshToken),
      accountEmail: str(cal.accountEmail),
      calendarId: str(cal.calendarId),
      lastOkAt: str(calStatus.lastOkAt),
      lastError: str(calStatus.lastError),
      lastErrorAt: str(calStatus.lastErrorAt),
    },
    gmail: {
      // Never the token itself: only whether there is one.
      connected: Boolean(str(gmail.refreshToken)),
      accountEmail: str(gmail.accountEmail),
      connectedAt: str(gmail.connectedAt),
      lastOkAt: str(gmailStatus.lastOkAt),
      lastError: str(gmailStatus.lastError),
      lastErrorAt: str(gmailStatus.lastErrorAt),
      lastLogged: num(gmailStatus.lastLogged),
      totalLogged: num(gmailStatus.totalLogged),
      lastScanned: num(gmailStatus.lastScanned),
    },
    quickbooks: {
      clientId: str(qbo.clientId),
      clientSecret: hint(qbo.clientSecret),
      connected: Boolean(str(qbo.refreshToken) && str(qbo.realmId)),
      companyName: str(qbo.companyName),
      connectedAt: str(qbo.connectedAt),
      // Default ON: only an explicit false turns it off.
      autoSend: qbo.autoSend !== false,
      refreshTokenExpiresAt: str(qbo.refreshTokenExpiresAt),
      lastOkAt: str(qboStatus.lastOkAt),
      lastError: str(qboStatus.lastError),
      lastErrorAt: str(qboStatus.lastErrorAt),
    },
  };
}

/**
 * Whether QuickBooks is connected, for the quote screen's Send to QuickBooks
 * button. Any admin may ask; nothing secret comes back.
 */
export async function getQuickBooksConnected(authToken: string): Promise<{ connected: boolean }> {
  await verifyServerActionCaller(authToken);
  const snap = await getFirestore(initializeAdminApp()).collection("integrationSecrets").doc("quickbooks").get();
  const d = (snap.data() ?? {}) as Record<string, unknown>;
  return { connected: Boolean(str(d.clientId) && str(d.clientSecret) && str(d.refreshToken) && str(d.realmId)) };
}
