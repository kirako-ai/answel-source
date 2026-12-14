import {
  decodeRouteParam,
  fetchHelpCenterSitemap,
  getHelpCenterRequestContext,
} from "@/lib/helpCenter/data";
import { buildLanguageAlternates, buildSitemapXml, type SitemapEntry } from "@/lib/helpCenter/seo";

/**
 * sitemap.xml of one help center (#191), every language included (#189): each version of a
 * page is listed with its hreflang alternates. None for a restricted help center.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ helpCenter: string }> }
): Promise<Response> {
  const { helpCenter: helpCenterSlug } = await params;
  const data = await fetchHelpCenterSitemap(decodeRouteParam(helpCenterSlug));
  if (!data || data.helpCenter.accessPolicy !== "public") {
    return new Response("Not Found", { status: 404 });
  }

  const { helpCenter } = data;
  const { linksFor, absoluteUrl } = await getHelpCenterRequestContext(
    helpCenter.slug,
    helpCenter.defaultLanguage
  );
  const lastChange = Math.max(
    0,
    ...data.articles.flatMap((article) => [
      article.updatedAt,
      ...article.translations.map((translation) => translation.updatedAt),
    ]),
    ...data.collections.map((collection) => collection.updatedAt)
  );

  /** One entry per version, each listing all versions. */
  const versionsOf = (
    versions: Array<{ language: string; url: string; lastModified?: number }>
  ): SitemapEntry[] => {
    const alternates = buildLanguageAlternates(versions, helpCenter.defaultLanguage);
    return versions.map((version) => ({
      loc: version.url,
      lastModified: version.lastModified,
      ...(Object.keys(alternates).length > 0 ? { alternates } : {}),
    }));
  };

  const xml = buildSitemapXml([
    ...versionsOf(
      helpCenter.languages.map((language) => ({
        language,
        url: absoluteUrl(linksFor(language).home()),
        lastModified: lastChange || undefined,
      }))
    ),
    ...data.collections.flatMap((collection) =>
      versionsOf(
        helpCenter.languages.map((language) => ({
          language,
          url: absoluteUrl(linksFor(language).collection(collection.slug)),
          lastModified: collection.updatedAt,
        }))
      )
    ),
    ...data.articles.flatMap((article) =>
      versionsOf([
        {
          language: helpCenter.defaultLanguage,
          url: absoluteUrl(linksFor(helpCenter.defaultLanguage).article(article.slug)),
          lastModified: article.updatedAt,
        },
        ...article.translations.map((translation) => ({
          language: translation.language,
          url: absoluteUrl(linksFor(translation.language).article(translation.slug)),
          lastModified: translation.updatedAt,
        })),
      ])
    ),
  ]);

  return new Response(xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
