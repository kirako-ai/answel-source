import type { MetadataRoute } from "next";
import { source } from "@/lib/source";
import { legalDocs } from "@/lib/legal";
import { siteUrl } from "@/lib/shared";

export const dynamic = "force-static";

const pages = ["/", "/features", "/pricing", "/compare", "/security", "/delete-account"];

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    ...pages.map((path) => ({ url: `${siteUrl}${path}`, priority: path === "/" ? 1 : 0.8 })),
    ...source.getPages().map((page) => ({ url: `${siteUrl}${page.url}`, priority: 0.6 })),
    ...Object.values(legalDocs).map((doc) => ({ url: `${siteUrl}/${doc.slug}`, priority: 0.3 })),
  ];
}
