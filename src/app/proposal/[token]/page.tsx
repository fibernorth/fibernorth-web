import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Image from "next/image";
import { loadProposal, isExpired } from "@/lib/proposal-server";
import { formatCustomerDate, goodThroughText, money, pipeNotPriced, zeroLineLabel } from "@/lib/proposal";
import { getVisibleTestimonials } from "@/lib/server-data";
import type { Testimonial } from "@/lib/types";
import { OFFICE_PHONE } from "@/lib/bill-phone";
import { ProposalActions } from "./proposal-actions";
import { ProposalMap } from "./proposal-map";

// Customer-facing proposal. The token in the URL is the only key. Shows the
// frozen snapshot that was sent: never the rate sheet or internal notes.

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Your quote",
  robots: { index: false, follow: false },
};

/**
 * Up to 3 reviews from the site's testimonials (Admin -> Testimonials,
 * visible ones only): 4 stars and up, best first, then newest. None on file
 * means no reviews block.
 */
function pickReviews(all: Testimonial[]): Testimonial[] {
  return all
    .filter((t) => (t.text || "").trim() && Number(t.rating) >= 4)
    .sort((a, b) => Number(b.rating) - Number(a.rating) || String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, 3);
}

export default async function ProposalPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { token } = await params;
  // The office's "See what the customer sees" link: don't count it as a view.
  const preview = (await searchParams).preview === "1";
  const p = await loadProposal(token);
  if (!p) notFound();

  const expired = isExpired(p);
  const status = expired ? "expired" : p.status;
  const goodThrough = goodThroughText(p);
  const phone = p.billPhone || OFFICE_PHONE;

  if (status === "void") {
    return (
      <main className="min-h-screen bg-[#f6f5f2] text-[#1b1b1b] py-8 px-4">
        <div className="max-w-3xl mx-auto bg-white rounded-xl shadow-sm border border-black/10 p-6 sm:p-10">
          <Image src="/logo/fibernorth-logo-light.png" alt="FiberNorth Underground" width={190} height={71} priority />
          <p className="mt-6 rounded-lg bg-amber-50 border border-amber-300 p-4 text-sm">
            This quote is no longer available. Call or text Bill at {phone} and he will sort it out with you.
          </p>
        </div>
      </main>
    );
  }
  const reviews = pickReviews(await getVisibleTestimonials());
  const work = p.lines.filter((l) => l.kind !== "material");
  const materials = p.lines.filter((l) => l.kind === "material");
  // Quotes sent before this wording keep the words the customer saw.
  const newCopy = (p.copyVersion || 1) >= 2;

  return (
    <main className="min-h-screen bg-[#f6f5f2] text-[#1b1b1b] py-8 px-4 print:bg-white print:py-0">
      <div className="max-w-3xl mx-auto bg-white rounded-xl shadow-sm border border-black/10 p-6 sm:p-10 print:shadow-none print:border-0 print:p-0">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-[#E8672A] pb-4">
          <Image src="/logo/fibernorth-logo-light.png" alt="FiberNorth Underground" width={190} height={71} priority />
          <div className="text-sm text-right text-black/70 leading-snug">
            <p className="font-semibold text-black">
              Quote{p.optionLabel ? `, ${p.optionLabel}` : ""}
              {p.version > 1 ? ` (revision ${p.version})` : ""}
            </p>
            <p>Sent {formatCustomerDate(p.sentAt)}</p>
            {goodThrough && <p>Good through {goodThrough}</p>}
          </div>
        </header>

        {status === "superseded" && (
          <div className="mt-6 rounded-lg bg-amber-50 border border-amber-300 p-4 text-sm">
            This quote was replaced by a newer version.{" "}
            {p.supersededBy && (
              <a href={`/proposal/${p.supersededBy}`} className="font-semibold text-[#E8672A] underline">
                Open the latest quote
              </a>
            )}
          </div>
        )}
        {p.closedAt && (
          <div className="mt-6 rounded-lg bg-amber-50 border border-amber-300 p-4 text-sm">
            This {p.optionLabel ? "option" : "quote"} was closed. Want it after all? Call or text Bill at {phone}.
          </div>
        )}
        {p.optionLabel && !p.closedAt && status !== "accepted" && (
          <div className="mt-6 rounded-lg bg-[#E8672A]/10 border border-[#E8672A]/40 p-4 text-sm">
            This is <strong>{p.optionLabel}</strong>. We sent you more than one option for this job, each with its own
            link.{" "}
            {p.optionMode === "add"
              ? "They can be combined: approve each one you want."
              : "Pick the one you want: approving it closes the other options."}
          </div>
        )}
        {status === "expired" && (
          <div className="mt-6 rounded-lg bg-amber-50 border border-amber-300 p-4 text-sm">
            This quote was good through {goodThrough}. Call or text Bill at {phone} and we will refresh it.
          </div>
        )}

        <section className="mt-6 grid sm:grid-cols-2 gap-4 text-sm">
          <div>
            <p className="text-xs uppercase tracking-wider text-black/50">Prepared for</p>
            <p className="font-semibold">{p.customer.name}</p>
            {p.customer.address && <p>{p.customer.address}</p>}
          </div>
          <div className="sm:text-right">
            <p className="text-xs uppercase tracking-wider text-black/50">From</p>
            <p className="font-semibold">Bill Gaylord, FiberNorth Underground</p>
            <p>Williamsburg, Michigan</p>
            <p>{phone} · bill@fibernorth.com</p>
          </div>
        </section>

        <section className="mt-8">
          <h2 className="text-lg font-bold">The work</h2>
          <p className="mt-2 leading-relaxed">{p.scopeText}</p>
        </section>

        {p.annotation && (
          <section className="mt-6">
            <ProposalMap annotation={p.annotation} />
            <p className="text-xs text-black/50 mt-2">
              Map drawn from satellite imagery. Final path may shift to avoid what we find when we locate.
            </p>
          </section>
        )}

        {p.planImageUrl && (
          <section className="mt-6">
            <Image
              src={p.planImageUrl}
              alt="Plan sheet for the bore"
              width={1870}
              height={1210}
              className="w-full h-auto rounded border border-black/10"
            />
            <p className="text-xs text-black/50 mt-2">Bore plan.</p>
          </section>
        )}

        <section className="mt-8">
          <h2 className="text-lg font-bold">Price</h2>
          <table className="w-full mt-3 text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-black/50 border-b">
                <th className="py-2 font-medium">Item</th>
                <th className="py-2 font-medium text-right w-16">Qty</th>
                <th className="py-2 font-medium text-right w-28">Each</th>
                <th className="py-2 font-medium text-right w-28">Amount</th>
              </tr>
            </thead>
            <tbody>
              {[...work, ...materials].map((l, i) => (
                <tr key={i} className="border-b border-black/5">
                  <td className="py-2 pr-2">
                    {l.description || (l.kind === "material" ? "Materials" : "Work")}
                    {l.kind === "material" && <span className="text-black/40 text-xs"> (material)</span>}
                  </td>
                  {l.qty * l.unitPrice > 0 ? (
                    <>
                      <td className="py-2 text-right tabular-nums">{l.qty}</td>
                      <td className="py-2 text-right tabular-nums">{money(l.unitPrice)}</td>
                      <td className="py-2 text-right tabular-nums">{money(l.qty * l.unitPrice)}</td>
                    </>
                  ) : (
                    <td colSpan={3} className="py-2 text-right text-black/60">{zeroLineLabel(l, p.copyVersion)}</td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-4 ml-auto max-w-xs text-sm space-y-1 tabular-nums">
            <div className="flex justify-between"><span className="text-black/60">Work</span><span>{money(p.totals.work)}</span></div>
            {p.totals.materials > 0 && (
              <>
                <div className="flex justify-between"><span className="text-black/60">Materials</span><span>{money(p.totals.materials)}</span></div>
                <div className="flex justify-between"><span className="text-black/60">Sales tax (6% on materials)</span><span>{money(p.totals.tax)}</span></div>
              </>
            )}
            <div className="flex justify-between border-t border-black/20 pt-2 text-lg font-bold">
              <span>Total</span><span className="text-[#E8672A]">{money(p.totals.total)}</span>
            </div>
          </div>
          {newCopy && pipeNotPriced(p.lines) && (
            <p className="mt-3 text-sm text-right font-semibold">The pipe or conduit is extra. It is not in this total.</p>
          )}
        </section>

        {status !== "superseded" && reviews.length > 0 && (
          <section className="mt-8 print:hidden">
            <h2 className="text-lg font-bold">What customers say</h2>
              <ul className="mt-4 grid sm:grid-cols-2 gap-3">
                {reviews.map((r) => (
                  <li key={r.id} className="rounded-lg border border-black/10 bg-[#f6f5f2] p-4 text-sm">
                    <p className="text-[#F4A42B]" aria-label={`${r.rating} out of 5 stars`}>
                      {"★".repeat(Math.max(0, Math.min(5, Math.round(r.rating))))}
                    </p>
                    <p className="mt-1 leading-relaxed">&ldquo;{r.text}&rdquo;</p>
                    <p className="mt-2 text-black/60">
                      {r.name}
                      {r.location ? `, ${r.location}` : ""}
                    </p>
                  </li>
                ))}
              </ul>
          </section>
        )}

        <section className="mt-8">
          <h2 className="text-lg font-bold">Terms</h2>
          <ul className="mt-2 space-y-2 text-sm leading-relaxed list-disc pl-5 text-black/80">
            {p.terms.map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ul>
        </section>

        {(status === "sent" || status === "viewed" || status === "accepted") && (
          <section className="mt-8 print:break-inside-avoid">
            <h2 className="text-lg font-bold">What happens next</h2>
            <ol className="mt-2 space-y-2 text-sm leading-relaxed list-decimal pl-5 text-black/80">
              <li>Bill calls you to set a date.</li>
              {newCopy ? (
                <li>
                  We call in MISS DIG to mark the public lines, which takes at least 3 business days. We trace the
                  private lines we cross, if they have a wire to follow. Show us any others you know about, like
                  sprinklers or septic.
                </li>
              ) : (
                <li>
                  We call in MISS DIG to mark the public lines, which takes about three working days. Show us any
                  private lines you know about, like sprinklers or a line to the barn, and we locate those too.
                </li>
              )}
              <li>Most jobs are one day on site. If yours will take longer, we&apos;ll tell you when we set the date.</li>
              <li>We backfill the pits, bring them back to grade as best we can (no seed), and clean up before we leave.</li>
            </ol>
          </section>
        )}

        <ProposalActions
          phone={phone}
          token={token}
          status={status}
          acceptedName={p.acceptedName}
          acceptedAt={p.acceptedAt}
          closed={!!p.closedAt}
          total={money(p.totals.total)}
          preview={preview}
        />
      </div>
      <p className="text-center text-xs text-black/40 mt-6 print:hidden">FiberNorth Underground · Williamsburg, Michigan · fibernorth.com</p>
    </main>
  );
}
