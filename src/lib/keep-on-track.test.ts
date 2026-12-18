import { describe, it, expect } from "vitest";
import {
  REPLY_TO_THEM,
  dueReasonOf,
  formatLogForSheet,
  isDue,
  leadSaveRules,
  waitingOnUsSince,
  type Lead,
  type LeadActivity,
} from "./leads";
import { nextStepForLog, NEXT_STEP_MISSING } from "./next-step-rule";
import { firstNameOf, ownerChoices, ownsLead } from "./lead-owner";
import { staleQuoteKind } from "./quote-track";
import { buildDayReport, dayReportEmail, workedToday } from "./day-report";
import { buildMorningList, morningEmail } from "./sales-alerts";

const TODAY = "2026-12-21";
const lead = (p: Partial<Lead>): Lead =>
  ({ id: "x", name: "Test Lead", phone: "", email: "", address: "", serviceType: "", source: "phone", stage: "contacted", ...p }) as Lead;
// Noon Detroit time on a day.
const at = (d: string, hh = "17") => `${d}T${hh}:00:00.000Z`;
const fromThem = (d: string, type: LeadActivity["type"] = "text"): LeadActivity => ({ ts: at(d), type, text: "Can you come look?", dir: "in" });
const ours = (d: string, type: LeadActivity["type"] = "text", hh = "18"): LeadActivity => ({ ts: at(d, hh), type, text: "On it" });

describe("waiting on a reply from us", () => {
  it("a text from them with nothing after it is waiting, from that day", () => {
    const l = lead({ activity: [ours("2026-12-18", "text", "15"), fromThem("2026-12-19")], nextAction: "Call back", nextActionAt: "2026-12-30" });
    expect(waitingOnUsSince(l)).toBe(at("2026-12-19"));
    expect(isDue(l, TODAY)).toBe(true);
    expect(dueReasonOf(l, TODAY)).toBe(REPLY_TO_THEM);
  });

  it("our call, text or email after it answers it", () => {
    for (const t of ["call", "attempt", "text", "email"] as const) {
      const l = lead({ activity: [fromThem("2026-12-19"), ours("2026-12-19", t)], nextAction: "Call back", nextActionAt: "2026-12-30" });
      expect(waitingOnUsSince(l)).toBe("");
      expect(isDue(l, TODAY)).toBe(false);
    }
  });

  it("Done on the next action clears it (for a reply sent from Gmail)", () => {
    const done: LeadActivity = { ts: at("2026-12-19", "18"), type: "system", text: "Done: Reply to them" };
    expect(waitingOnUsSince(lead({ activity: [fromThem("2026-12-19"), done] }))).toBe("");
  });

  it("a note doesn't answer it", () => {
    const l = lead({ activity: [fromThem("2026-12-19"), ours("2026-12-19", "note")] });
    expect(waitingOnUsSince(l)).toBe(at("2026-12-19"));
  });

  it("messages before the watch started don't count", () => {
    const l = lead({ activity: [fromThem("2026-12-10")], nextAction: "Call back", nextActionAt: "2026-12-30" });
    expect(waitingOnUsSince(l)).toBe("");
    expect(isDue(l, TODAY)).toBe(false);
  });

  it("closed leads aren't due for it", () => {
    for (const stage of ["lost", "not_a_lead"] as const) {
      expect(isDue(lead({ stage, activity: [fromThem("2026-12-19")] }), TODAY)).toBe(false);
    }
  });

  it("logging a text from them sets Reply to them today", () => {
    const fresh = { stage: "contacted", nextAction: "Call back", nextActionAt: "2026-12-30" } as Parameters<typeof leadSaveRules>[0];
    const { patch } = leadSaveRules(fresh, {}, fromThem(TODAY), TODAY);
    expect(patch.nextAction).toBe(REPLY_TO_THEM);
    expect(patch.nextActionAt).toBe(TODAY);
  });

  it("a next step saved with it wins, and Gmail lines keep their own step", () => {
    const fresh = { stage: "contacted" } as Parameters<typeof leadSaveRules>[0];
    expect(leadSaveRules(fresh, { nextAction: "Walk", nextActionAt: "2026-12-22" }, fromThem(TODAY), TODAY).patch.nextAction).toBe("Walk");
    const gmail: LeadActivity = { ...fromThem(TODAY, "email"), via: "gmail" };
    expect(leadSaveRules(fresh, {}, gmail, TODAY).patch.nextAction).toBeUndefined();
  });

  it("the sheet says who spoke", () => {
    const line = formatLogForSheet({ ...fromThem("2026-12-19"), text: "Wants a price" });
    expect(line).toContain("Text from them: Wants a price");
  });
});

