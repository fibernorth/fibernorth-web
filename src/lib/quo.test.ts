import { describe, expect, it } from "vitest";
import { buildPhoneIndex, e164, quoDialUrl, quoEventEntry, quoPatch, quoTextUrl, CALL_BACK_ACTION, TEXT_REPLY_ACTION } from "@/lib/quo";
import { quoSign, verifyQuoSignature } from "@/lib/quo-signature";
import { formatLogForSheet, hasTalked, type Lead } from "@/lib/leads";

const NOW = "2026-12-19T15:00:00.000Z";

describe("e164", () => {
  it("turns any US form into +1 and 10 digits", () => {
    expect(e164("(231) 555-0100")).toBe("+12315550100");
    expect(e164("1-231-555-0100")).toBe("+12315550100");
    expect(e164("+12315550100")).toBe("+12315550100");
    expect(e164("555-0100")).toBe("");
    expect(e164("")).toBe("");
  });
});

describe("Quo app links", () => {
  it("dials the lead from the sales line", () => {
    expect(quoDialUrl("(231) 555-0100", "231-555-0199")).toBe("openphone://dial?number=%2B12315550100&from=%2B12315550199&action=call");
  });
  it("leaves out from while the sales line is not set", () => {
    expect(quoDialUrl("231-555-0100", "")).toBe("openphone://dial?number=%2B12315550100&action=call");
  });
  it("texts the lead with the body filled in", () => {
    expect(quoTextUrl("231-555-0100", "Hi Pat, it's Maddy & crew", "231-555-0199")).toBe(
      "openphone://message?number=%2B12315550100&from=%2B12315550199&text=Hi%20Pat%2C%20it's%20Maddy%20%26%20crew"
    );
  });
});

const textEvent = (over: Record<string, unknown> = {}) => ({
  id: "evt1",
  type: "message.received",
  createdAt: "2026-12-19T14:59:00.000Z",
  data: {
    resource: { id: "m1", direction: "incoming", text: "Yes  Tuesday works", media: [], status: "received", createdAt: "2026-12-19T14:58:00.000Z", ...over },
    context: { senderIdentifier: "+12315550100", recipientIdentifiers: ["+12315550199"], phoneNumberId: "PN1" },
  },
});

const callEvent = (resource: Record<string, unknown>, external: unknown = ["+12315550100"]) => ({
  id: "evt2",
  type: "call.completed",
  data: {
    resource: { id: "c1", createdAt: "2026-12-19T14:00:00.000Z", ...resource },
    context: { participants: { workspace: ["+12315550199"], external, resolution: "available" } },
  },
});

describe("quoEventEntry", () => {
  it("logs a text from the lead", () => {
    const ev = quoEventEntry(textEvent(), NOW);
    expect(ev).toEqual({
      phone: "+12315550100",
      nextAction: TEXT_REPLY_ACTION,
      entry: { ts: "2026-12-19T14:58:00.000Z", type: "text", dir: "in", via: "quo", text: 'Texted us: "Yes Tuesday works"' },
    });
  });
  it("notes photos", () => {
    const ev = quoEventEntry(textEvent({ text: "", media: [{ type: "image/jpeg", url: "x" }, { type: "image/jpeg", url: "y" }] }), NOW);
    expect(ev?.entry.text).toBe('Texted us: "(no text)" (2 photos)');
  });
  it("logs an answered call with its length", () => {
    const ev = quoEventEntry(callEvent({ direction: "incoming", status: "answered", duration: 185 }), NOW);
    expect(ev?.entry).toMatchObject({ type: "call", dir: "in", via: "quo", text: "Called us (answered, 3 min)" });
    expect(ev?.nextAction).toBeUndefined();
  });
  it("logs a missed call, with or without a voicemail, and asks for a call back", () => {
    const vm = quoEventEntry(callEvent({ direction: "incoming", status: "unanswered", hasVoicemail: true }), NOW);
    expect(vm?.entry.text).toBe("Called us, missed, left a voicemail");
    expect(vm?.nextAction).toBe(CALL_BACK_ACTION);
    const none = quoEventEntry(callEvent({ direction: "incoming", status: "abandoned", hasVoicemail: false }), NOW);
    expect(none?.entry.text).toBe("Called us, missed, no voicemail");
  });
  it("ignores our own calls, unknown numbers and other events", () => {
    expect(quoEventEntry(callEvent({ direction: "outgoing", status: "answered" }), NOW)).toBeNull();
    expect(quoEventEntry(callEvent({ direction: "incoming", status: "answered" }, []), NOW)).toBeNull();
    expect(quoEventEntry({ type: "contact.updated", data: {} }, NOW)).toBeNull();
    expect(quoEventEntry(null, NOW)).toBeNull();
  });
});

