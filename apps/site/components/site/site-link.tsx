import Link from "next/link";
import type { AnchorHTMLAttributes } from "react";

// Pages that load the Fumadocs styles (docs and legal pages): no prefetch from answel.com pages,
// so their stylesheet is not downloaded until the reader opens one of them.
const heavy = ["/docs", "/dpa", "/privacy", "/terms", "/subprocessors", "/legal"];

type SiteLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  href: string;
  prefetch?: boolean;
};

export function SiteLink({ href, prefetch, ...rest }: SiteLinkProps) {
  const noPrefetch = heavy.some((p) => href === p || href.startsWith(`${p}/`) || href.startsWith(`${p}#`));
  return <Link href={href} prefetch={noPrefetch ? false : prefetch} {...rest} />;
}
