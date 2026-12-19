// Google Ads lead form webhook, run against the real route with the
// in-memory Firestore.

/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeDb, ArrayUnion, type FakeDb } from "@/test/fakedb-leads";

let db: FakeDb;
vi.mock("next/server", () => ({
  NextResponse: { json: (body: any, init?: any) => ({ status: init?.status ?? 200, body }) },
}));
vi.mock("firebase-admin/firestore", () => ({
  getFirestore: () => db,
  FieldValue: { arrayUnion: (...items: unknown[]) => new ArrayUnion(items) },
}));
vi.mock("@/services/firebase-admin", () => ({ initializeAdminApp: () => ({}) }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: async () => ({ limited: false, count: 1, remaining: 1, resetAt: 0 }) }));
const sent = vi.hoisted(() => ({ slack: [] as any[], alerts: [] as any[] }));
vi.mock("@/services/notifications", () => ({
  sendLeadSlack: async (d: any) => {
    sent.slack.push(d);
  },
  sendNewLeadAlert: async (d: any) => {
    sent.alerts.push(d);
  },
}));

import { POST } from "@/app/api/leads/google/route";

const KEY = "g00gle-key-long-enough";
const body = (over: Record<string, unknown> = {}) => ({
  lead_id: "L-1",
  google_key: KEY,
  campaign_id: 12,
  form_id: 3,
  is_test: false,
  user_column_data: [
    { column_id: "FULL_NAME", string_value: "Pat Smith" },
    { column_id: "PHONE_NUMBER", string_value: "231-555-0101" },
  ],
  ...over,
});
const post = async (b: unknown) =>
  (await POST(new Request("http://x/api/leads/google", { method: "POST", body: JSON.stringify(b) }))) as any;
const leads = () => db.all("leads") as any[];

beforeEach(async () => {
  db = makeDb();
  sent.slack = [];
  sent.alerts = [];
  await db.collection("integrationSecrets").doc("adLeads").set({ googleKey: KEY });
});

describe("POST /api/leads/google", () => {
  it("turns a lead form into a Google ads lead owned by Maddy, and alerts", async () => {
    const r = await post(body());
    expect(r.status).toBe(200);
    expect(r.body.result).toBe("created");
    expect(leads()).toHaveLength(1);
    expect(leads()[0]).toMatchObject({ name: "Pat Smith", source: "google-ads", owner: "Maddy", externalId: "google:L-1", campaign: "12" });
    expect(sent.slack).toHaveLength(1);
    expect(sent.alerts).toHaveLength(1);
    expect(db.all("integrationStatus")[0].googleLastLeadAt).toBeTruthy();
  });

  it("uses the owner saved in Settings", async () => {
    await db.collection("integrationSecrets").doc("adLeads").set({ googleKey: KEY, defaultOwner: "Bill" });
    await post(body());
    expect(leads()[0].owner).toBe("Bill");
  });

  it("makes one lead when Google sends the same form twice", async () => {
    await post(body());
    const r = await post(body());
    expect(r.body.result).toBe("duplicate");
    expect(leads()).toHaveLength(1);
    expect(sent.alerts).toHaveLength(1);
  });

  it("puts a form from a known phone on the lead already there", async () => {
    await db.collection("leads").doc("old").set({ name: "Pat", phone: "(231) 555-0101", stage: "lost", source: "website", activity: [] });
    const r = await post(body());
    expect(r.body).toMatchObject({ result: "matched", id: "old", by: "phone" });
    expect(leads()).toHaveLength(1);
    const l = leads()[0];
    expect(l.stage).toBe("new");
    expect(l.source).toBe("website");
    expect(l.externalIds).toEqual(["google:L-1"]);
    expect(l.activity.map((a: any) => a.text).join(" | ")).toContain("New lead form from Google ads");
  });

  it("answers a test without making a lead", async () => {
    const r = await post(body({ is_test: true }));
    expect(r.body).toEqual({ ok: true, test: true });
    expect(leads()).toHaveLength(0);
    expect(db.all("integrationStatus")[0].googleLastTestAt).toBeTruthy();
  });

  it("refuses a wrong key, and says so when no key is set", async () => {
    expect((await post(body({ google_key: "nope" }))).status).toBe(401);
    expect((await post({ ...body(), google_key: undefined })).status).toBe(401);
    await db.collection("integrationSecrets").doc("adLeads").set({});
    expect((await post(body())).status).toBe(409);
    expect(leads()).toHaveLength(0);
  });
});
