import Link from "next/link";
import { Star } from "lucide-react";
import { getVisibleTestimonials } from "@/lib/server-data";

// Reviews are shown whole and word for word, so only ones short enough to fit
// are picked. The long ones stay on /testimonials.
const MAX_LENGTH = 420;

export async function CustomerReviews({ count = 2 }: { count?: number }) {
  const reviews = (await getVisibleTestimonials())
    .filter((t) => t.text && t.text.length <= MAX_LENGTH)
    .sort((a, b) => b.text.length - a.text.length)
    .slice(0, count);
  if (reviews.length === 0) return null;

  return (
    <section className="py-16 sm:py-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <h2 className="text-3xl sm:text-4xl font-bold mb-8">
          From People We&apos;ve Worked For
        </h2>
        <div className="grid md:grid-cols-2 gap-8">
          {reviews.map((t) => (
            <figure key={t.id} className="border-l-4 border-primary pl-5">
              <div className="flex gap-0.5 mb-2" role="img" aria-label={`${t.rating} out of 5 stars`}>
                {Array.from({ length: t.rating }).map((_, i) => (
                  <Star key={i} className="h-4 w-4 text-secondary fill-secondary" />
                ))}
              </div>
              <blockquote>&ldquo;{t.text}&rdquo;</blockquote>
              <figcaption className="mt-3 text-sm text-muted-foreground">
                <span className="font-semibold text-foreground">{t.name}</span>
                {t.location ? `, ${t.location}` : ""}
              </figcaption>
            </figure>
          ))}
        </div>
        <Link
          href="/testimonials"
          className="mt-8 inline-block text-primary font-medium hover:underline"
        >
          Read all the reviews
        </Link>
      </div>
    </section>
  );
}
