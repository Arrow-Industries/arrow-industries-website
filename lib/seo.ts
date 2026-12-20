import type { Metadata } from "next";
import { site } from "@/data/site";

/**
 * Build per-page metadata with a matching canonical URL and page-specific
 * OpenGraph/Twitter text.
 *
 * The root layout supplies the site-wide defaults (metadataBase, the generated
 * OG/Twitter images, card type). Next.js does NOT derive per-page OG/Twitter
 * titles from the page `title`, so without this every shared link would render
 * the same generic card. This fills in the page-specific title/description, and
 * names the share images because page-level OG/Twitter settings replace the
 * layout's.
 */
export function pageMetadata({
  title,
  description,
  path,
  brandInTitle,
}: {
  title: string;
  description: string;
  /** Canonical path, e.g. "/about" or `/${slug}`. */
  path: string;
  /** The title already names Arrow Industries, so the layout must not add it again. */
  brandInTitle?: boolean;
}): Metadata {
  return {
    title: brandInTitle ? { absolute: title } : title,
    description,
    alternates: { canonical: path },
    openGraph: {
      // A page's own share settings replace the layout's, so the site name,
      // language and type are given again here or they are lost.
      type: "website",
      siteName: site.name,
      locale: "en_AU",
      title,
      description,
      url: path,
      images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: `${site.name}: ${site.tagline}` }],
    },
    twitter: { card: "summary_large_image", title, description, images: ["/twitter-image"] },
  };
}
