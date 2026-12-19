// Meta Lead Ads webhook, run against the real route with the in-memory
// Firestore and a stand-in Graph API.

/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createHmac } from "crypto";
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
const sent = vi.hoisted(() => ({ alerts: [] as any[] }));
vi.mock("@/services/notifications", () => ({
  sendLeadSlack: async () => undefined,
  sendNewLeadAlert: async (d: any) => {
    sent.alerts.push(d);
  },
}));

import { GET, POST } from "@/app/api/leads/meta/route";

const APP_SECRET = "app-s3cret";
const PAGE_TOKEN = "page-token";
const VERIFY = "verify-me-please";

const graphLead = {
  id: "111",
  created_time: "2026-12-19T14:00:00+0000",
  field_data: [
    { name: "full_name", values: ["Pat Smith"] },
    { name: "phone_number", values: ["+12315550101"] },
    { name: "where_does_the_line_need_to_go?", values: ["House to barn"] },
  ],
  campaign_name: "Barn power",
  ad_name: "Dave",
  form_id: "f1",
};

let graph: { calls: string[]; auth: string[]; fail: boolean; noNames: boolean };

beforeEach(async () => {
  db = makeDb();
  sent.alerts = [];
  graph = { calls: [], auth: [], fail: false, noNames: false };
  await db
    .collection("integrationSecrets")
    .doc("adLeads")
    .set({ metaAppSecret: APP_SECRET, metaPageToken: PAGE_TOKEN, metaVerifyToken: VERIFY });
  vi.stubGlobal("fetch", async (url: string, init: any) => {
    graph.calls.push(url);
    graph.auth.push(init?.headers?.Authorization);
    if (graph.fail) return new Response(JSON.stringify({ error: { message: "token expired" } }), { status: 400 });
    if (graph.noNames && url.includes("campaign_name")) {
      return new Response(JSON.stringify({ error: { message: "needs ads_read" } }), { status: 400 });
    }
    const { campaign_name, ad_name, ...basic } = graphLead;
    return new Response(JSON.stringify(url.includes("campaign_name") ? graphLead : basic), { status: 200 });
  });
});
afterEach(() => vi.unstubAllGlobals());

const delivery = (ids: string[]) => ({
  object: "page",
  entry: [{ id: "p1", time: 1, changes: ids.map((id) => ({ field: "leadgen", value: { leadgen_id: id, page_id: "p1", form_id: "f1", ad_id: "a1" } })) }],
});
const sign = (raw: string, secret = APP_SECRET) => "sha256=" + createHmac("sha256", secret).update(raw).digest("hex");
const post = async (b: unknown, sig?: string) => {
  const raw = JSON.stringify(b);
  return (await POST(
    new Request("http://x/api/leads/meta", { method: "POST", body: raw, headers: { "x-hub-signature-256": sig ?? sign(raw) } })
  )) as any;
};
const leads = () => db.all("leads") as any[];

describe("GET /api/leads/meta (subscribe check)", () => {
  it("echoes the challenge only for the right verify token", async () => {
    const ok = await GET(new Request(`http://x/api/leads/meta?hub.mode=subscribe&hub.verify_token=${VERIFY}&hub.challenge=42`));
    expect(ok.status).toBe(200);
    expect(await (ok as Response).text()).toBe("42");
    const bad: any = await GET(new Request("http://x/api/leads/meta?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=42"));
    expect(bad.status).toBe(403);
  });
});

describe("POST /api/leads/meta", () => {
  it("reads the lead from Meta and makes a Meta ads lead owned by Maddy", async () => {
    const r = await post(delivery(["111"]));
    expect(r.status).toBe(200);
    expect(r.body.results[0]).toMatchObject({ result: "created", leadgenId: "111" });
    expect(leads()[0]).toMatchObject({
      name: "Pat Smith",
      phone: "+12315550101",
      source: "meta-ads",
      owner: "Maddy",
      externalId: "meta:111",
      campaign: "Barn power",
      creative: "Dave",
    });
    expect(graph.calls[0]).toContain("/111?fields=");
    expect(graph.calls[0]).not.toContain(PAGE_TOKEN);
    expect(graph.auth[0]).toBe(`Bearer ${PAGE_TOKEN}`);
    expect(sent.alerts).toHaveLength(1);
  });

  it("still saves the lead when the token can't read ad names", async () => {
    graph.noNames = true;
    const r = await post(delivery(["111"]));
    expect(r.status).toBe(200);
    expect(leads()[0]).toMatchObject({ name: "Pat Smith", creative: "a1" });
    expect(leads()[0].campaign).toBeUndefined();
  });

  it("refuses an unsigned or wrongly signed delivery", async () => {
    expect((await post(delivery(["111"]), "sha256=00")).status).toBe(401);
    expect((await post(delivery(["111"]), sign(JSON.stringify(delivery(["111"])), "other"))).status).toBe(401);
    expect(leads()).toHaveLength(0);
    expect(graph.calls).toHaveLength(0);
  });

  it("answers 500 so Meta retries when the lead can't be read, and a retry makes one lead", async () => {
    graph.fail = true;
    const r = await post(delivery(["111"]));
    expect(r.status).toBe(500);
    expect(leads()).toHaveLength(0);
    expect(db.all("integrationStatus")[0].metaLastError).toContain("token expired");
    graph.fail = false;
    await post(delivery(["111"]));
    await post(delivery(["111"]));
    expect(leads()).toHaveLength(1);
  });

  it("says so when Meta isn't set up", async () => {
    await db.collection("integrationSecrets").doc("adLeads").set({});
    expect((await post(delivery(["111"]))).status).toBe(409);
  });
});
