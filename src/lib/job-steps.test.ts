import { describe, it, expect } from "vitest";
import { jobSteps } from "@/lib/job-steps";

const states = (s: ReturnType<typeof jobSteps>) => s.steps.map((x) => x.state).join(",");

describe("jobSteps", () => {
  it("walks a job from quote to paid", () => {
    expect(jobSteps({ stage: "contacted" }, []).nextText).toBe("Send the quote");
    const sent = { version: 1, sentAt: "2026-10-01T12:00:00Z", estimateStatus: "sent" as const };
    expect(states(jobSteps({ stage: "quoted" }, [sent]))).toBe("yes,next,no,no,no,no");
    const acc = { ...sent, estimateStatus: "accepted" as const, acceptedAt: "2026-10-05T12:00:00Z" };
    const sold = jobSteps({ stage: "won" }, [acc]);
    expect(states(sold)).toBe("yes,yes,next,no,no,no");
    expect(sold.nextText).toBe("Enter the MISS DIG ticket");
    expect(sold.steps[1].when).toBe("10/5");
    const paid = jobSteps({ stage: "won", jobScheduledAt: "2026-10-20", jobDoneAt: "2026-10-21", paidAt: "2026-10-30" }, [{ ...acc, missDigStatus: "entered" }]);
    expect(states(paid)).toBe("yes,yes,yes,yes,yes,yes");
    expect(paid.nextText).toBe("");
  });
  it("a job done without a ticket or a calendar date shows those as skipped, not as to-do", () => {
    const s = jobSteps({ stage: "won", jobDoneAt: "2026-10-29" }, []);
    expect(states(s)).toBe("skipped,yes,skipped,skipped,yes,next");
    expect(s.nextText).toBe("Collect, then mark it paid");
  });
  it("a closed lead stops", () => {
    const s = jobSteps({ stage: "lost" }, [{ version: 1, sentAt: "2026-10-01T12:00:00Z" }]);
    expect(s.closed).toBe("Lost");
    expect(s.nextText).toBe("");
  });
});
