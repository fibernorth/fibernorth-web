import Image from "next/image";
import Link from "next/link";
import { SHOW_IS_LIVE, SHOW_PATH } from "@/lib/boring-show";

/** Home page band for the series. Renders nothing until an episode is posted. */
export function ShowBand() {
  if (!SHOW_IS_LIVE) return null;

  return (
    <section className="border-b border-border">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid md:grid-cols-2 gap-8 items-center">
        <Image
          src="/images/show/rig-and-gnorm.jpg"
          alt="Cartoon of a FiberNorth drill in the snow with a garden gnome beside it and a worm underground"
          width={1080}
          height={810}
          sizes="(min-width: 768px) 50vw, 100vw"
          className="w-full h-auto rounded-lg"
        />
        <div>
          <h2 className="text-3xl sm:text-4xl font-black">A Very Boring Show</h2>
          <p className="mt-4 text-lg text-muted-foreground">
            Never seen a directional drill work? We made a cartoon about it. It
            follows one real water line in Arcadia, start to finish. The gnome
            is made up.
          </p>
          <Link
            href={SHOW_PATH}
            className="mt-6 inline-block px-8 py-3 bg-primary text-primary-foreground font-semibold rounded-lg hover:bg-primary/90 transition-colors"
          >
            Watch the show
          </Link>
        </div>
      </div>
    </section>
  );
}
