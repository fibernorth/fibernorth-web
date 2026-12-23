import { jsonLdScript } from "@/lib/json-ld";
import { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import {
  Check,
  X,
  Clock,
  DollarSign,
  TreePine,
  ArrowRight,
  CalendarDays,
  Ban,
} from "lucide-react";

export const metadata: Metadata = {
  title: "Trenching vs. Boring: The Real Cost",
  description:
    "Trenching looks cheaper until you add up backfill, topsoil and seed. A typical bore up to 150 ft is $3,000 plus the pipe, done in a day. See the math.",
  keywords: [
    "trenching vs boring",
    "cost to bury a line",
    "directional boring cost",
    "trenchless utility installation",
    "alternative to trenching",
    "Northern Michigan",
  ],
};

const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: [
    {
      "@type": "Question",
      name: "How much does it cost to bore a utility line instead of trenching?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "A typical directional bore up to 150 feet runs $3,000 in normal ground with a standard-size line: drilling and pulling your line through. The pipe is extra. Rock or cobble, larger pipe, and hard-to-dig pits cost more. A comparable open trench realistically runs $2,300 to $6,000 once you add machine time, backfill, topsoil, and seed, plus months of regrowth. Free estimates, no obligation.",
      },
    },
    {
      "@type": "Question",
      name: "Is directional boring cheaper than digging a trench?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Often, yes, once you count fixing the yard. Add driveway cuts, sprinkler repairs, backfill, topsoil, and seed, and the trench total lands between $2,300 and $6,000. A typical bore up to 150 feet is $3,000 in normal ground, and the pipe is extra either way. The yard between the two pits is left alone.",
      },
    },
    {
      "@type": "Question",
      name: "How long does directional boring take?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Most jobs are done in a day or less. We dig two small pits, bore the path, pull your line back through, fill the pits, and leave. Jobs are usually bored within a week of your go-ahead, depending on the crew schedule, the weather, and how fast the utilities are located (MISS DIG needs at least 3 business days).",
      },
    },
    {
      "@type": "Question",
      name: "Does boring tear up the yard?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "No. We dig two small pits, one where the drill enters and one where it exits, and we don't trench between them. If we have to cross an existing line, we dig down to it by hand so we can see it. We fill the holes back in when we're done.",
      },
    },
    {
      "@type": "Question",
      name: "Can you bore under a driveway, septic field, or trees?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Yes. That's the point of directional boring. The drill head travels underneath driveways, sidewalks, tree roots, septic tanks and drain fields, decks, and landscaping in a straight line. Nothing on the surface gets touched.",
      },
    },
    {
      "@type": "Question",
      name: "Does a deeper line cost more to install?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Not with boring. A deeper trench means a wider cut, more spoil to haul, and more money. A deeper bore costs about the same as a shallow one, so hitting frost depth for a water line doesn't change the bill.",
      },
    },
  ],
};

const trenchCosts = [
  {
    item: "Trencher or excavator & operator",
    detail: "Machine time and labor to open up 100 feet of trench",
    range: "$800 – $1,500",
  },
  {
    item: "Working around obstacles",
    detail:
      "Hand digging near tree roots, going the long way around the septic field, extra footage to get past the driveway",
    range: "$200 – $800",
  },
  {
    item: "Driveway or sidewalk crossing",
    detail: "Saw-cut, remove, and repour concrete or asphalt",
    range: "$500 – $1,500",
  },
  {
    item: "Irrigation line repairs",
    detail: "If there are sprinklers in the lawn, the trencher usually hits them more than once",
    range: "$150 – $500",
  },
  {
    item: "Backfill, compaction, & grading",
    detail: "Filling it back in right, so it doesn't settle into a ditch next spring",
    range: "$300 – $600",
  },
  {
    item: "Topsoil, then seed or sod",
    detail: "New topsoil to finish grade, then seed or sod over the scar",
    range: "$350 – $1,100",
  },
  {
    item: "Weeks of watering & waiting",
    detail:
      "Daily watering and a dirt stripe across the lawn until the new grass fills in",
    range: "Your time, all summer",
  },
];

