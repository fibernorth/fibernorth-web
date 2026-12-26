import { jsonLdScript } from "@/lib/json-ld";
import { ShowBand } from "@/components/show/show-band";
import Link from "next/link";
import Image from "next/image";
import { CustomerReviews } from "@/components/customer-reviews";
import { COMPANY, SERVICE_COUNTIES, SERVICES, TRUST_SIGNALS } from "@/lib/constants";

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "LocalBusiness",
  name: "FiberNorth Underground",
  alternateName: "FiberNorth, Inc.",
  description: "Professional directional drilling and trenchless utility installations in Northern Michigan.",
  url: "https://fibernorth.com",
  telephone: "+12312640757",
  email: "office@fibernorth.com",
  address: {
    "@type": "PostalAddress",
    streetAddress: "6227 Arnold Rd",
    addressLocality: "Williamsburg",
    addressRegion: "MI",
    postalCode: "49690",
    addressCountry: "US",
  },
  geo: { "@type": "GeoCoordinates", latitude: 44.7631, longitude: -85.3935 },
  openingHoursSpecification: {
    "@type": "OpeningHoursSpecification",
    dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
    opens: "07:00",
    closes: "14:00",
  },
  areaServed: SERVICE_COUNTIES.map((c) => ({ "@type": "AdministrativeArea", name: `${c} County, MI` })),
  serviceType: [
    "Directional Drilling",
    "Trenchless Installation",
    "Underground Utilities",
    "Trenching Alternative",
    "Water Line Installation",
    "Underground Power Lines",
    "Gas Line Installation",
    "Underground Internet Cable",
    "Fiber Optic Construction",
    "Fiber Splicing",
  ],
  knowsAbout: [
    "Directional drilling",
    "Horizontal directional drilling",
    "Directional boring",
    "Trenchless utility installation",
    "Fiber optic construction",
  ],
  image: "https://fibernorth.com/opengraph-image.png",
  priceRange: "$$",
};
import {
  Droplets,
  Container,
  CloudRain,
  Zap,
  Flame,
  Sprout,
  Wifi,
  Route,
  Shield,
  MapPin,
  Radar,
  FileText,
  ArrowRight,
  Phone,
} from "lucide-react";

const iconMap: Record<string, React.ComponentType<{ className?: string }>> = {
  Droplets,
  Container,
  CloudRain,
  Zap,
  Flame,
  Sprout,
  Wifi,
  Route,
  Shield,
  MapPin,
  Radar,
  FileText,
};

const WHO = [
  {
    title: "Homeowners",
    text: "Water, power, gas, or internet out to the garage or pole barn.",
    src: "/images/home/fiber-box-pole-barn.jpg",
    alt: "Fiber box and conduit on the side of a pole barn",
    href: "/services",
    link: "Lines we bury",
  },
  {
    title: "Builders & Contractors",
    text: "If you need a boring sub, call us. We usually bore within a week of the go-ahead.",
    src: "/images/home/pedestal-open.jpg",
    alt: "Open fiber pedestal with orange conduits coming up and cable coiled inside",
    href: "/for-contractors",
    link: "For contractors",
  },
  {
    title: "Farmers",
    text: "We bore irrigation lines under your fields, so you can keep working while we're there.",
    src: "/images/home/handhole-farm.jpg",
    alt: "Marker post and buried access box in a rural yard with sheds behind it",
    href: "/services/irrigation",
    link: "Irrigation lines",
  },
  {
    title: "ISPs & Telecom",
    text: "This is where we started. Mainline, FTTP drops, blowing, and splicing.",
    src: "/images/home/conduit-reels.jpg",
    alt: "Reels of orange conduit on a trailer, paying out along a road",
    href: "/fiber-construction",
    link: "Fiber construction",
  },
];

// The reviews come from the site admin, so pick up new ones without a deploy.
export const revalidate = 60;

