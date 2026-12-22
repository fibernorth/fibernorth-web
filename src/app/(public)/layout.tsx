import { SiteHeader } from "@/components/layout/site-header";
import { SiteFooter } from "@/components/layout/site-footer";
import { TikTokPixel } from "@/components/analytics/tiktok-pixel";
import { MetaPixel } from "@/components/analytics/meta-pixel";
import { AdClickCapture } from "@/components/analytics/ad-click-capture";

export default function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <SiteHeader />
      <main className="min-h-screen">{children}</main>
      <SiteFooter />
      <TikTokPixel />
      <MetaPixel />
      <AdClickCapture />
    </>
  );
}
