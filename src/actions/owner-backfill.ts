"use server";

import { getFirestore } from "firebase-admin/firestore";
import { initializeAdminApp } from "@/services/firebase-admin";
import { verifyOwnerCaller } from "@/lib/server-action-auth";
import { ownerChoices } from "@/lib/lead-owner";
import { cleanOwner, planOwnerBackfill, type OwnerBackfillLead } from "@/lib/owner-backfill";

// Settings tool: give every open lead with no owner the same owner.
// previewOwnerBackfill() changes nothing and stores the list at
// repairRuns/{planId}; applyOwnerBackfill(planId) sets the owner on exactly
// those leads, skipping any that got an owner or left the open stages since.

export interface OwnerBackfillPreview {
  planId: string;
  owner: string;
  count: number;
  labels: string[];
}

export interface OwnerBackfillResult {
  planId: string;
  applied: number;
  skipped: Array<{ label: string; reason: string }>;
}

const AT_A_TIME = 10;

export async function previewOwnerBackfill(owner: string, authToken: string): Promise<OwnerBackfillPreview> {
  const caller = await verifyOwnerCaller(authToken);
  const who = cleanOwner(typeof owner === "string" ? owner : "");
  if (!who) throw new Error("Pick who should own the leads.");
  const store = getFirestore(initializeAdminApp());
  const [team, leadSnap] = await Promise.all([
    store.collection("adminUsers").get(),
    store.collection("leads").select("name", "stage", "jobDoneAt", "isAccount", "private", "owner").get(),
  ]);
  const choices = ownerChoices(team.docs.map((d) => d.data() as { name?: string; email?: string }));
  if (!choices.some((c) => c.toLowerCase() === who.toLowerCase())) {
    throw new Error(`${who} isn't on the team list. Pick a name from the list.`);
  }
  const leads: OwnerBackfillLead[] = leadSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<OwnerBackfillLead, "id">) }));
  const changes = planOwnerBackfill(leads, who);
  const ref = store.collection("repairRuns").doc();
  await ref.set({
    kind: "lead-owner",
    status: "preview",
    owner: who,
    by: caller.email || caller.uid,
    at: new Date().toISOString(),
    changes,
  });
  return { planId: ref.id, owner: who, count: changes.length, labels: changes.map((c) => c.label) };
}

export async function applyOwnerBackfill(planId: string, authToken: string): Promise<OwnerBackfillResult> {
  const caller = await verifyOwnerCaller(authToken);
  if (!planId || typeof planId !== "string" || planId.includes("/")) throw new Error("Bad plan id");
  const store = getFirestore(initializeAdminApp());
  const planRef = store.collection("repairRuns").doc(planId);

  // Claim the plan first, so two taps can't apply it twice.
  const plan = await store.runTransaction(async (tx) => {
    const snap = await tx.get(planRef);
    if (!snap.exists) throw new Error("That check wasn't found. Run Check first again.");
    const d = snap.data() as { kind?: string; status: string; owner: string; changes: Array<{ id: string; label: string }> };
    if (d.kind !== "lead-owner") throw new Error("That isn't an owner check. Run Check first again.");
    if (d.status !== "preview") throw new Error("That check was already applied. Run Check first again.");
    tx.update(planRef, { status: "applying", appliedBy: caller.email || caller.uid });
    return d;
  });

  const skipped: OwnerBackfillResult["skipped"] = [];
  let applied = 0;
  const changes = plan.changes || [];
  try {
    for (let i = 0; i < changes.length; i += AT_A_TIME) {
      await Promise.all(
        changes.slice(i, i + AT_A_TIME).map(async (c) => {
          const ref = store.collection("leads").doc(c.id);
          const ok = await store.runTransaction(async (tx) => {
            const snap = await tx.get(ref);
            if (!snap.exists) return "gone";
            const cur = { id: c.id, ...(snap.data() as Omit<OwnerBackfillLead, "id">) };
            // Still open and still nobody's: otherwise leave it as it is now.
            if (planOwnerBackfill([cur], plan.owner).length === 0) return "changed";
            tx.update(ref, { owner: plan.owner });
            return "ok";
          });
          if (ok === "ok") applied += 1;
          else skipped.push({ label: c.label, reason: ok === "gone" ? "the lead was deleted" : "it got an owner or closed since the check" });
        })
      );
    }
  } finally {
    await planRef.update({ status: "applied", appliedAt: new Date().toISOString(), applied, skipped });
  }
  return { planId, applied, skipped };
}