const timeline = {
  trench: [
    { period: "Day 1–2", event: "Trench gets cut across the yard. Dirt piled on the lawn." },
    { period: "Day 2–3", event: "Utility laid, inspection, backfill and compaction" },
    { period: "Week 1", event: "Topsoil hauled in, graded, seeded" },
    { period: "Weeks 2–8", event: "Daily watering. Bare dirt stripe. Stay off the lawn." },
    { period: "Month 2–3+", event: "New grass slowly blends in. The scar fades, eventually." },
  ],
  bore: [
    { period: "Morning", event: "We show up, dig two small pits, set up the drill" },
    { period: "Midday", event: "Bore the path underground, pull your line back through" },
    { period: "Afternoon", event: "Pits filled, site cleaned up, crew gone" },
    { period: "That evening", event: "You can mow if you feel like it." },
  ],
};

const obstacles = [
  "Mature trees and their root systems",
  "Driveways and sidewalks",
  "Septic tanks and drain fields",
  "Flower beds and landscaping",
  "Irrigation and sprinkler grids",
  "Decks, patios, and fences",
];

const comparison = [
  {
    category: "Yard Damage",
    trench: "A ditch and a dirt pile the full length of the run, right through the lawn",
    bore: "Two small holes, one at each end, and no trench in between",
  },
  {
    category: "Trees & Landscaping",
    trench: "The trencher cuts roots as it goes. A mature tree doesn't always survive that",
    bore: "We drill under the roots",
  },
  {
    category: "Driveways & Sidewalks",
    trench: "Gets saw-cut, hauled off, and repoured, and the patch never quite matches",
    bore: "We go under it, so there's nothing to patch",
  },
  {
    category: "Restoration Needed",
    trench: "Backfill, compaction, topsoil, seed, and months of regrowth",
    bore: "We fill the two pits before we leave",
  },
  {
    category: "Time on Your Property",
    trench: "Days of excavation plus weeks/months of restoration",
    bore: "In and out in a day or less",
  },
  {
    category: "Irrigation Risk",
    trench: "The trencher cuts the sprinkler lines and you pay to fix them",
    bore: "We run below the sprinkler lines and never touch them",
  },
  {
    category: "Depth",
    trench: "Deeper lines mean a wider, costlier trench and more spoil to haul",
    bore: "About the same price at nearly any depth",
  },
  {
    category: "Weather Dependence",
    trench: "A wet spring turns the job into a mud pit and the schedule slides",
    bore: "We drill year-round, though bad weather can move the day",
  },
];

const steps = [
  {
    num: "1",
    title: "Call & Schedule",
    description:
      "You call us, describe the job. We schedule after MISS DIG has marked the lines, which takes at least 3 business days.",
  },
  {
    num: "2",
    title: "Setup",
    description:
      "We arrive with the drill rig, dig a small entry pit and an exit pit. If we have to cross an existing line, we dig down to it by hand first.",
  },
  {
    num: "3",
    title: "Bore",
    description:
      "The drill head goes in at a shallow angle. We steer it underground and bring it up in the other pit.",
  },
  {
    num: "4",
    title: "Pullback",
    description:
      "We attach your pipe, conduit, or cable to the drill string and pull it back through the bore hole. The utility is now installed underground.",
  },
  {
    num: "5",
    title: "Cleanup",
    description:
      "We fill the two small pits back in, clean up, and leave. The lawn between them is left alone.",
  },
];

