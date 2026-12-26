"use client";

import { useState } from "react";
import Link from "next/link";
import { Logo } from "@/components/icons/logo";
import { Menu, X, Phone } from "lucide-react";
import { cn } from "@/lib/utils";
import { COMPANY } from "@/lib/constants";
import { SHOW_IS_LIVE, SHOW_PATH } from "@/lib/boring-show";

const navLinks: { href: string; label: string; menuOnly?: boolean }[] = [
  { href: "/services", label: "Services" },
  { href: "/why-trenchless", label: "Why Trenchless?" },
  { href: "/campgrounds", label: "Campgrounds" },
  { href: "/business-internet", label: "Business Internet" },
  { href: "/projects", label: "Projects" },
  // Menu button only: the one-line header has no room for a ninth link at 1280px.
  { href: "/testimonials", label: "Testimonials", menuOnly: true },
  ...(SHOW_IS_LIVE
    ? [{ href: SHOW_PATH, label: "A Very Boring Show", menuOnly: true }]
    : []),
  { href: "/fleet", label: "Fleet" },
  { href: "/about", label: "About" },
  { href: "/blog", label: "Blog" },
];

export function SiteHeader() {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-50 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80 border-b border-border">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          <Link href="/" className="shrink-0">
            <Logo />
          </Link>

          {/* Desktop Nav */}
          <nav className="hidden xl:flex items-center">
            {navLinks.filter((link) => !link.menuOnly).map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="px-2.5 py-2 text-sm whitespace-nowrap text-muted-foreground hover:text-foreground transition-colors"
              >
                {link.label}
              </Link>
            ))}
          </nav>

          {/* Desktop CTA */}
          <div className="hidden xl:flex items-center gap-3 shrink-0">
            {/* The number itself only where it fits on one line; an icon below that. */}
            <a
              href={`tel:+1${COMPANY.phone.replace(/[^0-9]/g, "")}`}
              title={`Call ${COMPANY.phone}`}
              aria-label={`Call ${COMPANY.phone}`}
              className="flex items-center gap-1.5 p-2 text-sm whitespace-nowrap text-muted-foreground hover:text-foreground transition-colors"
            >
              <Phone className="h-4 w-4 2xl:h-3.5 2xl:w-3.5" />
              <span className="hidden 2xl:inline">{COMPANY.phone}</span>
            </a>
            <Link
              href="/contact"
              className="px-4 py-2 whitespace-nowrap bg-primary text-primary-foreground text-sm font-medium rounded-md hover:bg-primary/90 transition-colors"
            >
              Ask About Your Project
            </Link>
          </div>

          {/* Phone and tablet: calling is one tap, not two */}
          <a
            href={`tel:+1${COMPANY.phone.replace(/[^0-9]/g, "")}`}
            aria-label={`Call ${COMPANY.phone}`}
            className="xl:hidden ml-auto mr-2 inline-flex items-center gap-1.5 min-h-11 px-4 whitespace-nowrap bg-primary text-primary-foreground text-sm font-semibold rounded-md hover:bg-primary/90 transition-colors"
          >
            <Phone className="h-4 w-4" />
            Call
          </a>

          {/* Tablet and small laptop: the quote button stays out next to the menu */}
          <Link
            href="/contact"
            className="hidden md:inline-flex xl:hidden items-center min-h-11 mr-2 px-4 whitespace-nowrap border border-primary text-primary text-sm font-semibold rounded-md hover:bg-primary/10 transition-colors"
          >
            Ask About Your Project
          </Link>

          {/* Mobile Menu Button */}
          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label="Toggle menu"
            className="xl:hidden p-2 text-muted-foreground hover:text-foreground"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Nav */}
      <div
        className={cn(
          "xl:hidden border-t border-border overflow-hidden transition-all duration-300",
          mobileOpen ? "max-h-[36rem]" : "max-h-0"
        )}
      >
        <nav className="px-4 py-3 space-y-1">
          {navLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={() => setMobileOpen(false)}
              className="block px-3 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              {link.label}
            </Link>
          ))}
          <div className="pt-2 border-t border-border mt-2 space-y-2">
            <a
              href={`tel:+1${COMPANY.phone.replace(/[^0-9]/g, "")}`}
              className="flex items-center gap-2 px-3 py-2 text-sm text-muted-foreground"
            >
              <Phone className="h-4 w-4" />
              {COMPANY.phone}
            </a>
            <Link
              href="/contact"
              onClick={() => setMobileOpen(false)}
              className="block px-3 py-2 bg-primary text-primary-foreground text-sm font-medium rounded-md text-center"
            >
              Ask About Your Project
            </Link>
          </div>
        </nav>
      </div>
    </header>
  );
}
