"use client";

import { useMemo, useState } from "react";
import { useAuth } from "@/context/auth-provider";
import { useFirestoreCollection } from "@/hooks/use-firestore-collection";
import { ownerChoices } from "@/lib/lead-owner";
import {
  applyOwnerBackfill,
  previewOwnerBackfill,
  type OwnerBackfillPreview,
  type OwnerBackfillResult,
} from "@/actions/owner-backfill";
import { Loader2 } from "lucide-react";

/**
 * Settings card: give every open lead that has no owner one owner. Check
 * first lists the leads and saves nothing; Set applies exactly that list.
 */
export function SetLeadOwners() {
  const { getIdToken } = useAuth();
  const team = useFirestoreCollection<{ name?: string; email?: string }>("adminUsers");
  const names = useMemo(() => ownerChoices(team.data || []), [team.data]);
  const [owner, setOwner] = useState("");
  const [busy, setBusy] = useState(false);
  const [plan, setPlan] = useState<OwnerBackfillPreview | null>(null);
  const [result, setResult] = useState<OwnerBackfillResult | null>(null);
  const [error, setError] = useState("");

  const run = async (apply: boolean) => {
    setBusy(true);
    setError("");
    try {
      const token = await getIdToken();
      if (!token) throw new Error("Session expired, sign in again");
      if (apply && plan) {
        setResult(await applyOwnerBackfill(plan.planId, token));
      } else {
        setResult(null);
        setPlan(await previewOwnerBackfill(owner, token));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't set owners");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-card border border-border rounded-lg p-6 space-y-4">
      <h2 className="text-lg font-semibold">Set owner on open leads</h2>
      <p className="text-sm text-muted-foreground">
        Gives every open lead that has no owner yet the person you pick. Leads that already have an owner, finished
        jobs and closed leads are left alone. Check first lists the leads and saves nothing; Set applies exactly that
        list.
      </p>
      <div className="flex flex-wrap gap-2 items-center">
        <select
          aria-label="Owner"
          value={owner}
          onChange={(e) => {
            setOwner(e.target.value);
            setPlan(null);
            setResult(null);
          }}
          className="min-h-11 px-3 rounded-md border border-border bg-background text-sm"
        >
          <option value="">Pick a person</option>
          {names.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={busy || !owner}
          onClick={() => run(false)}
          className="min-h-11 px-4 rounded-md border border-border text-sm font-medium hover:bg-muted disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin inline" /> : "Check first"}
        </button>
        {plan && !result && plan.count > 0 && (
          <button
            type="button"
            disabled={busy}
            onClick={() => run(true)}
            className="min-h-11 px-4 rounded-md bg-primary text-primary-foreground text-sm font-medium disabled:opacity-50"
          >
            Set {plan.owner} on these {plan.count}
          </button>
        )}
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {plan && (
        <div className="text-sm space-y-2">
          <p>
            {plan.count === 0
              ? "Every open lead already has an owner."
              : `${plan.count} open lead${plan.count === 1 ? "" : "s"} with no owner would go to ${plan.owner}.`}
          </p>
          {plan.labels.length > 0 && (
            <ul className="text-xs text-muted-foreground list-disc pl-5 space-y-0.5 max-h-80 overflow-y-auto border border-border rounded-md py-2 pr-2">
              {plan.labels.map((l, i) => (
                <li key={`${i}-${l}`}>{l}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      {result && (
        <div className="text-sm space-y-2">
          <p>
            Set {result.applied}.
            {result.skipped.length > 0 && ` Skipped ${result.skipped.length}:`}
          </p>
          {result.skipped.length > 0 && (
            <ul className="text-xs text-muted-foreground list-disc pl-5 space-y-0.5 max-h-60 overflow-y-auto">
              {result.skipped.map((s, i) => (
                <li key={`${i}-${s.label}`}>
                  {s.label} ({s.reason})
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
