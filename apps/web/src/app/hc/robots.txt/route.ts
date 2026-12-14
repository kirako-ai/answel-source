import { buildHelpHostRobotsTxt } from "@/lib/helpCenter/seo";

/** robots.txt at the root of the shared help host (help.answel.com/robots.txt). */
export function GET(): Response {
  return new Response(buildHelpHostRobotsTxt(), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
}
