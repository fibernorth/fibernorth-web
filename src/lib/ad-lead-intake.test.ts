import { describe, expect, it } from "vitest";
import { createHmac } from "crypto";
import {
  adExternalId,
  adLeadDocId,
  metaLeadgenChanges,
  metaSignatureOk,
  ownerForNewLead,
  parseGoogleLead,
  parseMetaLead,
  planAdLead,
  type AdLead,
} from "@/lib/ad-lead-intake";

const OPTS = { now: "2026-12-19T15:00:00.000Z", today: "2026-12-19", owner: "Maddy" };

const googleBody = {
  lead_id: "TeSter-123",
  api_version: "1.0",
  form_id: 4242,
  campaign_id: 777,
  adgroup_id: 888,
  creative_id: 999,
  google_key: "k",
  is_test: false,
  lead_submit_time: "2026-12-19 10:01:02-05:00",
  user_column_data: [
    { column_name: "Full Name", string_value: "Pat Smith", column_id: "FULL_NAME" },
    { column_name: "User Phone", string_value: "(231) 555-0101", column_id: "PHONE_NUMBER" },
    { column_name: "User Email", string_value: "Pat@Example.com", column_id: "EMAIL" },
    { column_name: "City", string_value: "Kingsley", column_id: "CITY" },
    { column_name: "Country", string_value: "US", column_id: "COUNTRY" },
    { column_name: "How long is the run?", string_value: "About 200 ft", column_id: "how_long_is_the_run" },
  ],
};

const lead = (over: Partial<AdLead> = {}): AdLead => ({
  platform: "meta",
  formLeadId: "1234567890",
  name: "Pat Smith",
  phone: "231-555-0101",
  email: "pat@example.com",
  city: "Kingsley",
  address: "Kingsley",
  answers: ["Where does the line need to go: House to barn"],
  campaign: "Barn power",
  adSet: "40 mi Williamsburg",
  creative: "Dave ad",
  formId: "55",
  submittedAt: "2026-12-19T14:59:00.000Z",
  isTest: false,
  ...over,
});

describe("parseGoogleLead", () => {
  it("reads the contact columns and keeps the form's own questions", () => {
    const a = parseGoogleLead(googleBody)!;
    expect(a).toMatchObject({
      platform: "google",
      formLeadId: "TeSter-123",
      name: "Pat Smith",
      phone: "(231) 555-0101",
      email: "pat@example.com",
      city: "Kingsley",
      campaign: "777",
      adSet: "888",
      creative: "999",
      formId: "4242",
      isTest: false,
      submittedAt: "2026-12-19T15:01:02.000Z",
    });
    expect(a.answers).toEqual(["How long is the run?: About 200 ft"]);
  });

  it("joins first and last name, flags test data, and refuses a body with no lead id", () => {
    const a = parseGoogleLead({
      lead_id: 1,
      is_test: true,
      user_column_data: [
        { column_id: "FIRST_NAME", string_value: "Pat" },
        { column_id: "LAST_NAME", string_value: "Smith" },
      ],
    })!;
    expect(a.name).toBe("Pat Smith");
    expect(a.isTest).toBe(true);
    expect(parseGoogleLead({ user_column_data: [] })).toBeNull();
  });
});

describe("Meta lead forms", () => {
  it("finds the leadgen ids in a webhook delivery, once each", () => {
    const body = {
      object: "page",
      entry: [
        {
          id: "p1",
          changes: [
            { field: "leadgen", value: { leadgen_id: "111", page_id: "p1", form_id: "f1", ad_id: "a1" } },
            { field: "leadgen", value: { leadgen_id: "111" } },
            { field: "feed", value: { post_id: "x" } },
            { field: "leadgen", value: { leadgen_id: "not-a-number" } },
          ],
        },
      ],
    };
    expect(metaLeadgenChanges(body)).toEqual([{ leadgenId: "111", pageId: "p1", formId: "f1", adId: "a1" }]);
    expect(metaLeadgenChanges({ object: "user", entry: [] })).toEqual([]);
    expect(metaLeadgenChanges(null)).toEqual([]);
  });

  it("reads a Graph API lead", () => {
    const a = parseMetaLead({
      id: "111",
      created_time: "2026-12-19T14:00:00+0000",
      field_data: [
        { name: "full_name", values: ["Pat Smith"] },
        { name: "phone_number", values: ["+12315550101"] },
        { name: "email", values: ["PAT@example.com"] },
        { name: "city", values: ["Kingsley"] },
        { name: "where_does_the_line_need_to_go?", values: ["House to barn"] },
      ],
      campaign_name: "Barn power",
      adset_name: "40 mi",
      ad_name: "Dave",
      form_id: "f1",
    })!;
    expect(a).toMatchObject({
      platform: "meta",
      formLeadId: "111",
      name: "Pat Smith",
      phone: "+12315550101",
      email: "pat@example.com",
      campaign: "Barn power",
      adSet: "40 mi",
      creative: "Dave",
      formId: "f1",
      submittedAt: "2026-12-19T14:00:00.000Z",
    });
    expect(a.answers).toEqual(["Where does the line need to go?: House to barn"]);
  });

  it("checks the delivery signature against the app secret", () => {
    const raw = '{"object":"page"}';
    const sig = "sha256=" + createHmac("sha256", "s3cret").update(raw).digest("hex");
    expect(metaSignatureOk(raw, sig, "s3cret")).toBe(true);
    expect(metaSignatureOk(raw + " ", sig, "s3cret")).toBe(false);
    expect(metaSignatureOk(raw, sig, "other")).toBe(false);
    expect(metaSignatureOk(raw, "", "s3cret")).toBe(false);
    expect(metaSignatureOk(raw, sig, "")).toBe(false);
  });
});

