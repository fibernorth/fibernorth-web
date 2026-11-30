import { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Wifi, Cable, Radar, Building2, Phone, Check, FileCheck, Snowflake } from "lucide-react";
import { COMPANY } from "@/lib/constants";

export const metadata: Metadata = {
  title: { absolute: "Fiber Construction Subcontractor | Northern Michigan" },
  description:
    "Fiber construction subcontractor for ISPs and telecoms: mainline boring, FTTP drops, conduit, blowing and splicing. 5 drills, Northern Michigan, since 2011.",
};

const capabilities = [
  {
    icon: Cable,
    title: "Mainline & Backbone",
    description:
      "Long-run directional boring in the public right-of-way for backbone and distribution, with pullback up to 6\" product. Five drills, including rigs sized for multi-mile builds, so mainline and drops run at the same time.",
  },
  {
    icon: Wifi,
    title: "FTTP Drops & Laterals",
    description:
      "Residential and commercial drops installed clean, under lawns, driveways, and landscaping. Property owners stay on your side, which matters when the next street over is watching your build.",
  },
  {
    icon: Radar,
    title: "Blowing & Splicing",
    description:
      "Fiber blowing equipment for long-distance installs, plus fusion splicing, testing, and repair. The crew that put the duct in the ground can hand you lit fiber.",
  },
  {
    icon: FileCheck,
    title: "Right-of-Way & Permits",
    description:
      "We work in county road commission right-of-way and utility easements all season, and we handle the permit coordination that goes with it. After more than a decade of working these counties, the road commissions know who we are.",
  },
  {
    icon: Building2,
    title: "Locating & Hydrovac",
    description:
      "MISS DIG 811 compliant on every bore, with a locating specialist on staff. Where existing utilities cross the bore path, our hydrovac exposes them before the drill head gets there.",
  },
  {
    icon: Snowflake,
    title: "Year-Round Construction",
    description:
      "Frozen ground doesn't stop a directional drill. We keep crews boring through Northern Michigan winters, so your build schedule doesn't lose four months a year.",
  },
];

const projects = [
  {
    title: "Mesick FTTH Build",
    detail:
      "145,000 feet of duct installed in three and a half months for a regional network contractor, plus 150+ individual home drops. Every foot GPS-tracked with our Bore-ON system.",
  },
  {
    title: "Winter Fiber Build",
    detail:
      "110,000 feet of conduit installed through the winter months for a local internet provider, across Missaukee and Benzie Counties. The schedule held all season.",
  },
  {
    title: "8-Mile Dual Fiber Backbone",
    detail:
      "Dual robust fiber networks connecting tribal complexes across the Grand Traverse region for the Grand Traverse Band.",
  },
  {
    title: "~25 Cell Tower Connections",
    detail:
      "Fiber connections to approximately 25 cell towers across Northern Michigan for a major carrier.",
  },
  {
    title: "Grand Traverse Commons FTTP",
    detail:
      "Fiber to the premises throughout the historic Grand Traverse Commons development in Traverse City.",
  },
  {
    title: "Resort Campus Fiber",
    detail:
      "Fiber infrastructure serving WiFi across the condo buildings of the Grand Traverse Resort property.",
  },
];

// Our own job photos (cleaned copies; sources in marketing/photos/).
const fieldPhotos = [
  {
    src: "/images/fiber/drill-roadside-setup.jpg",
    alt: "Directional drill set up at a road corner with utility locate flags in the grass and two crew members in hi-vis",
    caption: "Drill set up in the right-of-way, locates flagged before the head goes in.",
    position: "object-[15%_50%]",
  },
  {
    src: "/images/fiber/conduit-reels-roadside.jpg",
    alt: "Reels of orange conduit on a trailer with three lines paying out along a road shoulder",
    caption: "Three ducts paying out for a mainline pull.",
    position: "object-center",
  },
  {
    src: "/images/fiber/pedestal-open-conduits.jpg",
    alt: "Open pedestal showing three orange conduits, tagged, with the drop cable coiled above",
    caption: "Conduits stubbed up and tagged, drop coiled for the splicer.",
    position: "object-center",
  },
  {
    src: "/images/fiber/pedestals-woods.jpg",
    alt: "Two green pedestals and a fiber marker post set at the edge of the woods with the ground backfilled",
    caption: "Pedestals set and backfilled on a wooded lot.",
    position: "object-center",
  },
  {
    src: "/images/fiber/fiber-box-pole-barn.jpg",
    alt: "Fiber box mounted on a pole barn wall with a conduit riser and a coil of slack",
    caption: "A drop finished at the building: riser, box and slack.",
    position: "object-top",
  },
  {
    src: "/images/fiber/pedestal-woods-edge.jpg",
    alt: "Pedestal set at the edge of a wooded lot with the ground graded around it",
    caption: "Pedestal set, ground graded back.",
    position: "object-center",
  },
];