export default function WhyTrenchlessPage() {
  return (
    <div className="py-16 sm:py-20">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(faqJsonLd) }}
      />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Hero */}
        <div className="text-center mb-16">
          <h1 className="text-4xl sm:text-5xl font-black tracking-tight">
            Need a Line Buried?{" "}
            Skip the Trench.
          </h1>
          <p className="mt-4 text-lg text-muted-foreground max-w-2xl mx-auto">
            You can bury a water, power, gas, or internet line without digging up the yard. It&apos;s called directional boring. Here&apos;s what it costs next to a trench.
          </p>
        </div>

        {/* The Real Math */}
        <section className="mb-20">
          <div className="bg-card border border-border rounded-lg p-8 sm:p-10">
            <h2 className="text-2xl sm:text-3xl font-bold mb-4">
              What a 100-Foot Trench Costs
            </h2>
            <p className="text-muted-foreground text-lg mb-8">
              Digging is only part of the bill. Here&apos;s what usually goes into 100 feet of open trench across an established lawn.
            </p>

            <div className="border border-border rounded-lg overflow-hidden mb-6">
              {trenchCosts.map((row, i) => (
                <div
                  key={row.item}
                  className={`grid sm:grid-cols-[1fr_auto] gap-2 sm:gap-6 p-4 sm:p-5 ${
                    i > 0 ? "border-t border-border" : ""
                  }`}
                >
                  <div>
                    <p className="font-semibold text-sm">{row.item}</p>
                    <p className="text-sm text-muted-foreground mt-0.5">
                      {row.detail}
                    </p>
                  </div>
                  <p className="text-sm font-semibold text-destructive sm:text-right whitespace-nowrap">
                    {row.range}
                  </p>
                </div>
              ))}
              <div className="grid sm:grid-cols-[1fr_auto] gap-2 sm:gap-6 p-4 sm:p-5 border-t-2 border-destructive/30 bg-destructive/5">
                <p className="font-bold">The real trench total</p>
                <p className="font-bold text-destructive sm:text-right sm:whitespace-nowrap">
                  $2,300 to $6,000 plus the pipe, and months for the grass to come back
                </p>
              </div>
            </div>

            <div className="bg-primary/5 border-2 border-primary/20 rounded-lg p-5 sm:p-6">
              <div className="grid sm:grid-cols-[1fr_auto] gap-2 sm:gap-6 items-center">
                <div>
                  <p className="font-bold">
                    The same 100-foot pipe, directionally bored
                  </p>
                  <p className="text-sm text-muted-foreground mt-0.5">
                    Priced for the drilling and the pull-back, at nearly any
                    depth. The pipe is extra, the same as it is with a
                    trench. The yard between the two pits is left alone.
                  </p>
                </div>
                <p className="font-bold text-primary sm:text-right sm:whitespace-nowrap text-lg">
                  $3,000 plus the pipe, done in a day or less
                </p>
              </div>
            </div>

            <p className="text-lg font-medium mt-6">
              That&apos;s toward the low end of the trench price, and the yard doesn&apos;t get torn up.
            </p>
            <p className="text-xs text-muted-foreground mt-4">
              Trench figures are illustrative, based on typical Northern
              Michigan costs. Your yard will be different, so we look at it before we give you a price.
            </p>
          </div>
        </section>

        {/* Comparison Table */}
        <section className="mb-20">
          <h2 className="text-2xl sm:text-3xl font-bold text-center mb-10">
            Trench and Bore, Side by Side
          </h2>
          <div className="space-y-4">
            {comparison.map((item) => (
              <div
                key={item.category}
                className="grid md:grid-cols-[200px_1fr_1fr] gap-4 bg-card border border-border rounded-lg p-5"
              >
                <div className="font-semibold text-sm flex items-center">
                  {item.category}
                </div>
                <div className="flex items-start gap-3">
                  <X className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
                  <span className="text-sm text-muted-foreground">
                    {item.trench}
                  </span>
                </div>
                <div className="flex items-start gap-3">
                  <Check className="h-5 w-5 text-accent shrink-0 mt-0.5" />
                  <span className="text-sm">{item.bore}</span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Timeline Comparison */}
        <section className="mb-20">
          <h2 className="text-2xl sm:text-3xl font-bold text-center mb-3">
            How Long Your Yard Is Torn Up
          </h2>
          <p className="text-center text-muted-foreground mb-10 max-w-2xl mx-auto">
            The invoice won&apos;t say how long your yard is going to look like a construction site.
          </p>
          <div className="grid md:grid-cols-2 gap-8">
            <div className="bg-destructive/5 border-2 border-destructive/20 rounded-xl p-6 sm:p-8">
              <div className="flex items-center gap-3 mb-6">
                <CalendarDays className="h-6 w-6 text-destructive" />
                <h3 className="text-xl font-bold">Open Trench</h3>
              </div>
              <ol className="space-y-4">
                {timeline.trench.map((step) => (
                  <li key={step.period} className="flex gap-4">
                    <span className="text-sm font-bold text-destructive w-24 shrink-0">
                      {step.period}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {step.event}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
            <div className="bg-primary/5 border-2 border-primary/20 rounded-xl p-6 sm:p-8">
              <div className="flex items-center gap-3 mb-6">
                <Clock className="h-6 w-6 text-primary" />
                <h3 className="text-xl font-bold">Directional Bore</h3>
              </div>
              <ol className="space-y-4">
                {timeline.bore.map((step) => (
                  <li key={step.period} className="flex gap-4">
                    <span className="text-sm font-bold text-primary w-24 shrink-0">
                      {step.period}
                    </span>
                    <span className="text-sm">{step.event}</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        {/* Obstacles */}
        <section className="mb-20">
          <div className="bg-card border border-border rounded-lg p-8 sm:p-10">
            <div className="grid lg:grid-cols-2 gap-8 items-center">
              <div>
                <h2 className="text-2xl sm:text-3xl font-bold mb-4">
                  What We Drill Under
                </h2>
                <p className="text-muted-foreground mb-4">
                  Most yards have something in the way. A trench either goes around it, which means more digging, or goes right through it.
                </p>
                <p className="font-medium">
                  We can usually drill underneath in a straight line, so the run is shorter.
                </p>
              </div>
              <ul className="grid sm:grid-cols-2 gap-3">
                {obstacles.map((obstacle) => (
                  <li
                    key={obstacle}
                    className="flex items-center gap-3 bg-background border border-border rounded-lg px-4 py-3"
                  >
                    <Ban className="h-4 w-4 text-destructive shrink-0" />
                    <span className="text-sm">{obstacle}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section className="mb-20">
          <h2 className="text-2xl sm:text-3xl font-bold text-center mb-10">
            How Directional Boring Works
          </h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-6">
            {steps.map((step, i) => (
              <div key={step.num} className="relative">
                <div className="bg-card border border-border rounded-lg p-5 h-full">
                  <div className="w-8 h-8 bg-primary rounded-full flex items-center justify-center text-primary-foreground font-bold text-sm mb-3">
                    {step.num}
                  </div>
                  <h3 className="font-semibold mb-2">{step.title}</h3>
                  <p className="text-sm text-muted-foreground">
                    {step.description}
                  </p>
                </div>
                {i < steps.length - 1 && (
                  <ArrowRight className="hidden lg:block absolute -right-3 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground/30" />
                )}
              </div>
            ))}
          </div>
        </section>

        {/* What a real job looks like */}
        <section className="mb-20">
          <h2 className="text-2xl sm:text-3xl font-bold text-center mb-3">
            What a Finished Job Actually Looks Like
          </h2>
          <div className="max-w-3xl mx-auto mb-10">
            <video
              controls
              preload="none"
              poster="/videos/bore-day-poster.jpg"
              className="w-full rounded-lg border border-border"
            >
              <source src="/videos/bore-day-27s.mp4" type="video/mp4" />
            </video>
            <p className="mt-3 text-sm text-muted-foreground text-center">
              This is 27 seconds of one of our bores. The drill sits in one spot, and we steer the head underground to a small pit at the house.
            </p>
          </div>
          <p className="text-muted-foreground text-center max-w-2xl mx-auto mb-10">
            This was a bad water line from the well to the house. We replaced it by boring under a side hill, past the gas line, the old water line, and the deck. The pictures show where we dug.
          </p>
          <div className="grid sm:grid-cols-2 gap-6">
            <figure className="bg-card border border-border rounded-lg overflow-hidden">
              <div className="relative aspect-[4/3]">
                <Image
                  src="/images/jobs/waterline-exit-yard.jpg"
                  alt="Yard with the wellhead circled near the driveway and the spot in the lawn where the bore came out"
                  fill
                  className="object-cover"
                  sizes="(max-width: 640px) 100vw, 50vw"
                />
              </div>
              <figcaption className="p-4 text-sm text-muted-foreground">
                The run started at the well (circled) and ended at the house.
                We didn&apos;t dig in between.
              </figcaption>
            </figure>
            <figure className="bg-card border border-border rounded-lg overflow-hidden">
              <div className="relative aspect-[4/3]">
                <Image
                  src="/images/jobs/waterline-pullback-slot.jpg"
                  alt="New black water line coming up out of a narrow slot in the lawn"
                  fill
                  className="object-cover"
                  sizes="(max-width: 640px) 100vw, 50vw"
                />
              </div>
              <figcaption className="p-4 text-sm text-muted-foreground">
                This is where the new line comes up.
              </figcaption>
            </figure>
            <figure className="bg-card border border-border rounded-lg overflow-hidden">
              <div className="relative aspect-[4/3]">
                <Image
                  src="/images/jobs/waterline-pit-at-house.jpg"
                  alt="Pit dug beside the house with the new line in it and dirt piled on a tarp"
                  fill
                  className="object-cover"
                  sizes="(max-width: 640px) 100vw, 50vw"
                />
              </div>
              <figcaption className="p-4 text-sm text-muted-foreground">
                The pit at the house, where the new line gets connected.
              </figcaption>
            </figure>
            <figure className="bg-card border border-border rounded-lg overflow-hidden">
              <div className="relative aspect-[4/3]">
                <Image
                  src="/images/jobs/waterline-hillside-landscaping.jpg"
                  alt="Wooded hillside with landscaping intact while the bore passes underneath"
                  fill
                  className="object-cover"
                  sizes="(max-width: 640px) 100vw, 50vw"
                />
              </div>
              <figcaption className="p-4 text-sm text-muted-foreground">
                The bore ran under this hillside.
              </figcaption>
            </figure>
          </div>
        </section>

        {/* Key Benefits */}
        <section className="mb-20">
          <div className="grid sm:grid-cols-3 gap-6">
            <div className="bg-card border border-border rounded-lg p-6 text-center">
              <Clock className="h-10 w-10 text-primary mx-auto mb-4" />
              <h3 className="text-lg font-bold mb-2">In and Out in a Day</h3>
              <p className="text-sm text-muted-foreground">
                Most jobs are done in a day or less, and usually bored within
                a week of your go-ahead.
              </p>
            </div>
            <div className="bg-card border border-border rounded-lg p-6 text-center">
              <TreePine className="h-10 w-10 text-primary mx-auto mb-4" />
              <h3 className="text-lg font-bold mb-2">No Torn-Up Yard</h3>
              <p className="text-sm text-muted-foreground">
                We don&apos;t dig between the pits, so there&apos;s not much yard to fix.
              </p>
            </div>
            <div className="bg-card border border-border rounded-lg p-6 text-center">
              <DollarSign className="h-10 w-10 text-primary mx-auto mb-4" />
              <h3 className="text-lg font-bold mb-2">Often About the Same Money</h3>
              <p className="text-sm text-muted-foreground">
                You aren&apos;t paying for topsoil, seed, or sprinkler repairs afterward, and that&apos;s a big part of what a trench costs.
              </p>
            </div>
          </div>
        </section>

        {/* CTA */}
        <section className="text-center bg-card border border-border rounded-lg p-10">
          <h2 className="text-2xl font-bold">
            Got a Line to Bury?
          </h2>
          <p className="mt-2 text-muted-foreground">
            Estimates are free. Tell us where it starts and where it needs to end up.
          </p>
          <Link
            href="/contact"
            className="inline-block mt-6 px-8 py-3 bg-primary text-primary-foreground font-semibold rounded-md hover:bg-primary/90 transition-colors"
          >
            Ask About Your Project
          </Link>
          <p className="mt-4 text-sm text-muted-foreground">
            Still have questions? Check the{" "}
            <Link href="/faq" className="text-primary hover:underline">
              FAQ
            </Link>{" "}
            for answers on cost, depth, MISS DIG, and scheduling.
          </p>
        </section>
      </div>
    </div>
  );
}