export default function HomePage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }}
      />
      {/* Hero: words on a solid panel, our own drill beside them */}
      <section className="bg-foreground text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 lg:py-20 grid lg:grid-cols-2 gap-8 lg:gap-12 items-center">
          <div>
            <h1 className="text-4xl sm:text-5xl font-black tracking-tight">
              Bury a New Line Without Digging Up Your Yard
            </h1>
            <p className="mt-5 text-lg sm:text-xl text-white/85">
              We use{" "}
              <Link
                href="/directional-drilling"
                className="text-white underline decoration-primary underline-offset-4 hover:text-primary"
              >
                directional drilling
              </Link>{" "}
              to go under your lawn, trees, and driveway and pull the line
              through. Water, power, gas, septic, or internet. We work all over
              Northern Michigan out of our shop in Williamsburg.
            </p>
            <p className="mt-4 text-lg font-semibold text-white">
              A typical bore up to 150 ft is $3,000 plus the pipe, and takes a
              day or less. Estimates are free.
            </p>
            <div className="mt-7 flex flex-col sm:flex-row items-stretch sm:items-start gap-3 sm:gap-4">
              <a
                href={`tel:+1${COMPANY.phone.replace(/[^0-9]/g, "")}`}
                className="inline-flex items-center justify-center gap-2 px-8 py-3 bg-white text-foreground font-semibold rounded-lg hover:bg-white/90 transition-colors text-lg"
              >
                <Phone className="h-5 w-5" />
                Call {COMPANY.phone}
              </a>
              <Link
                href="/contact"
                className="text-center px-8 py-3 bg-primary text-primary-foreground font-semibold rounded-lg hover:bg-primary/90 transition-colors text-lg"
              >
                Ask About Your Project
              </Link>
            </div>
          </div>
          <div className="relative w-full aspect-[3/2] rounded-lg overflow-hidden">
            <Image
              src="/images/home/drill-set-up.jpg"
              alt="Directional drill set up at the corner of a road, with two crew members in safety vests and utility flags in the grass"
              fill
              className="object-cover"
              sizes="(max-width: 1024px) 100vw, 50vw"
              priority
            />
          </div>
        </div>
      </section>

      {/* Trust Signals */}
      <section className="py-12 border-b border-border">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
            {TRUST_SIGNALS.map((signal) => {
              const Icon = iconMap[signal.icon];
              return (
                <div
                  key={signal.text}
                  className="flex items-center gap-3 justify-center"
                >
                  {Icon && <Icon className="h-6 w-6 text-primary shrink-0" />}
                  <span className="text-sm font-medium">{signal.text}</span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Cost Savings - The Big Message */}
      <section className="py-16 sm:py-24 bg-card">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <h2 className="text-3xl sm:text-4xl font-black">
              What a Trench Costs Next to a Bore
            </h2>
            <p className="mt-3 text-lg text-muted-foreground max-w-2xl mx-auto">
              By the time the yard is put back, a trench for the same run
              usually costs $2,300 to $6,000.
            </p>
          </div>

          <div className="grid md:grid-cols-2 gap-8 mb-10">
            <div className="bg-background border border-border rounded-lg p-6 sm:p-8">
              <h3 className="text-xl font-bold mb-4">Open trench</h3>
              <ul className="list-disc pl-5 space-y-2 text-muted-foreground">
                {[
                  "A trencher or an excavator",
                  "Labor to dig it, fill it back in, and pack it down",
                  "Topsoil, then seed or sod",
                  "Cutting and patching the driveway, if it's in the way",
                  "Fixing sprinkler lines the trencher hit",
                  "Cut tree roots",
                  "Weeks of waiting on the grass",
                ].map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              <p className="mt-6 pt-4 border-t border-border font-semibold">
                Usually $2,300 to $6,000 plus the pipe, with the yard put back
              </p>
            </div>

            <div className="bg-background border-2 border-primary rounded-lg p-6 sm:p-8">
              <h3 className="text-xl font-bold mb-4">Directional bore</h3>
              <ul className="list-disc pl-5 space-y-2">
                {[
                  "A small pit at each end, filled back in before we leave",
                  "We go under the driveway, tree roots, and sprinkler lines",
                  "Going deeper costs about the same",
                  "Most jobs done in a day or less",
                ].map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              <p className="mt-6 pt-4 border-t border-border font-semibold">
                $3,000 plus the pipe for a typical bore up to 150 ft in normal ground
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link
              href="/contact"
              className="px-8 py-3 bg-primary text-primary-foreground font-semibold rounded-lg hover:bg-primary/90 transition-colors text-lg shadow-lg"
            >
              Ask About Your Project
            </Link>
            <Link
              href="/why-trenchless"
              className="inline-flex items-center gap-2 text-primary font-semibold text-lg hover:underline"
            >
              See the full comparison
              <ArrowRight className="h-5 w-5" />
            </Link>
          </div>
        </div>
      </section>

      <CustomerReviews />

      {/* What gets dug: a real job */}
      <section className="py-16 sm:py-20 bg-card">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-2 gap-8 lg:gap-12 items-center">
          <div className="relative w-full aspect-[4/3] rounded-lg overflow-hidden">
            <Image
              src="/images/home/waterline-slot.jpg"
              alt="New black water line coming up out of a narrow slot in the lawn"
              fill
              className="object-cover"
              sizes="(max-width: 1024px) 100vw, 50vw"
            />
          </div>
          <div>
            <h2 className="text-3xl sm:text-4xl font-black">What Gets Dug</h2>
            <p className="mt-4 text-lg text-muted-foreground">
              A small pit at each end. We drill from one to the other and pull
              your line back through, so the lawn in between doesn&apos;t get
              dug. This is one end of a water line we replaced from the well to
              the house.
            </p>
            <p className="mt-4 text-lg text-muted-foreground">
              We usually bore within a week of your go-ahead, and most jobs
              take a day or less.
            </p>
            <Link
              href="/why-trenchless"
              className="mt-5 inline-block text-primary font-semibold text-lg hover:underline"
            >
              See the whole job, with video
            </Link>
          </div>
        </div>
      </section>

      <ShowBand />

      {/* Services */}
      <section className="py-16 sm:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <h2 className="text-3xl sm:text-4xl font-bold">What We Install</h2>
            <p className="mt-3 text-muted-foreground text-lg">
              These are the lines we put in. Most of them go in by{" "}
              <Link href="/directional-drilling" className="text-primary hover:underline">
                directional drilling
              </Link>
              .
            </p>
            <p className="mt-2 text-muted-foreground max-w-2xl mx-auto">
              We started in fiber optic internet service. Now we specialize in
              burying lines, and directional drilling is how we do it. Internet
              service is for{" "}
              <Link href="/business-internet" className="text-primary hover:underline">
                businesses only
              </Link>
              .
            </p>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {SERVICES.map((service) => {
              const Icon = iconMap[service.icon];
              return (
                <Link
                  key={service.slug}
                  href={`/services/${service.slug}`}
                  className="group bg-card border border-border rounded-lg p-6 hover:border-primary/50 transition-colors"
                >
                  {Icon && (
                    <Icon className="h-8 w-8 text-primary mb-4 group-hover:scale-110 transition-transform" />
                  )}
                  <h3 className="font-semibold mb-2">{service.name}</h3>
                  <p className="text-sm text-muted-foreground">
                    {service.shortDescription}
                  </p>
                </Link>
              );
            })}
          </div>
          <div className="text-center mt-8">
            <Link
              href="/services"
              className="inline-flex items-center gap-2 text-primary font-medium hover:underline"
            >
              View all services
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* Who We Serve */}
      <section className="py-16 sm:py-20 bg-card">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="text-3xl sm:text-4xl font-bold text-center mb-12">
            Who We Work With
          </h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-8">
            {WHO.map((w) => (
              <div key={w.title}>
                <div className="relative w-full aspect-[4/3] rounded-lg overflow-hidden mb-4">
                  <Image
                    src={w.src}
                    alt={w.alt}
                    fill
                    className="object-cover"
                    sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                  />
                </div>
                <h3 className="text-lg font-bold">{w.title}</h3>
                <p className="text-sm text-muted-foreground mt-2">{w.text}</p>
                <Link
                  href={w.href}
                  className="mt-2 inline-block text-sm text-primary font-medium hover:underline"
                >
                  {w.link}
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-16 sm:py-20 bg-foreground">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h2 className="text-3xl sm:text-4xl font-black text-white">
            Find Out What Your Job Would Cost
          </h2>
          <p className="mt-4 text-white/80 text-lg">
            Estimates are free. We usually bore within a week of your go-ahead,
            and most jobs take a day or less. Tell us where the line needs to
            go.
          </p>
          <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link
              href="/contact"
              className="px-8 py-3 bg-primary text-primary-foreground font-semibold rounded-lg hover:bg-primary/90 transition-colors text-lg shadow-lg"
            >
              Ask About Your Project
            </Link>
            <a
              href={`tel:+1${COMPANY.phone.replace(/[^0-9]/g, "")}`}
              className="flex items-center gap-2 px-8 py-3 bg-white/10 backdrop-blur text-white font-medium rounded-lg hover:bg-white/20 transition-colors text-lg border border-white/20"
            >
              <Phone className="h-5 w-5" />
              {COMPANY.phone}
            </a>
          </div>
        </div>
      </section>
    </>
  );
}
