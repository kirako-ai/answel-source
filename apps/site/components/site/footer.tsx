import { SiteLink as Link } from "@/components/site/site-link";
import { links } from "@/lib/shared";
import { Logo } from "./logo";
import { ThemeToggle } from "./theme-toggle";

const columns = [
  {
    title: "Product",
    items: [
      { href: "/features", label: "Features" },
      { href: "/pricing", label: "Pricing" },
      { href: "/compare", label: "Compare" },
      { href: "/security", label: "Security" },
      { href: links.status, label: "Status" },
    ],
  },
  {
    title: "Developers",
    items: [
      { href: "/docs", label: "Docs" },
      { href: "/docs/api", label: "API reference" },
      { href: "/docs/mcp", label: "MCP server" },
      { href: links.github, label: "Source code" },
    ],
  },
  {
    title: "Legal",
    items: [
      { href: "/terms", label: "Terms" },
      { href: "/privacy", label: "Privacy" },
      { href: "/dpa", label: "Data processing" },
      { href: "/subprocessors", label: "Sub-processors" },
      { href: "/legal", label: "Legal notice" },
    ],
  },
  {
    title: "Contact",
    items: [{ href: links.support, label: links.supportEmail }],
  },
];

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-container grid grid-cols-2 gap-8 py-14 text-sm md:grid-cols-[1.4fr_repeat(4,1fr)]">
        <div className="col-span-2 flex flex-col gap-3 md:col-span-1">
          <Logo className="h-5 self-start" />
          <p className="text-a-muted">Made by Kirako, Paris.</p>
          <div className="mt-2 self-start">
            <ThemeToggle />
          </div>
        </div>
        {columns.map((column) => (
          <div key={column.title} className="flex flex-col gap-1">
            <h2 className="answel-label mb-2">{column.title}</h2>
            <ul className="flex flex-col">
              {column.items.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="site-link inline-flex min-h-8 items-center break-all"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-a-line">
        <p className="site-container py-6 text-xs text-a-muted">
          © 2026 Kirako SASU. answel is licensed under the GNU AGPL-3.0. Other product names and
          logos are trademarks of their owners, used only to describe compatibility or to compare; answel is
          not affiliated with or endorsed by them.
        </p>
      </div>
    </footer>
  );
}
