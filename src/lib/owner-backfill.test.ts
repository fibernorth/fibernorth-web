import { describe, expect, it } from "vitest";
import { cleanOwner, planOwnerBackfill } from "@/lib/owner-backfill";

describe("planOwnerBackfill", () => {
  const leads = [
    { id: "a", name: "Open one", stage: "new" },
    { id: "b", name: "Has owner", stage: "new", owner: "Bill" },
    { id: "c", name: "Lost", stage: "lost" },
    { id: "d", name: "Done job", stage: "won", jobDoneAt: "2026-11-01" },
    { id: "e", name: "Account", stage: "new", isAccount: true },
    { id: "f", name: "Nurture", stage: "nurture", owner: "  " },
    { id: "g", name: "Just mine", stage: "quoted", private: true },
  ];

  it("picks only open leads with no owner", () => {
    expect(planOwnerBackfill(leads, "Maddy").map((c) => c.id)).toEqual(["a", "f"]);
  });

  it("does nothing without an owner name", () => {
    expect(planOwnerBackfill(leads, "   ")).toEqual([]);
  });

  it("tidies the owner name", () => {
    expect(cleanOwner("  Maddy   H ")).toBe("Maddy H");
  });
});
