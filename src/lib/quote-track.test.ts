import { describe, it, expect } from "vitest";
import { quoteTrack, trackLine } from "./quote-track";

const base = { version: 1, estimateStatus: "sent" as const, sentAt: "2026-09-24T14:00:00.000Z", createdAt: "2026-09-22T14:00:00.000Z" };

describe("quoteTrack", () => {
  it("sent and never opened, 3 business days on: nudge", () => {
    const t = quoteTrack(base, "2026-09-29");
    expect(t).toMatchObject({ bucket: "waiting", sentDay: "2026-09-24", sentAgo: 3, opens: 0, unopenedNudge: true });
    expect(trackLine(t)).toContain("Not opened yet");
  });
  it("opened: first and last open and how many", () => {
    const t = quoteTrack(
      { ...base, estimateStatus: "viewed", viewedAt: "2026-09-26T07:04:00.000Z", lastViewedAt: "2026-09-27T20:00:00.000Z", viewCount: 3 },
      "2026-09-29"
    );
    expect(t.bucket).toBe("opened");
    expect(trackLine(t)).toMatch(/Opened Sep 26.*3 opens, last Sep 27/);
  });
  it("drafts, accepted, expired", () => {
    expect(quoteTrack({ createdAt: base.createdAt, estimateStatus: "draft" }, "2026-09-29").bucket).toBe("draft");
    expect(quoteTrack({ ...base, estimateStatus: "accepted" }, "2026-09-29").bucket).toBe("accepted");
    expect(quoteTrack({ ...base, expiresAt: "2026-09-28T04:00:00.000Z" }, "2026-09-29").bucket).toBe("expired");
  });
});

describe("finished quotes", () => {
  it("a quote whose job is done is Finished", () => {
    expect(quoteTrack({ estimateStatus: "accepted", version: 1, sentAt: "2026-10-01T12:00:00Z", jobDoneAt: "2026-10-20" } as any, "2026-10-29").bucket).toBe("finished");
  });
});

describe("a quote stands where its lead says", () => {
  const today = "2026-12-02";
  const sent = { id: "q1", estimateStatus: "accepted" as const, version: 1, sentAt: "2026-10-01T12:00:00Z", createdAt: "2026-09-30T12:00:00Z" };
  it("finished job: the accepted quote is Finished even when it was never stamped", async () => {
    const { quoteTrack, trackLine } = await import("@/lib/quote-track");
    expect(quoteTrack(sent, today).bucket).toBe("accepted");
    const t = quoteTrack(sent, today, { stage: "won", jobDoneAt: "2026-10-29" });
    expect(t.bucket).toBe("finished");
    expect(trackLine(t)).toMatch(/^Job done Oct 29/);
    expect(quoteTrack(sent, today, { stage: "won" }).bucket).toBe("accepted");
    // A job sold by phone: the lead's own sent quote, when none was accepted.
    const open = { ...sent, estimateStatus: "viewed" as const, viewedAt: "2026-10-02T12:00:00Z" };
    expect(quoteTrack(open, today, { stage: "won", jobDoneAt: "2026-10-29", quoteId: "q1" }).bucket).toBe("finished");
    expect(quoteTrack(open, today, { stage: "won", jobDoneAt: "2026-10-29", quoteId: "other" }).bucket).not.toBe("finished");
  });
  it("Lost or Not a lead: its open quotes and drafts are closed", async () => {
    const { quoteTrack } = await import("@/lib/quote-track");
    const open = { ...sent, estimateStatus: "viewed" as const, viewedAt: "2026-10-02T12:00:00Z" };
    const t = quoteTrack(open, today, { stage: "lost" });
    expect(t.bucket).toBe("declined");
    expect(t.why).toMatch(/^Lead marked Lost/);
    expect(quoteTrack({ estimateStatus: "draft", createdAt: "2026-09-30T12:00:00Z" } as never, today, { stage: "not_a_lead" }).bucket).toBe("declined");
    expect(quoteTrack(open, today, { stage: "quoted" }).bucket).not.toBe("declined");
  });
});
