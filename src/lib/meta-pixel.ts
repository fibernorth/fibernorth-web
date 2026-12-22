// Meta (Facebook/Instagram) ads pixel: its ID, the page snippet, and the form
// conversion call. Loaded by src/components/analytics/meta-pixel.tsx.
export const META_PIXEL_ID = "1012269258195802";

// autoConfig false: Meta gets page views and the events we send, nothing it
// would otherwise pick up by itself (button clicks, page details). init gets
// the ID alone, with no customer details, so advanced matching stays off.
// Later page views in the same visit are counted by Meta's own script, which
// watches the address change.
export const META_PIXEL_SNIPPET = `!function(f,b,e,v,n,t,s)
{if(f.fbq)return;n=f.fbq=function(){n.callMethod?
n.callMethod.apply(n,arguments):n.queue.push(arguments)};
if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
n.queue=[];t=b.createElement(e);t.async=!0;
t.src=v;s=b.getElementsByTagName(e)[0];
s.parentNode.insertBefore(t,s)}(window, document,'script',
'https://connect.facebook.net/en_US/fbevents.js');
fbq('set', 'autoConfig', false, '${META_PIXEL_ID}');
fbq('init', '${META_PIXEL_ID}');
fbq('track', 'PageView');`;

// Send a Meta (Facebook/Instagram) pixel event when the pixel is on the page
// (public pages, production). Never throws: tracking must not break a form.
// Only pass labels like the form's name. Never a name, phone, email or address.
type Fbq = (command: "track", event: string, props?: Record<string, unknown>) => void;

export function fbqTrack(event: string, props?: Record<string, unknown>): void {
  try {
    const fbq = (globalThis as { fbq?: Fbq }).fbq;
    fbq?.("track", event, props);
  } catch {
    /* ignore */
  }
}
