import {
  decodeRouteParam,
  fetchHelpCenter,
  getHelpCenterRequestContext,
} from "@/lib/helpCenter/data";
import { buildHelpCenterRobotsTxt } from "@/lib/helpCenter/seo";

/**
 * robots.txt of one help center (#191). Search engines read it at the root of a host: it
 * serves `help.client.com/robots.txt` once custom domains exist (#190). On the shared help
 * host, `/robots.txt` is the host-level file (../../robots.txt).
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ helpCenter: string }> }
): Promise<Response> {
  const { helpCenter: helpCenterSlug } = await params;
  const helpCenter = await fetchHelpCenter(decodeRouteParam(helpCenterSlug));
  if (!helpCenter) {
    return new Response("Not Found", { status: 404 });
  }
  const { basePath, links, absoluteUrl } = await getHelpCenterRequestContext(helpCenter.slug);
  const body = buildHelpCenterRobotsTxt({
    basePath,
    restricted: helpCenter.accessPolicy !== "public",
    sitemapUrl: absoluteUrl(links.sitemap()),
  });
  return new Response(body, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
}
