"use client";

import { Paperclip } from "lucide-react";
import { QuoteMapViewer } from "@/components/admin/quote-map-viewer";
import type { Lead } from "@/lib/leads";

// What the person drew and attached on the website interest form, shown on
// the lead so whoever calls them can look at it first. The first quote
// started from the lead gets a copy (createQuoteForLead).

function sentOn(iso: string | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export function LeadDrawing({ lead }: { lead: Lead }) {
  const photos = (lead.sitePhotos || []).filter((u) => typeof u === "string" && u.startsWith("https://"));
  if (!lead.siteDrawing && photos.length === 0) return null;
  const when = sentOn(lead.siteDrawingAt);
  return (
    <div className="space-y-2 border-t border-border pt-3">
      <p className="text-xs text-muted-foreground uppercase tracking-wider">What they sent from the website</p>
      {lead.siteDrawing && (
        <QuoteMapViewer annotation={lead.siteDrawing} defaultOpen title={when ? `Their drawing (${when})` : "Their drawing"} />
      )}
      {photos.length > 0 && (
        <ul className="space-y-1 text-sm">
          {photos.map((u, i) => (
            <li key={u}>
              <a href={u} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline inline-flex items-center gap-1">
                <Paperclip className="h-3.5 w-3.5" />
                {photos.length > 1 ? `Photo or plan ${i + 1}` : "Their photo or plan"}
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
