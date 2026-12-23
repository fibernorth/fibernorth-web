import { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { FolderOpen } from "lucide-react";
import { getPublishedProjects } from "@/lib/server-data";
import { SERVICES } from "@/lib/constants";

export const revalidate = 60;

export const metadata: Metadata = {
  title: { absolute: "Directional Boring Projects, Northern Michigan" },
  description:
    "Directional drilling jobs we've done around Northern Michigan, from fiber builds to lines under a driveway.",
};

const categoryLabels: Record<string, string> = {
  "water-lines": "Water Lines",
  septic: "Septic",
  drainage: "Drainage",
  power: "Power",
  gas: "Gas",
  irrigation: "Irrigation",
  fiber: "Fiber & Cable",
  "culvert-driveway": "Culvert & Driveway",
};

// Fallback shown until projects are added in the admin panel. Sourced from
// completed FiberNorth work — edit or replace via /admin/projects.
const fallbackProjects = [
  {
    id: "fallback-well-line",
    title: "New Water Line from the Well to the House",
    description:
      "The old line was failing. We replaced it by boring under a side hill, past the gas line, the old water line, and the deck.",
    category: "water-lines",
    images: ["/images/home/waterline-slot.jpg"] as string[],
    location: "Northern Michigan",
    date: "",
    isPublished: true,
    sortOrder: -1,
    createdAt: "",
    updatedAt: "",
  },
  {
    id: "fallback-mainline",
    title: "Mesick FTTH Fiber Build",
    description:
      "A fiber-to-the-home build for a regional network contractor. We put in 145,000 feet of duct in three and a half months, plus 150+ home drops. Every foot is GPS-tracked in our Bore-ON system.",
    category: "fiber",
    images: [] as string[],
    location: "Wexford County, MI",
    date: "2026",
    isPublished: true,
    sortOrder: 0,
    createdAt: "",
    updatedAt: "",
  },
  {
    id: "fallback-winter-build",
    title: "Winter Fiber Build",
    description:
      "110,000 feet of conduit for a local internet provider, all of it over the winter.",
    category: "fiber",
    images: [] as string[],
    location: "Missaukee & Benzie Counties, MI",
    date: "Winter 2025–26",
    isPublished: true,
    sortOrder: 1,
    createdAt: "",
    updatedAt: "",
  },
  {
    id: "fallback-manistee-lights",
    title: "Parking Lot Lighting Conduit",
    description:
      "Conduit for parking lot lights, bored under the pavement for an electrical contractor. Nobody had to cut the asphalt.",
    category: "power",
    images: [] as string[],
    location: "Manistee, MI",
    date: "2026",
    isPublished: true,
    sortOrder: 2,
    createdAt: "",
    updatedAt: "",
  },
  {
    id: "fallback-driveway-irrigation",
    title: "Driveway Crossing for Irrigation",
    description:
      "Irrigation lines bored under a driveway that was already there.",
    category: "irrigation",
    images: [] as string[],
    location: "Northern Michigan",
    date: "",
    isPublished: true,
    sortOrder: 3,
    createdAt: "",
    updatedAt: "",
  },
  {
    id: "fallback-creek-crossing",
    title: "Creek Crossing for a Well Line",
    description:
      "The well was on one side of the creek and the house was on the other, so we drilled under the creek.",
    category: "water-lines",
    images: [] as string[],
    location: "Northern Michigan",
    date: "",
    isPublished: true,
    sortOrder: 4,
    createdAt: "",
    updatedAt: "",
  },
  {
    id: "fallback-septic-yard",
    title: "Septic Line Across the Yard",
    description:
      "A septic line bored under the lawn, out to a drain field a long way from the house.",
    category: "septic",
    images: [] as string[],
    location: "Northern Michigan",
    date: "",
    isPublished: true,
    sortOrder: 5,
    createdAt: "",
    updatedAt: "",
  },
];

export default async function ProjectsPage() {
  const firestoreProjects = await getPublishedProjects();
  const projects =
    firestoreProjects.length > 0 ? firestoreProjects : fallbackProjects;

  return (
    <div className="py-16 sm:py-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-16">
          <h1 className="text-4xl sm:text-5xl font-black tracking-tight">
            Our Projects
          </h1>
          <p className="mt-4 text-lg text-muted-foreground max-w-2xl mx-auto">
            Some of the jobs we&apos;ve done around Northern Michigan.
          </p>
        </div>

        {/* Year-to-date stats */}
        <div className="grid grid-cols-3 gap-4 mb-12 max-w-3xl mx-auto">
          <div className="bg-card border border-border rounded-lg px-2 py-5 sm:p-5 text-center">
            <p className="text-xl sm:text-3xl font-black text-primary">250,000+</p>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1">
              Feet of product installed this year
            </p>
          </div>
          <div className="bg-card border border-border rounded-lg px-2 py-5 sm:p-5 text-center">
            <p className="text-xl sm:text-3xl font-black text-primary">150+</p>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1">
              Fiber drops to homes
            </p>
          </div>
          <div className="bg-card border border-border rounded-lg px-2 py-5 sm:p-5 text-center">
            <p className="text-xl sm:text-3xl font-black text-primary">12</p>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1">
              Months a year we drill
            </p>
          </div>
        </div>

        {projects.length === 0 ? (
          <div className="bg-card border border-border rounded-lg p-12 text-center">
            <FolderOpen className="h-12 w-12 text-muted-foreground/30 mx-auto mb-4" />
            <h2 className="text-lg font-semibold text-muted-foreground">
              Project photos coming soon
            </h2>
            <p className="text-sm text-muted-foreground mt-2">
              We&apos;re building out our portfolio. Check back soon to see our
              work in action.
            </p>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {projects.map((project) => (
              <div
                key={project.id}
                className="bg-card border border-border rounded-lg overflow-hidden group"
              >
                {project.images?.[0] && (
                  <div className="relative aspect-video overflow-hidden">
                    <Image
                      src={project.images[0]}
                      alt={project.title}
                      fill
                      className="object-cover group-hover:scale-105 transition-transform duration-300"
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                    />
                  </div>
                )}
                <div className="p-5">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="font-bold">{project.title}</h3>
                    {project.category && (
                      <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full">
                        {categoryLabels[project.category] || project.category}
                      </span>
                    )}
                  </div>
                  {project.description && (
                    <p className="text-sm text-muted-foreground mb-3">
                      {project.description}
                    </p>
                  )}
                  <div className="flex items-center gap-4 text-xs text-muted-foreground">
                    {project.location && <span>{project.location}</span>}
                    {project.date && <span>{project.date}</span>}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="mt-12 text-center">
          <p className="text-muted-foreground mb-4">
            Want to see what we can do for your project?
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