export default function FiberConstructionPage() {
  return (
    <div className="py-16 sm:py-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Hero */}
        <div className="max-w-3xl mb-14">
          <p className="text-sm font-semibold uppercase tracking-wider text-primary mb-4">
            For ISPs, Telecoms &amp; Municipalities
          </p>
          <h1 className="text-3xl sm:text-5xl font-black tracking-tight">
            Fiber Construction Is Where We Started
          </h1>
          <p className="mt-5 text-lg text-muted-foreground leading-relaxed">
            FiberNorth was founded in 2011 by the president of an ISP to build
            the underground infrastructure fiber internet needed in Northern
            Michigan. It&apos;s in the name. Mainline in the county
            right-of-way, FTTP drops to the meter, blowing and splicing behind
            the drill. We&apos;ve been putting fiber in the ground here for
            over a decade, on builds of every size.
          </p>
          <div className="mt-8 flex flex-col sm:flex-row gap-4">
            <a
              href={`tel:+1${COMPANY.phone.replace(/[^0-9]/g, "")}`}
              className="flex items-center justify-center gap-2 px-8 py-3 bg-primary text-primary-foreground font-semibold rounded-lg hover:bg-primary/90 transition-colors"
            >
              <Phone className="h-4 w-4" />
              Talk Builds: {COMPANY.phone}
            </a>
            <Link
              href="/contact"
              className="px-8 py-3 border border-border font-medium rounded-lg hover:bg-muted transition-colors text-center"
            >
              Request a Bid
            </Link>
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
            <span className="flex items-center gap-2">
              <Check className="h-4 w-4 text-accent" />
              Fully licensed &amp; insured
            </span>
            <span className="flex items-center gap-2">
              <Check className="h-4 w-4 text-accent" />
              MISS DIG 811 compliant
            </span>
            <span className="flex items-center gap-2">
              <Check className="h-4 w-4 text-accent" />
              5 drills + hydrovac, owned not rented
            </span>
          </div>
        </div>

        {/* Capabilities */}
        <div className="grid sm:grid-cols-2 gap-6 mb-16">
          {capabilities.map((cap) => (
            <div key={cap.title} className="bg-card border border-border rounded-xl p-7">
              <div className="flex items-center gap-3 mb-3">
                <div className="w-10 h-10 bg-primary/10 rounded-lg flex items-center justify-center">
                  <cap.icon className="h-5 w-5 text-primary" />
                </div>
                <h2 className="font-bold">{cap.title}</h2>
              </div>
              <p className="text-sm text-muted-foreground leading-relaxed">
                {cap.description}
              </p>
            </div>
          ))}
        </div>

        {/* From the field */}
        <div className="mb-16">
          <h2 className="text-2xl font-bold mb-2">
            From the <span className="text-primary">Field</span>
          </h2>
          <p className="text-muted-foreground mb-8 max-w-2xl">
            Our crews, our equipment, our jobs. Mainline in the right-of-way
            down to the box on the building.
          </p>
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
            {fieldPhotos.map((photo) => (
              <figure key={photo.src} className="bg-card border border-border rounded-xl overflow-hidden">
                <div className="relative aspect-[4/5]">
                  <Image
                    src={photo.src}
                    alt={photo.alt}
                    fill
                    className={`object-cover ${photo.position}`}
                    sizes="(max-width: 1024px) 50vw, 33vw"
                  />
                </div>
                <figcaption className="p-3 sm:p-4 text-sm text-muted-foreground">{photo.caption}</figcaption>
              </figure>
            ))}
          </div>
        </div>

        {/* Track record */}
        <div className="mb-16">
          <h2 className="text-2xl font-bold mb-2">
            Fiber Work We&apos;ve <span className="text-primary">Put in the Ground</span>
          </h2>
          <p className="text-muted-foreground mb-8 max-w-2xl">
            A few of the larger builds. More scopes, locations, and photos are
            on our <Link href="/projects" className="text-primary underline hover:text-primary/80">projects page</Link>.
          </p>
          <div className="grid sm:grid-cols-2 gap-6">
            {projects.map((p) => (
              <div key={p.title} className="bg-card border border-border rounded-xl p-6">
                <h3 className="font-semibold mb-2">{p.title}</h3>
                <p className="text-sm text-muted-foreground">{p.detail}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Why a sub matters */}
        <div className="bg-card border border-border rounded-xl p-8 sm:p-10 mb-16">
          <h2 className="text-2xl font-bold mb-4">
            A Boring Sub Who Understands Fiber
          </h2>
          <p className="text-muted-foreground max-w-3xl">
            We were built by fiber people, so we know what a make-ready delay
            costs you, why the drop count matters more than the footage, and
            what a missed in-service date does to your subscriber commitments.
            We show up with our own equipment, keep the schedule, and leave
            property owners happy instead of calling your office. Multi-mile
            backbone or a neighborhood of drops, one sub covers the bore, the
            blow, and the splice.
          </p>
          <p className="text-muted-foreground max-w-3xl mt-4">
            The unglamorous parts are handled too. Permit coordination with the
            road commission, MISS DIG tickets, easement work where the plat
            says one thing and the ground says another, and hydrovac potholing
            wherever the locate marks cross the bore path. You get production
            footage without the damage claims.
          </p>
        </div>

        {/* CTA */}
        <div className="text-center bg-card border border-border rounded-xl p-10">
          <h2 className="text-2xl font-bold">Have a build coming up?</h2>
          <p className="mt-2 text-muted-foreground">
            Send us the scope and we&apos;ll get you a bid. Or just call — we
            answer.
          </p>
          <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link
              href="/contact"
              className="px-8 py-3 bg-primary text-primary-foreground font-semibold rounded-lg hover:bg-primary/90 transition-colors"
            >
              Request a Bid
            </Link>
            <a
              href={`tel:+1${COMPANY.phone.replace(/[^0-9]/g, "")}`}
              className="flex items-center gap-2 px-8 py-3 border border-border font-medium rounded-lg hover:bg-muted transition-colors"
            >
              <Phone className="h-4 w-4" />
              {COMPANY.phone}
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
