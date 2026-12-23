import { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EpisodePlayer } from "@/components/show/episode-player";
import { COMPANY } from "@/lib/constants";
import { SHOW_CREW, SHOW_EPISODES, postedEpisodes } from "@/lib/boring-show";

export const metadata: Metadata = {
  title: "A Very Boring Show",
  description:
    "A cartoon from FiberNorth Underground that follows one real water line in Arcadia, MI, from the first call to the finished yard. See how directional drilling works.",
  alternates: { canonical: "https://fibernorth.com/very-boring-show" },
};

export default function VeryBoringShowPage() {
  const posted = postedEpisodes();
  if (posted.length === 0) notFound();

  const newestFirst = [...posted].reverse();
  const [latest, ...earlier] = newestFirst;
  const coming = SHOW_EPISODES.filter(
    (e) => !posted.some((p) => p.number === e.number)
  );

  return (
    <div className="py-12 sm:py-16">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <h1 className="text-4xl sm:text-5xl font-black tracking-tight">
          A Very <span className="text-primary">Boring</span> Show
        </h1>
        <p className="mt-4 text-lg text-muted-foreground max-w-2xl">
          One real job, from the first call to the finished yard. Robin in
          Arcadia needed water at the garden, and we ran the line under the
          driveway. The job and the review are real. The snow and the gnome are
          cartoon.
        </p>

        <section className="mt-10 grid md:grid-cols-[320px_1fr] gap-8 md:gap-12">
          <EpisodePlayer episode={latest} />
          <div className="md:py-4">
            <p className="text-sm font-semibold text-primary">
              Episode {latest.number}
              {latest.length ? `, ${latest.length}` : ""}
            </p>
            <h2 className="mt-1 text-3xl font-bold">{latest.title}</h2>
            <p className="mt-3 text-muted-foreground max-w-prose">
              {latest.lesson}
            </p>

            {coming.length > 0 && (
              <div className="mt-8 border-t border-border pt-6">
                <h3 className="font-semibold">Still to come</h3>
                <ol className="mt-3 space-y-2">
                  {coming.map((e) => (
                    <li key={e.number} className="flex gap-3 text-sm">
                      <span className="w-4 shrink-0 font-semibold text-muted-foreground">
                        {e.number}
                      </span>
                      <span>
                        <span className="font-medium">{e.title}.</span>{" "}
                        <span className="text-muted-foreground">{e.lesson}</span>
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        </section>

        {earlier.length > 0 && (
          <section className="mt-14">
            <h2 className="text-2xl font-bold">Earlier episodes</h2>
            <div className="mt-6 grid sm:grid-cols-2 lg:grid-cols-3 gap-8">
              {earlier.map((e) => (
                <div key={e.number}>
                  <EpisodePlayer episode={e} />
                  <h3 className="mt-3 font-semibold">
                    {e.number}. {e.title}
                  </h3>
                  <p className="mt-1 text-sm text-muted-foreground">{e.lesson}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="mt-14">
          <h2 className="text-2xl font-bold">Who&apos;s who</h2>
          <ul className="mt-6 grid grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-6 sm:gap-x-6">
            {SHOW_CREW.map((c) => (
              <li key={c.name}>
                <Image
                  src={c.image}
                  alt={`${c.name}, drawn as a cartoon and as a video game character`}
                  width={500}
                  height={241}
                  className="w-full h-auto rounded-md"
                />
                <p className="mt-2 font-semibold">{c.name}</p>
                <p className="text-sm text-muted-foreground">{c.role}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-14 border-t border-border pt-10">
          <blockquote className="max-w-3xl text-lg">
            &ldquo;Problem solved! They were able to run a water line from our
            existing hydrant, under our concrete driveway, under the raised bed
            - right to my garden! I couldn&apos;t be happier!&rdquo;
          </blockquote>
          <p className="mt-3 text-sm text-muted-foreground">
            Robin H., Arcadia.{" "}
            <Link href="/testimonials" className="text-primary hover:underline">
              Read more reviews
            </Link>
          </p>
          <p className="mt-8 text-muted-foreground max-w-2xl">
            Have a line to bury? Tell us where it starts, where it ends, and
            what&apos;s in the way. Estimates are free.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3">
            <Link
              href="/contact"
              className="px-8 py-3 bg-primary text-primary-foreground font-semibold rounded-md hover:bg-primary/90 transition-colors"
            >
              Ask About Your Project
            </Link>
            <a
              href={`tel:+1${COMPANY.phone.replace(/[^0-9]/g, "")}`}
              className="font-semibold text-primary hover:underline"
            >
              {COMPANY.phone}
            </a>
          </div>
        </section>
      </div>
    </div>
  );
}