describe("a next step on every contact", () => {
  const entry = (type: LeadActivity["type"] = "call"): LeadActivity => ({ ts: at(TODAY), type, text: "Talked" });

  it("blocks a contact with no next step", () => {
    const l = lead({ stage: "contacted", nextAction: "Call back", nextActionAt: TODAY });
    expect(nextStepForLog(l, entry(), { text: "Call back", date: TODAY }, TODAY)).toEqual({ ok: false, why: NEXT_STEP_MISSING });
  });

  it("a typed step with a date today or later is saved with it", () => {
    const l = lead({ stage: "contacted", nextAction: "Call back", nextActionAt: TODAY });
    expect(nextStepForLog(l, entry(), { text: "Send the quote", date: "2026-12-22" }, TODAY)).toEqual({
      ok: true,
      send: { nextAction: "Send the quote", nextActionAt: "2026-12-22" },
    });
    expect(nextStepForLog(l, entry(), { text: "Send the quote", date: "" }, TODAY).ok).toBe(false);
    expect(nextStepForLog(l, entry(), { text: "", date: "2026-12-22" }, TODAY).ok).toBe(false);
    expect(nextStepForLog(l, entry(), { text: "Send it", date: "2026-12-01" }, TODAY).ok).toBe(false);
  });

  it("a step already set for a later day is enough", () => {
    const l = lead({ stage: "quoted", nextAction: "Check in", nextActionAt: "2026-12-28" });
    expect(nextStepForLog(l, entry("text"), { text: "Check in", date: "2026-12-28" }, TODAY)).toEqual({ ok: true, send: null });
  });

  it("notes, messages from them, closed leads and done jobs never need one", () => {
    const l = lead({ stage: "contacted" });
    const none = { text: "", date: "" };
    expect(nextStepForLog(l, entry("note"), none, TODAY).ok).toBe(true);
    expect(nextStepForLog(l, { ...entry("text"), dir: "in" }, none, TODAY).ok).toBe(true);
    expect(nextStepForLog(lead({ stage: "lost" }), entry(), none, TODAY).ok).toBe(true);
    expect(nextStepForLog(lead({ stage: "won", jobDoneAt: "2026-12-01" }), entry(), none, TODAY).ok).toBe(true);
  });
});

describe("lead owner", () => {
  it("matches a first name or the email name, any case", () => {
    expect(ownsLead("Maddy", { name: "Maddy Herman", email: "x@fibernorth.com" })).toBe(true);
    expect(ownsLead("maddy", { name: "", email: "maddy@fibernorth.com" })).toBe(true);
    expect(ownsLead("Maddy", { name: "Bill", email: "bill@fibernorth.com" })).toBe(false);
    expect(ownsLead("", { name: "Maddy" })).toBe(false);
  });

  it("first names for the picker, once each, with the current owner kept", () => {
    expect(firstNameOf({ email: "sam.jones@fibernorth.com" })).toBe("Sam");
    expect(ownerChoices([{ name: "Maddy Herman" }, { name: "maddy" }, { email: "bill@fibernorth.com" }], "Chris")).toEqual(["Bill", "Chris", "Maddy"]);
  });

  it("the morning email puts the rep's own leads first", () => {
    const leads = [
      lead({ id: "a", name: "Alpha", owner: "Bill", nextAction: "Call", nextActionAt: "2026-12-18" }),
      lead({ id: "b", name: "Bravo", owner: "Maddy", nextAction: "Call", nextActionAt: TODAY }),
    ];
    const m = morningEmail(buildMorningList(leads, [], TODAY), { name: "Maddy Herman", email: "maddy@fibernorth.com" });
    expect(m.text).toContain("1 of the due leads is yours, listed first");
    expect(m.text.indexOf("Bravo")).toBeLessThan(m.text.indexOf("Alpha"));
    // Nobody assigned: the old line stays.
    const none = morningEmail(buildMorningList([lead({ id: "c", nextAction: "Call", nextActionAt: TODAY })], [], TODAY), { name: "Maddy" });
    expect(none.text).toContain("everyone gets the whole list");
  });
});

