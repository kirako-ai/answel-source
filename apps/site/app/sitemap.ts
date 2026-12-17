import type { MetadataRoute } from "next";
import { source } from "@/lib/source";
import { legalDocs } from "@/lib/legal";
import { siteUrl } from "@/lib/shared";
import { isFounderOfferOpen } from "@/lib/pricing";
import { featurePages } from "@/lib/feature-pages";

export const dynamic = "force-static";

// /founder is listed while the founder offer is open at build time (#406).
const pages = [
  "/",
  "/features",
  "/pricing",
  ...(isFounderOfferOpen() ? ["/founder"] : []),
  "/compare",
  "/security",
  "/delete-account",
];

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    ...pages.map((path) => ({ url: `${siteUrl}${path}`, priority: path === "/" ? 1 : 0.8 })),
    ...featurePages.map((feature) => ({
      url: `${siteUrl}/features/${feature.slug}`,
      priority: 0.75,
    })),
    ...source.getPages().map((page) => ({ url: `${siteUrl}${page.url}`, priority: 0.6 })),
    ...Object.values(legalDocs).map((doc) => ({ url: `${siteUrl}/${doc.slug}`, priority: 0.3 })),
  ];
}
