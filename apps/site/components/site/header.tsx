import { SiteLink as Link } from "@/components/site/site-link";
import { links } from "@/lib/shared";
import { Logo } from "./logo";
import { HeaderFeaturesMenu } from "./header-features-menu";
import { HeaderMenu } from "./header-menu";

const nav = [
  { href: "/pricing", label: "Pricing" },
  { href: "/compare", label: "Compare" },
  { href: "/docs", label: "Docs" },
  { href: links.github, label: "Source" },
];

// One line, 56px, sticky and blurred. The button stays neutral: cyan is kept for the hero CTA.
export function SiteHeader() {
  return (
    <header className="site-header sticky top-0 z-40">
      <nav aria-label="Main" className="site-container relative flex h-14 items-center justify-between gap-4">
        <Link href="/" aria-label="answel home" className="flex min-h-11 items-center">
          <Logo className="h-[21px]" />
        </Link>
        <ul className="hidden items-center gap-x-7 text-sm md:flex">
          <li>
            <HeaderFeaturesMenu />
          </li>
          {nav.map((item) => (
            <li key={item.href}>
              <Link href={item.href} className="site-link inline-flex min-h-11 items-center">
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-2 text-sm sm:gap-4">
          <a href={links.login} className="site-link hidden min-h-11 items-center md:inline-flex">
            Sign in
          </a>
          <a href={links.signup} className="site-btn-neutral" data-analytics-cta="header_signup">
            <span className="sm:hidden">Start trial</span>
            <span className="hidden sm:inline">Start free trial</span>
          </a>
          <HeaderMenu items={nav} login={links.login} />
        </div>
      </nav>
    </header>
  );
}