describe("quoPatch", () => {
  const ev = quoEventEntry(textEvent(), NOW)!;
  it("puts the next action on an open lead for today", () => {
    expect(quoPatch({ stage: "contacted" }, ev, "2026-12-19")).toEqual({ nextAction: TEXT_REPLY_ACTION, nextActionAt: "2026-12-19" });
  });
  it("only logs on a won or closed lead", () => {
    expect(quoPatch({ stage: "won" }, ev, "2026-12-19")).toEqual({});
    expect(quoPatch({ stage: "lost" }, ev, "2026-12-19")).toEqual({});
  });
});

describe("Quo lines elsewhere", () => {
  it("count as the lead responding", () => {
    const ev = quoEventEntry(callEvent({ direction: "incoming", status: "unanswered", hasVoicemail: true }), NOW)!;
    expect(hasTalked({ activity: [ev.entry] } as Pick<Lead, "activity">)).toBe(true);
  });
  it("go to the sheet without a second 'from them' label", () => {
    const ev = quoEventEntry(textEvent(), NOW)!;
    expect(formatLogForSheet(ev.entry)).toMatch(/^\d+\/\d+ Texted us: "Yes Tuesday works"$/);
  });
});

describe("buildPhoneIndex", () => {
  it("matches on the last 10 digits", () => {
    const idx = buildPhoneIndex([
      { id: "a", email: "", stage: "new", phone: "(231) 555-0100" },
      { id: "b", email: "", stage: "won", phone: "1 231 555 0100" },
      { id: "c", email: "", stage: "new", phone: "" },
    ] as Array<Pick<Lead, "id" | "email" | "stage" | "phone">>);
    expect(idx.get("2315550100")?.map((l) => l.id)).toEqual(["a", "b"]);
    expect(idx.size).toBe(1);
  });
});

describe("verifyQuoSignature", () => {
  const secret = `whsec_${Buffer.from("test-signing-key-123").toString("base64")}`;
  const body = JSON.stringify(textEvent());
  const ts = "1797692400";
  const sig = quoSign(secret, "msg_1", ts, body);
  const base = { secret, id: "msg_1", timestamp: ts, body, nowSec: 1797692400 };
  it("accepts Quo's signature among several", () => {
    expect(verifyQuoSignature({ ...base, signature: `v1,bogus v1,${sig}` })).toBe(true);
  });
  it("refuses a changed body, a wrong secret, an old timestamp or no signature", () => {
    expect(verifyQuoSignature({ ...base, body: body + " ", signature: `v1,${sig}` })).toBe(false);
    expect(verifyQuoSignature({ ...base, secret: "whsec_b3RoZXI=", signature: `v1,${sig}` })).toBe(false);
    expect(verifyQuoSignature({ ...base, nowSec: 1797692400 + 301, signature: `v1,${sig}` })).toBe(false);
    expect(verifyQuoSignature({ ...base, signature: null })).toBe(false);
    expect(verifyQuoSignature({ ...base, signature: `v2,${sig}` })).toBe(false);
  });
});
