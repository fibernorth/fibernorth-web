"use client";

import { useMemo } from "react";
import { where } from "firebase/firestore";
import { Check } from "lucide-react";
import { useFirestoreCollection } from "@/hooks/use-firestore-collection";
import { useFirestoreDocument } from "@/hooks/use-firestore-document";
import { jobSteps } from "@/lib/job-steps";
import type { Lead } from "@/lib/leads";
import type { QuoteRequest } from "@/lib/types";
import { cn } from "@/lib/utils";

// Where a job stands, the same strip on the lead card and the quote page
// (src/lib/job-steps.ts). Read-only: the buttons that move a job stay where
// they are (the lead card and Installs).

export function JobStepsStrip({ lead, quotes }: { lead: Pick<Lead, "stage" | "jobScheduledAt" | "jobDoneAt" | "paidAt">; quotes: QuoteRequest[] }) {
  const s = useMemo(() => jobSteps(lead, quotes), [lead, quotes]);
  return (
    <div className="space-y-1">
      <ol className="flex flex-wrap items-center gap-1.5" aria-label="Job steps">
        {s.steps.map((st) => (
          <li
            key={st.key}
            aria-current={st.state === "next" ? "step" : undefined}
            className={cn(
              "text-xs px-2 py-1 rounded-full border inline-flex items-center gap-1 whitespace-nowrap",
              st.state === "yes" && "border-accent/50 bg-accent/10 text-accent",
              st.state === "next" && !s.closed && "border-primary bg-primary/10 text-primary font-medium",
              (st.state === "no" || st.state === "skipped" || (st.state === "next" && s.closed)) && "border-border text-muted-foreground",
              st.state === "skipped" && "border-dashed"
            )}
          >
            {st.state === "yes" && <Check className="h-3 w-3" aria-hidden />}
            {st.label}
            {st.when && <span className="font-normal opacity-80">{st.when}</span>}
            <span className="sr-only">
              {st.state === "yes" ? "(done)" : st.state === "next" ? "(next)" : st.state === "skipped" ? "(skipped)" : "(not yet)"}
            </span>
          </li>
        ))}
      </ol>
      {(s.closed || s.nextText) && (
        <p className="text-xs text-muted-foreground">{s.closed ? `Closed: ${s.closed}` : `Next: ${s.nextText}`}</p>
      )}
    </div>
  );
}

/** The strip for a quote page: loads the quote's lead and its other quotes. */
export function JobStepsForLead({ leadId }: { leadId: string }) {
  const { data: lead } = useFirestoreDocument<Omit<Lead, "id">>(`leads/${leadId}`);
  const constraints = useMemo(() => [where("leadId", "==", leadId)], [leadId]);
  const { data: quotes } = useFirestoreCollection<QuoteRequest>("quoteRequests", { constraints });
  if (!lead) return null;
  return <JobStepsStrip lead={lead as Lead} quotes={quotes} />;
}
