import Script from "next/script";
import { META_PIXEL_SNIPPET } from "@/lib/meta-pixel";

// Meta (Facebook/Instagram) ads pixel (Bill, Dec 2026). Same rules as the
// TikTok pixel: public marketing pages only, never in the admin/CRM or on
// customer proposal pages, and production only. The snippet and the form
// conversion call, fbqTrack(), are in src/lib/meta-pixel.ts.
export function MetaPixel() {
  if (process.env.NODE_ENV !== "production") return null;
  return (
    <Script id="meta-pixel" strategy="afterInteractive">
      {META_PIXEL_SNIPPET}
    </Script>
  );
}
