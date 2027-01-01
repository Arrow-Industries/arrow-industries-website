import type { NextConfig } from "next";

/*
 * Anything called NEXT_PUBLIC_ is written into the pages everyone can read. A
 * secret Supabase key pasted into one would be published, so the build stops
 * here and the version already live stays up.
 */
for (const [name, value] of Object.entries(process.env))
  if (name.startsWith("NEXT_PUBLIC_") && value?.trim().startsWith("sb_secret_"))
    throw new Error(`${name} holds a secret Supabase key. Put it in SUPABASE_SECRET_KEY, and replace that key.`);

// Caching for static assets under /public.
//
// These filenames are NOT content-hashed, so a long browser `max-age` is
// actively dangerous: replacing a file (e.g. the booking QR) leaves visitors
// pinned to the old bytes until it expires, and `stale-while-revalidate` does
// NOT help — it only applies once max-age has already lapsed.
//
// So: keep the browser copy short-lived (a cheap 304 revalidation after 5
// minutes) while letting the CDN serve instantly and refresh in the background
// for up to 30 days. Near-identical performance, without the staleness trap.
const STATIC_ASSET_CACHE =
  "public, max-age=300, stale-while-revalidate=2592000";

const SECURITY_HEADERS = [
  // The site is HTTPS-only on Vercel; lock it in (2 years, subdomains).
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), interest-cohort=()",
  },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  images: {
    formats: ["image/avif", "image/webp"],
    // Next's default is only 60s, which re-runs an optimization for every
    // image far too often. Our source images are static, so cache optimized
    // variants for 30 days — fewer transformations (Vercel image quota) and a
    // much higher CDN hit rate.
    minimumCacheTTL: 2592000,
  },
  experimental: {
    serverActions: {
      // Allow quote-form attachments up to ~25MB combined
      // (10MB per file, multiple files). Defaults to 1MB.
      bodySizeLimit: "30mb",
    },
  },
  /*
   * Customer quotes live on this domain, and are served by the dashboard.
   *
   * A quote link is the most consequential thing Arrow emails anyone: sign
   * here for $60,000. It was going out as
   * "arrow-industries-dashboard.vercel.app/quote/sMeVwEn…" — an address that
   * looks like somebody's build server and reads, to a careful customer, like
   * exactly the sort of link you are told not to click.
   *
   * So the page is proxied under arrowindustries.com.au while the dashboard
   * keeps owning it. Both paths are needed: the HTML, and the endpoint the
   * page calls to take an option on or off and to accept — that fetch is
   * same-origin, so without the second rule the quote renders and then does
   * nothing.
   *
   * The dashboard sets an absolute assetPrefix so its scripts and styles still
   * resolve from there rather than from here.
   */
  async rewrites() {
    // DASHBOARD_REWRITE_ORIGIN is for local testing against a local dashboard
    // only; it's not set in Vercel, so production always uses the real one.
    const dashboard = process.env.DASHBOARD_REWRITE_ORIGIN || "https://dashboard.arrowindustries.com.au";
    return [
      { source: "/quote/:token", destination: `${dashboard}/quote/:token` },
      { source: "/quote/:token/:path*", destination: `${dashboard}/quote/:token/:path*` },
      { source: "/api/quote/:token", destination: `${dashboard}/api/quote/:token` },
      // A sent quote's build, for the configurator to open and the customer
      // to change (/configure?quote=<token>). Same origin, same token.
      { source: "/api/quote/:token/build", destination: `${dashboard}/api/quote/:token/build` },
      /*
       * Where a customer watches their build — same arrangement, same reason.
       *
       * The dashboard builds these links against this domain already, so
       * without these rules every tracking link Arrow sends lands on the
       * marketing site and reads "page not found". The second rule matters as
       * much as the first: the page links on to /track/<token>/quote for the
       * quote they accepted, and a rule for the token alone would send that
       * to a 404 one click later.
       */
      { source: "/track/:token", destination: `${dashboard}/track/:token` },
      { source: "/track/:token/:path*", destination: `${dashboard}/track/:token/:path*` },
      /*
       * Booking a roadworthy re-inspection — same arrangement again.
       *
       * The email that tells a customer their vehicle did not pass carries a
       * link to book the re-inspection themselves. The page and the endpoint
       * it sends the chosen time to are both the dashboard's; the address the
       * customer sees is this one.
       */
      { source: "/reinspect/:token", destination: `${dashboard}/reinspect/:token` },
      { source: "/api/reinspect/:token", destination: `${dashboard}/api/reinspect/:token` },
      /*
       * Applying for a credit account — same arrangement again.
       *
       * This one is linked from the site, from quotes and from emails, so it
       * is the address a customer is asked to type in or forward on. It has
       * to read as Arrow's, not as a dashboard somebody has never heard of.
       * Three rules: the introduction, the application itself, and the
       * endpoints the form saves and submits through, which are same-origin
       * fetches and would 404 without a rule of their own.
       */
      { source: "/credit", destination: `${dashboard}/credit` },
      { source: "/credit/:path*", destination: `${dashboard}/credit/:path*` },
      { source: "/api/credit/:path*", destination: `${dashboard}/api/credit/:path*` },
    ];
  },

  // The gallery became Builds; old links and search results follow it there.
  async redirects() {
    return [{ source: "/gallery", destination: "/builds", permanent: true }];
  },

  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      {
        source: "/images/:path*",
        headers: [{ key: "Cache-Control", value: STATIC_ASSET_CACHE }],
      },
      {
        source: "/videos/:path*",
        headers: [{ key: "Cache-Control", value: STATIC_ASSET_CACHE }],
      },
    ];
  },
};

export default nextConfig;
