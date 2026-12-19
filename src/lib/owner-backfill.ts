import { DUE_STAGES, isDoneJob, type LeadStage } from "@/lib/leads";
import { OWNER_MAX } from "@/lib/lead-owner";

// One-time owner fill for leads saved before the owner field existed:
// every open lead (a Due stage, not a finished job, not an account, not
// marked "Just mine") that
// has no owner gets one. Leads that already have an owner are left alone.

export interface OwnerBackfillLead {
  id: string;
  name?: string;
  stage?: string;
  jobDoneAt?: string;
  isAccount?: boolean;
  private?: boolean;
  owner?: string | null;
}

export interface OwnerBackfillChange {
  id: string;
  label: string;
}

/** The owner name as it is saved: spaces tidied, cut to OWNER_MAX. */
export function cleanOwner(owner: string): string {
  return owner.replace(/\s+/g, " ").trim().slice(0, OWNER_MAX);
}

/** Open leads with no owner yet, each to be given `owner`. */
export function planOwnerBackfill(leads: OwnerBackfillLead[], owner: string): OwnerBackfillChange[] {
  const who = cleanOwner(owner);
  if (!who) return [];
  const out: OwnerBackfillChange[] = [];
  for (const l of leads) {
    if (l.isAccount) continue;
    if (l.private) continue; // "Just mine": only owners can see it, so it stays theirs
    if (!DUE_STAGES.includes(l.stage as LeadStage)) continue;
    if (isDoneJob(l)) continue;
    if ((l.owner || "").trim()) continue;
    out.push({ id: l.id, label: `${l.name || l.id} (${l.stage})` });
  }
  return out;
}