describe("planAdLead", () => {
  it("makes a new lead tagged with its source, campaign and owner, due today", () => {
    const p = planAdLead(lead(), [], OPTS);
    expect(p.kind).toBe("create");
    if (p.kind !== "create") return;
    expect(p.id).toBe(adLeadDocId("meta:1234567890"));
    expect(p.doc).toMatchObject({
      source: "meta-ads",
      externalId: "meta:1234567890",
      externalIds: ["meta:1234567890"],
      campaign: "Barn power",
      adSet: "40 mi Williamsburg",
      creative: "Dave ad",
      adFormId: "55",
      owner: "Maddy",
      stage: "new",
      nextAction: "Call back",
      nextActionAt: "2026-12-19",
      leadAt: "2026-12-19T14:59:00.000Z",
      sourceNotes: "Where does the line need to go: House to barn",
      touched: false,
    });
    expect(p.doc.activity?.[0].text).toBe("Lead form from Meta ads, Barn power / Dave ad");
  });

  it("does nothing for a form it already has (a platform retry)", () => {
    const p = planAdLead(lead(), [{ id: "L1", externalIds: ["sheet:x", adExternalId("meta", "1234567890")] }], OPTS);
    expect(p).toEqual({ kind: "duplicate", id: "L1" });
  });

  it("puts a form from someone already in the CRM on their lead", () => {
    const p = planAdLead(lead({ platform: "google" }), [{ id: "L1", phone: "(231) 555-0101", stage: "quoted" }], OPTS);
    expect(p.kind).toBe("match");
    if (p.kind !== "match") return;
    expect(p.by).toBe("phone");
    expect(p.addKey).toBe("google:1234567890");
    expect(p.patch).toMatchObject({ nextAction: "Call back (new Google ads form)", nextActionAt: "2026-12-19" });
    expect(p.patch.stage).toBeUndefined();
  });

  it("reopens a lost lead but leaves one closed as spam closed", () => {
    const lost = planAdLead(lead(), [{ id: "L1", email: "PAT@example.com", stage: "lost" }], OPTS);
    expect(lost.kind === "match" && lost.patch.stage).toBe("new");
    const spam = planAdLead(lead(), [{ id: "L1", email: "pat@example.com", stage: "not_a_lead", disqualifyReason: "spam" }], OPTS);
    expect(spam.kind).toBe("match");
    if (spam.kind !== "match") return;
    expect(spam.patch.stage).toBeUndefined();
    expect(spam.patch.nextAction).toBeUndefined();
  });

  it("makes a new lead when the match isn't clear (two leads, or a contractor account)", () => {
    expect(planAdLead(lead(), [{ id: "A", phone: "2315550101" }, { id: "B", email: "pat@example.com" }], OPTS).kind).toBe("create");
    expect(planAdLead(lead(), [{ id: "A", phone: "2315550101", isAccount: true }], OPTS).kind).toBe("create");
  });

  it("refuses an empty form", () => {
    expect(planAdLead(lead({ name: "", phone: "", email: "" }), [], OPTS).kind).toBe("reject");
  });
});

describe("ownerForNewLead", () => {
  it("is Maddy unless Settings names someone", () => {
    expect(ownerForNewLead(undefined)).toBe("Maddy");
    expect(ownerForNewLead("  ")).toBe("Maddy");
    expect(ownerForNewLead(" Bill ")).toBe("Bill");
  });
});
