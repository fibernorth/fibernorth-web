"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ChevronDown, ClipboardCheck } from "lucide-react";
import { CRM_CHECK_FIX, CRM_CHECK_TITLES, crmChecks, type CrmCheckKind } from "@/lib/crm-checks";
import type { Lead } from "@/lib/leads";
import type { QuoteRequest } from "@/lib/types";
import { cn } from "@/lib/utils";

// "Needs fixing": records where the lead and its quotes don't tell the same
// story (src/lib/crm-checks.ts). Each row opens the one place to fix it, and
// drops off the list once it is. Hidden when there's nothing.

const ROWS = 6;

export function CrmChecksCard({ leads, quotes, today }: { leads: Lead[]; quotes: QuoteRequest[]; today: string }) {
  const checks = useMemo(() => crmChecks(leads, quotes, today), [leads, quotes, today]);
  const [open, setOpen] = useState<CrmCheckKind | null>(null);
  const [all, setAll] = useState(false);
  if (checks.total === 0) return null;
  const kinds = (Object.keys(CRM_CHECK_TITLES) as CrmCheckKind[]).filter((k) => checks.byKind[k].length > 0);
  return (
    <div className="bg-card border border-border rounded-lg p-4 space-y-2">
      <h2 className="font-semibold flex items-center gap-2">
        <ClipboardCheck className="h-4 w-4 text-secondary" /> Needs fixing ({checks.total})
      </h2>
      <ul className="divide-y divide-border">
        {kinds.map((k) => {
          const items = checks.byKind[k];
          const isOpen = open === k;
          const dollars = items.reduce((t, i) => t + i.dollars, 0);
          const shown = isOpen ? (all ? items : items.slice(0, ROWS)) : [];
          return (
            <li key={k} className="py-2">
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => {
                  setOpen(isOpen ? null : k);
                  setAll(false);
                }}
                className="w-full flex items-center justify-between gap-3 text-left min-h-11 sm:min-h-0"
              >
                <span className="text-sm">
                  <span className="font-medium">{CRM_CHECK_TITLES[k]}</span>{" "}
                  <span className="text-muted-foreground">
                    ({items.length}
                    {dollars > 0 ? `, $${Math.round(dollars).toLocaleString("en-US")}` : ""})
                  </span>
                </span>
                <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-180")} />
              </button>
              {isOpen && (
                <div className="mt-1 space-y-1">
                  <p className="text-xs text-muted-foreground">{CRM_CHECK_FIX[k]}</p>
                  <ul className="space-y-1">
                    {shown.map((i) => (
                      <li key={i.href + i.name} className="text-sm flex flex-wrap items-baseline gap-x-2">
                        <Link href={i.href} className="text-primary hover:underline font-medium">
                          {i.name}
                        </Link>
                        <span className="text-muted-foreground">{i.detail}</span>
                      </li>
                    ))}
                  </ul>
                  {!all && items.length > ROWS && (
                    <button type="button" onClick={() => setAll(true)} className="text-xs underline text-muted-foreground">
                      Show all {items.length}
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
