import { site } from "@/data/site";
import type { Service } from "@/data/services";
import type { ServiceContent } from "@/data/serviceContent";
import type { FAQ } from "@/data/faqs";

export function localBusinessSchema() {
  return {
    "@context": "https://schema.org",
    // A builder first, a repair and roadworthy workshop as well.
    "@type": ["AutomotiveBusiness", "AutoRepair"],
    "@id": `${site.url}/#business`,
    parentOrganization: { "@id": `${site.url}/#organization` },
    name: site.name,
    legalName: site.legalName,
    description: site.description,
    url: site.url,
    telephone: site.phoneIntl,
    email: site.email,
    taxID: `AU-ABN-${site.abn.replace(/\s/g, "")}`,
    image: `${site.url}/images/site/workshop-front-v1.jpg`,
    // Google requires a raster logo (PNG/JPG); SVG is not accepted.
    logo: `${site.url}/images/logo-black.png`,
    hasMap: site.address.mapsHref,
    address: {
      "@type": "PostalAddress",
      streetAddress: site.address.line1,
      addressLocality: site.address.suburb,
      addressRegion: site.address.state,
      postalCode: site.address.postcode,
      addressCountry: "AU",
    },
    geo: {
      "@type": "GeoCoordinates",
      // 62–66 Lara Way, Campbellfield (geocoded via OpenStreetMap).
      latitude: -37.66366,
      longitude: 144.96753,
    },
    areaServed: [
      { "@type": "State", name: "Victoria" },
      { "@type": "City", name: "Melbourne" },
    ],
    openingHoursSpecification: [
      {
        "@type": "OpeningHoursSpecification",
        dayOfWeek: [...site.opening.days],
        opens: site.opening.opens,
        closes: site.opening.closes,
      },
    ],
    sameAs: [
      site.social.facebook,
      site.social.instagram,
      site.social.linkedin,
    ].filter(Boolean),
    knowsAbout: [
      "Tipper truck bodies",
      "Dog trailers",
      "Semi trailers",
      "Truck repairs",
      "Roadworthy certificates",
      "Heavy vehicle servicing",
    ],
  };
}

/** Hours a service keeps when they differ from the workshop's own. */
export type ServiceHours = { day: string; opens: string; closes: string }[];

/**
 * One service or product line. `overrides` is for a page whose own wording is
 * the truth: its heading as the name, its description, and its own hours.
 */
export function serviceSchema(
  service: Service,
  content: ServiceContent,
  overrides: { name?: string; description?: string; hours?: ServiceHours } = {},
) {
  const name = overrides.name ?? service.title;
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    "@id": `${site.url}${service.href}#service`,
    name,
    description: overrides.description ?? content.metaDescription,
    url: `${site.url}${service.href}`,
    provider: { "@id": `${site.url}/#business` },
    areaServed: [
      { "@type": "State", name: "Victoria" },
      { "@type": "City", name: "Melbourne" },
    ],
    serviceType: name,
    category: service.category === "product" ? "Manufacturing" : "Vehicle services",
    ...(overrides.hours?.length
      ? {
          hoursAvailable: overrides.hours.map((h) => ({
            "@type": "OpeningHoursSpecification",
            dayOfWeek: h.day,
            opens: h.opens,
            closes: h.closes,
          })),
        }
      : null),
  };
}

export function faqPageSchema(faqs: FAQ[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: f.answer,
      },
    })),
  };
}

export interface BreadcrumbCrumb {
  label: string;
  href?: string;
}

export function breadcrumbSchema(crumbs: BreadcrumbCrumb[]) {
  // Schema.org / Google require every ListItem to have a position, name and
  // item URL. We filter out unlinked taxonomy steps (e.g. a "Products"
  // category label that has no dedicated page) so every emitted ListItem
  // carries all three required fields. The visual breadcrumb in PageHero
  // still renders the unlinked steps for navigation context.
  const linked = crumbs.filter((c): c is Required<BreadcrumbCrumb> =>
    Boolean(c.href),
  );
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: linked.map((c, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: c.label,
      item: c.href === "/" ? `${site.url}/` : `${site.url}${c.href}`,
    })),
  };
}

export function organizationSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${site.url}/#organization`,
    name: site.name,
    legalName: site.legalName,
    url: site.url,
    // Google requires a raster logo (PNG/JPG); SVG is not accepted.
    logo: `${site.url}/images/logo-black.png`,
    image: `${site.url}/images/logo-black.png`,
    description: site.description,
    telephone: site.phoneIntl,
    email: site.email,
    address: {
      "@type": "PostalAddress",
      streetAddress: site.address.line1,
      addressLocality: site.address.suburb,
      addressRegion: site.address.state,
      postalCode: site.address.postcode,
      addressCountry: "AU",
    },
    contactPoint: [
      {
        "@type": "ContactPoint",
        telephone: site.phoneIntl,
        email: site.email,
        contactType: "sales",
        areaServed: "AU",
        availableLanguage: ["English"],
      },
    ],
    sameAs: [
      site.social.facebook,
      site.social.instagram,
      site.social.linkedin,
    ].filter(Boolean),
  };
}

export function websiteSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${site.url}/#website`,
    url: site.url,
    name: site.name,
    publisher: { "@id": `${site.url}/#organization` },
    inLanguage: "en-AU",
  };
}
