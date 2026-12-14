import Link from "next/link";
import { links } from "@/lib/shared";
import { Logo } from "./logo";

const nav = [
  { href: "/features", label: "Product" },
  { href: "/docs", label: "Docs" },
  { href: "/pricing", label: "Pricing" },
  { href: "/compare", label: "Compare" },
  { href: links.github, label: "Source" },
];

export function SiteHeader() {
  return (
    <header className="relative z-40 md:sticky md:top-0 border-b border-a-line bg-a-bg/80 backdrop-blur-md backdrop-saturate-150">
      <nav
        aria-label="Main"
        className="site-container flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-3"
      >
        <Link href="/" aria-label="answel home" className="flex min-h-11 items-center">
          <Logo className="h-[22px]" />
        </Link>
        <ul className="order-3 flex w-full flex-wrap gap-x-6 gap-y-1 text-sm md:order-none md:w-auto md:gap-x-7">
          {nav.map((item) => (
            <li key={item.href}>
              <Link href={item.href} className="site-link inline-flex min-h-11 items-center">
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-4 text-sm">
          <a href={links.login} className="site-link inline-flex min-h-11 items-center">
            Sign in
          </a>
          <a href={links.signup} className="site-btn-primary !min-h-10 !px-4 !text-sm">
            Start free trial
          </a>
        </div>
      </nav>
    </header>
  );
}
