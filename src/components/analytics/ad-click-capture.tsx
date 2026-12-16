"use client";

import { useEffect } from "react";
import { rememberAdClick } from "@/lib/ad-click";

// Remembers the Google/Meta ad click ID from the landing URL so a quote sent
// later in the visit (or within 90 days) is tagged with its ad source.
// Public pages only; renders nothing.
export function AdClickCapture() {
  useEffect(() => {
    rememberAdClick();
  }, []);
  return null;
}
