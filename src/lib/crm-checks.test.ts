import { describe, it, expect } from "vitest";
import { crmChecks } from "@/lib/crm-checks";
import type { Lead } from "@/lib/leads";
import type { QuoteRequest } from "@/lib/types";

const today = "2026-12-03";
const L = (id: string, stage: string, extra: Partial<Lead> = {}) => ({ id, name: id, stage, ...extra }) as Lead;
const Q = (id: string, extra: Partial<QuoteRequest>) => ({ id, name: id, createdAt: "2026-10-01T12:00:00Z", ...extra }) as QuoteRequest;
const sent = (extra: Partial<QuoteRequest> = {}) => ({
  estimateStatus: "sent" as const,
  version: 1,
  sentAt: "2026-10-01T12:00:00Z",
  expiresAt: "2026-10-31T23:59:59Z",
  sentTotal: 4000,
  ...extra,
});

describe("crmChecks", () => {
  const leads = [
    L("open", "quoted"),
    L("dead", "lost"),
    L("drafty", "contacted"),
    L("nothing-sent", "quoted"),
    L("sold-blank", "won"),
    L("sold-ok", "won", { saleAmount: "$3,000" }),
    L("acct", "won", { isAccount: true }),
  ];
  const quotes = [
    Q("q-exp", { leadId: "open", ...sent() }),
    Q("q-dead", { leadId: "dead", ...sent() }),
    Q("q-draft", { leadId: "drafty", estimateStatus: "draft", quotedPrice: 2000 }),
    Q("q-new-draft", { leadId: "drafty", estimateStatus: "draft", createdAt: "2026-12-01T12:00:00Z" }),
    Q("q-loose", { quotedPrice: 4583 }),
    Q("q-loose-closed", { status: "closed" }),
  ];
  const c = crmChecks(leads, quotes, today);
  const names = (k: keyof typeof c.byKind) => c.byKind[k].map((i) => i.name);

  it("flags expired quotes only on leads still open", () => {
    expect(names("expired")).toEqual(["open"]);
    expect(c.byKind.expired[0].detail).toMatch(/\$4,000\.00 · ran out/);
  });
  it("flags old drafts, quotes with no lead, Quoted with nothing sent, and sold with no amount", () => {
    expect(names("old-draft")).toEqual(["drafty"]);
    expect(names("no-lead")).toEqual(["q-loose"]);
    expect(names("quoted-not-sent")).toEqual(["nothing-sent"]);
    expect(names("won-no-sale")).toEqual(["sold-blank"]);
    expect(c.total).toBe(5);
  });
});
