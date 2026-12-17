import { SiteLink as Link } from "@/components/site/site-link";
import { links, supportReplyPromise } from "@/lib/shared";
import { isFounderOfferOpen } from "@/lib/pricing";
import { Logo } from "./logo";
import { ThemeToggle } from "./theme-toggle";
import { CookieSettingsButton } from "./consent-banner";

const columns = [
  {
    title: "Product",
    items: [
      { href: "/features", label: "Features" },
      { href: "/features/ai-agent", label: "AI Agent" },
      { href: "/features/shared-inbox", label: "Shared Inbox" },
      { href: "/features/mobile-sdks", label: "Mobile SDKs" },
      { href: "/features/api-mcp", label: "API & MCP" },
      { href: "/features/open-source", label: "Open Source" },
      { href: "/pricing", label: "Pricing" },
      // Listed while the founder offer is open at build time (#406)
      ...(isFounderOfferOpen() ? [{ href: "/founder", label: "Founder price" }] : []),
      { href: "/compare", label: "Compare" },
    ],
  },
  {
    title: "Developers",
    items: [
      { href: "/docs", label: "Documentation" },
      { href: "/docs/quickstart", label: "Quickstart" },
      { href: "/docs/webhooks", label: "Webhooks" },
      { href: links.github, label: "Source code" },
      { href: links.status, label: "Live status" },
    ],
  },
  {
    title: "Trust & Legal",
    items: [
      { href: "/security", label: "Security" },
      { href: "/privacy", label: "Privacy" },
      { href: "/terms", label: "Terms" },
      { href: "/dpa", label: "DPA" },
      { href: "/subprocessors", label: "Sub-processors" },
      { href: "/legal", label: "Legal notice" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-container flex flex-col gap-12 py-14 text-sm md:flex-row md:items-start md:justify-between md:gap-16">
        <div className="flex max-w-xs flex-col gap-3">
          <Logo className="h-5 self-start" />
          <p className="text-a-muted">Kirako, Paris.</p>
          <p className="text-a-muted">
            <a href={links.support} className="site-link">
              {links.supportEmail}
            </a>
            <br />
            {supportReplyPromise}
          </p>
          <div className="mt-2 self-start">
            <ThemeToggle />
          </div>
        </div>
        <div className="grid flex-1 grid-cols-2 gap-x-8 gap-y-10 sm:grid-cols-3 md:max-w-[760px]">
          {columns.map((column) => (
            <div key={column.title} className="flex flex-col gap-1">
              <h2 className="answel-label mb-2">{column.title}</h2>
              <ul className="flex flex-col">
                {column.items.map((item) => (
                  <li key={item.href}>
                    <Link href={item.href} className="site-link inline-flex min-h-8 items-center">
                      {item.label}
                    </Link>
                  </li>
                ))}
                {column.title === "Trust & Legal" ? (
                  <li>
                    <CookieSettingsButton className="site-link inline-flex min-h-8 cursor-pointer items-center text-left" />
                  </li>
                ) : null}
              </ul>
            </div>
          ))}
        </div>
      </div>
      <div className="border-t border-a-line">
        <p className="site-container py-6 text-xs text-a-muted">
          © 2026 Kirako. answel is licensed under the GNU AGPL-3.0. Other product names and
          logos are trademarks of their owners, used only to describe compatibility or to compare; answel is
          not affiliated with or endorsed by them.
        </p>
      </div>
    </footer>
  );
}
