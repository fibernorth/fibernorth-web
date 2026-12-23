// Firebase App Hosting injects the web app's config as FIREBASE_WEBAPP_CONFIG
// at build time — use it to fill any NEXT_PUBLIC_FIREBASE_* vars that aren't
// set explicitly (e.g. via .env.local in local dev).
function firebaseEnvFallback() {
  let cfg = {};
  try {
    cfg = JSON.parse(process.env.FIREBASE_WEBAPP_CONFIG || "{}");
  } catch {
    cfg = {};
  }
  const mapping = {
    NEXT_PUBLIC_FIREBASE_API_KEY: cfg.apiKey,
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: cfg.authDomain,
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: cfg.projectId,
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: cfg.storageBucket,
    NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: cfg.messagingSenderId,
    NEXT_PUBLIC_FIREBASE_APP_ID: cfg.appId,
  };
  const env = {};
  for (const [key, fallback] of Object.entries(mapping)) {
    const value = process.env[key] ?? fallback;
    if (value) env[key] = value;
  }
  return env;
}

// A stamp for this build, baked into both the browser code and the server,
// so an open page can tell the site was updated under it (UpdateBanner).
const BUILD_STAMP = process.env.BUILD_STAMP || String(Date.now());

/** @type {import('next').NextConfig} */
const nextConfig = {
  env: { ...firebaseEnvFallback(), NEXT_PUBLIC_BUILD_STAMP: BUILD_STAMP },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // microphone=(self): the admin voice assistant uses the browser's
          // speech recognition, which needs the mic on our own pages. Other
          // sites (and any iframe) still can't use it; camera stays off.
          { key: "Permissions-Policy", value: "camera=(), microphone=(self), payment=()" },
        ],
      },
    ];
  },
  async redirects() {
    return [
      // Older blog posts link here for a free estimate.
      { source: "/quote", destination: "/contact", permanent: true },
      { source: "/careers", destination: "/employment", permanent: true },
      { source: "/jobs", destination: "/employment", permanent: true },
      // Thin, orphaned page whose proof points live on /fiber-construction.
      { source: "/major-projects", destination: "/fiber-construction", permanent: true },
      // Note: /camp (the letter campaign's vanity URL) is a route handler at
      // src/app/camp/route.ts so hits can be counted before redirecting.
    ];
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'firebasestorage.googleapis.com',
        pathname: '/**',
      },
    ],
  },
};

export default nextConfig;