describe("quotes to clean up", () => {
  const q = (createdDay: string, version = 0) => ({ createdAt: at(createdDay), version });
  it("drafts never sent after 2 days, and expired quotes, on open leads only", () => {
    expect(staleQuoteKind(q("2026-12-15"), { bucket: "draft" }, { stage: "quoted" }, TODAY)).toBe("draft");
    expect(staleQuoteKind(q("2026-12-20"), { bucket: "draft" }, { stage: "quoted" }, TODAY)).toBeNull();
    expect(staleQuoteKind(q("2026-11-01", 1), { bucket: "expired" }, { stage: "nurture" }, TODAY)).toBe("expired");
    expect(staleQuoteKind(q("2026-11-01", 1), { bucket: "expired" }, { stage: "lost" }, TODAY)).toBeNull();
    expect(staleQuoteKind(q("2026-11-01"), { bucket: "draft" }, null, TODAY)).toBeNull();
    expect(staleQuoteKind(q("2026-11-01", 1), { bucket: "waiting" }, { stage: "quoted" }, TODAY)).toBeNull();
  });
});

describe("the 3 PM check", () => {
  const maddy = "maddy@fibernorth.com";
  const leads = [
    lead({
      id: "w",
      name: "Worked Lead",
      nextAction: "Check in",
      nextActionAt: "2026-12-28",
      activity: [
        { ts: at(TODAY, "14"), type: "call", text: "Talked", by: maddy },
        { ts: at(TODAY, "15"), type: "system", text: "Done: Call back", by: maddy },
        { ts: at(TODAY, "16"), type: "call", text: "Bill called", by: "bill@fibernorth.com" },
      ],
    }),
    lead({ id: "o", name: "Overdue Lead", owner: "Maddy", nextAction: "Call back", nextActionAt: "2026-12-17" }),
    lead({ id: "r", name: "Reply Lead", activity: [fromThem(TODAY)], nextAction: "Call", nextActionAt: "2026-12-29" }),
  ];

  it("lists what each person did today, leaving Bill out", () => {
    const people = workedToday(leads, TODAY, { [maddy]: "Maddy" });
    expect(people).toEqual([{ by: maddy, name: "Maddy", leads: [{ id: "w", name: "Worked Lead", did: ["call", "done: Call back"] }] }]);
  });

  it("still due: waiting customers first, then oldest", () => {
    const r = buildDayReport(leads, [], TODAY, { [maddy]: "Maddy" });
    expect(r.due.map((d) => [d.id, d.waiting])).toEqual([
      ["r", true],
      ["o", false],
    ]);
    const m = dayReportEmail(r);
    expect(m.subject).toBe("3 PM check 12/21: Maddy worked 1, 2 still due, 1 waiting on a reply");
    expect(m.text).toContain("Customer waiting: Reply Lead: Reply to them");
    expect(m.text).toContain("Overdue Lead: Call back (since 12/17) · Maddy");
  });

  it("a quiet day says nobody logged work", () => {
    const m = dayReportEmail(buildDayReport([], [], TODAY));
    expect(m.text).toContain("Nobody logged a call, text, email or walk on a lead today.");
    expect(m.text).toContain("Nothing left on Due.");
  });
});
