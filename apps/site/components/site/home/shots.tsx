import type { ReactNode } from "react";

/*
 * Real product captures for the home page (docs/design/homepage-improvements-2026-12-14.md):
 * the "Lumen" demo workspace on answel-test (fictional data, no customer data) and the native
 * iOS app on the App Store review demo account (docs/store-assets). Exported to WebP in
 * public/home, each in two widths; the browser picks with srcSet and sizes.
 */
export const shots = {
  inbox: { small: "/home/inbox-1100.webp", large: "/home/inbox-2200.webp", sw: 1100, lw: 2200, w: 2200, h: 1375 },
  conversation: { small: "/home/conversation-390.webp", large: "/home/conversation-780.webp", sw: 390, lw: 780, w: 780, h: 860 },
  widget: { small: "/home/widget-380.webp", large: "/home/widget-760.webp", sw: 380, lw: 760, w: 760, h: 1120 },
  mobile: { small: "/home/mobile-390.webp", large: "/home/mobile-780.webp", sw: 390, lw: 780, w: 780, h: 1695 },
  tickets: { small: "/home/tickets-700.webp", large: "/home/tickets-1400.webp", sw: 700, lw: 1400, w: 1400, h: 730 },
  settingsAi: { small: "/home/settings-ai-700.webp", large: "/home/settings-ai-1400.webp", sw: 700, lw: 1400, w: 1400, h: 867 },
  helpCenter: { small: "/home/help-center-700.webp", large: "/home/help-center-1400.webp", sw: 700, lw: 1400, w: 1400, h: 875 },
} as const;

export type ShotName = keyof typeof shots;

export function srcSet(name: ShotName) {
  const s = shots[name];
  return `${s.small} ${s.sw}w, ${s.large} ${s.lw}w`;
}

export function Shot({
  name,
  alt,
  sizes,
  className = "",
  priority = false,
  eager = false,
}: {
  name: ShotName;
  alt: string;
  sizes: string;
  className?: string;
  priority?: boolean;
  /** Above the fold but not the LCP: loads at once without competing for priority. */
  eager?: boolean;
}) {
  const s = shots[name];
  return (
    // Static export: no image optimizer, so plain <img> with prebuilt WebP sizes.
    <img
      src={s.large}
      srcSet={srcSet(name)}
      sizes={sizes}
      width={s.w}
      height={s.h}
      alt={alt}
      loading={priority || eager ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : undefined}
      decoding="async"
      className={`block h-auto w-full ${className}`}
    />
  );
}

// A quiet app window: three dots and the address, over a dark capture.
export function AppWindow({
  url,
  children,
  className = "",
}: {
  url: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <figure className={`home-window ${className}`}>
      <div className="flex h-9 items-center gap-1.5 border-b border-white/[0.06] px-3.5" aria-hidden="true">
        <i className="size-2.5 rounded-full bg-white/[0.12]" />
        <i className="size-2.5 rounded-full bg-white/[0.12]" />
        <i className="size-2.5 rounded-full bg-white/[0.12]" />
        <span className="ml-3 truncate font-mono text-[11px] text-white/40">{url}</span>
      </div>
      {children}
    </figure>
  );
}
