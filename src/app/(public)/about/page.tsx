import { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { TEAM as FALLBACK_TEAM, TRUST_SIGNALS } from "@/lib/constants";
import { Shield, MapPin, Radar, FileText, Users } from "lucide-react";
import { getActiveTeamMembers } from "@/lib/server-data";

export const revalidate = 60;

export const metadata: Metadata = {
  title: "Directional Drilling Contractor Since 2011",
  description:
    "Bill Gaylord started FiberNorth in 2011. We're a directional drilling company in Williamsburg, MI. Meet the crew that shows up.",
};

const iconMap: Record<string, React.ComponentType<{ className?: string }>> = {
  Shield,
  MapPin,
  Radar,
  FileText,
};

export default async function AboutPage() {
  const firestoreTeam = await getActiveTeamMembers();
  const team =
    firestoreTeam.length > 0
      ? firestoreTeam
      : FALLBACK_TEAM.map((t) => ({
          ...t,
          id: t.name,
          bio: "",
          photo: "",
          isActive: true,
        }));

  return (
    <div className="py-16 sm:py-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Story */}
        <div className="max-w-3xl mx-auto mb-20">
          <h1 className="text-4xl sm:text-5xl font-black tracking-tight text-center mb-10">
            Who Shows Up
          </h1>

          <div className="prose prose-neutral prose-lg max-w-none space-y-4 text-muted-foreground">
            <p>
              Before you let a crew drill under your yard, you ought to know who they are.
            </p>
            <p>
              Bill Gaylord started FiberNorth in 2011, while he was President of 186Networks. Fiber internet was coming to Northern Michigan and somebody had to put it in the ground. He left 186Networks in 2022 to run FiberNorth full time.
            </p>
            <p>
              We&apos;ve been boring under driveways, tree lines, and septic fields up here ever since. Bill has more than 20 years in the trade, and we&apos;re from Williamsburg.
            </p>
            <p>
              We own five directional drills and a hydrovac. The small rig fits in a tight backyard, and the bigger ones handle the long runs. If we have to drill close to your gas or water line, we uncover it with the hydrovac first so we can see it.
            </p>
            <p className="text-foreground font-medium">
              We started out in fiber optic internet service. Today we
              specialize in burying lines by directional drilling: water,
              power, gas and propane, internet, septic, irrigation, and
              conduit, for homeowners, builders, excavators, well drillers,
              farmers, and businesses. We still build fiber for ISPs, telecoms,
              and towns. On the internet side, we now offer{" "}
              <Link href="/business-internet" className="text-primary hover:underline">
                business internet service
              </Link>{" "}
              only. The same crews do the water line to your garage and the multi-mile fiber builds.
            </p>
          </div>
        </div>

        {/* What We Do */}
        <div className="max-w-3xl mx-auto mb-20">
          <h2 className="text-2xl sm:text-3xl font-bold mb-6">What We Do</h2>
          <div className="space-y-6">
            <div>
              <h3 className="text-lg font-semibold text-primary mb-2">
                Directional Drilling &amp; Trenchless Installations
              </h3>
              <p className="text-muted-foreground">
                We drill or plow in water, electric, sewer, drainage, septic, and irrigation lines, and conduit. We work year-round.
              </p>
            </div>
            <div>
              <h3 className="text-lg font-semibold text-primary mb-2">
                Fiber Construction for ISPs &amp; Telecoms
              </h3>
              <p className="text-muted-foreground">
                Mainline and backbone bores in the public right-of-way, FTTP
                drops, and conduit, with fiber blowing equipment for
                long-distance runs plus fusion splicing, testing, and repair
                for all fiber types. This is the trade the company was founded
                on, and it&apos;s still what our biggest builds look like.
              </p>
            </div>
            <div>
              <h3 className="text-lg font-semibold text-primary mb-2">
                Utility Location
              </h3>
              <p className="text-muted-foreground">
                MISS DIG marks the public lines. We trace the private lines we cross, if they have a wire to follow.
              </p>
            </div>
            <p className="text-sm text-muted-foreground italic">
              We can also design and troubleshoot a network, or put in wireless, if your job needs it.
            </p>
          </div>
        </div>

        {/* Team */}
        <div className="mb-20">
          <div className="text-center mb-10">
            <h2 className="text-2xl sm:text-3xl font-bold flex items-center justify-center gap-3">
              <Users className="h-7 w-7 text-primary" />
              Meet the Team
            </h2>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-6">
            {team.map((member) => (
              <div
                key={member.id}
                className="bg-card border border-border rounded-lg p-5 text-center"
              >
                {member.photo ? (
                  <div className="relative w-16 h-16 mx-auto mb-3 rounded-full overflow-hidden">
                    <Image
                      src={member.photo}
                      alt={member.name}
                      fill
                      className="object-cover"
                      sizes="64px"
                    />
                  </div>
                ) : (
                  <div className="w-16 h-16 bg-muted rounded-full mx-auto mb-3 flex items-center justify-center">
                    <span className="text-xl font-bold text-muted-foreground">
                      {member.name
                        .split(" ")
                        .map((n) => n[0])
                        .join("")}
                    </span>
                  </div>
                )}
                <h3 className="font-semibold">{member.name}</h3>
                <p className="text-sm text-primary">{member.title}</p>
                {member.bio && (
                  <p className="text-xs text-muted-foreground mt-2">
                    {member.bio}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Trust Signals */}
        <div className="bg-card border border-border rounded-lg p-8">
          <h2 className="text-xl font-bold text-center mb-8">
            Before We Touch Your Property
          </h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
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

        {/* CTA */}
        <div className="mt-12 text-center">
          <p className="text-muted-foreground mb-4">
            Have a project in mind? Tell us what you need buried and where.
          </p>
          <Link
            href="/contact"
            className="inline-block px-8 py-3 bg-primary text-primary-foreground font-semibold rounded-md hover:bg-primary/90 transition-colors"
          >
            Ask About Your Project
          </Link>
        </div>
      </div>
    </div>
  );
}
