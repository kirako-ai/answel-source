import type { SVGProps } from "react";

/* Monochrome 16px icons (currentColor). Platform marks are simplified single-color glyphs. */
type P = SVGProps<SVGSVGElement>;
const base = (p: P) => ({
  width: 16,
  height: 16,
  "aria-hidden": true as const,
  focusable: "false" as const,
  ...p,
});
const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" } as const;

export const SwiftIcon = (p: P) => (
  <svg viewBox="0 0 256 256" fill="currentColor" {...base(p)}>
    <path d="M144.7 38c84.4 57.4 57.1 120.7 57.1 120.7s24 27.1 14.3 50.8c0 0-9.9-16.6-26.5-16.6-16 0-25.4 16.6-57.6 16.6-71.7 0-105.6-59.9-105.6-59.9C91 192.1 135.1 162 135.1 162c-29.1-16.9-91-97.7-91-97.7 53.9 45.9 77.2 58 77.2 58-13.9-11.5-52.9-67.7-52.9-67.7 31.2 31.6 93.2 75.7 93.2 75.7C179.2 81.5 144.7 38 144.7 38z" />
  </svg>
);
export const KotlinIcon = (p: P) => (
  <svg viewBox="0 0 24 24" fill="currentColor" {...base(p)}>
    <path d="M3 3h18l-9 9 9 9H3z" />
  </svg>
);
export const ReactIcon = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} strokeWidth={1.3} {...base(p)}>
    <ellipse cx="12" cy="12" rx="10" ry="4" />
    <ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(60 12 12)" />
    <ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(120 12 12)" />
    <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
  </svg>
);
export const McpIcon = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...base(p)}>
    <path d="M4 12.5 11.5 5a3 3 0 0 1 4.2 4.2L9.6 15.3" />
    <path d="M13.4 7.4 7.8 13a3 3 0 0 0 4.2 4.2l6-6a3 3 0 0 1 4.2 4.2L16 21" />
  </svg>
);
export const BracesIcon = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...base(p)}>
    <path d="M8 4c-2 0-3 1-3 3v2c0 1.5-1 3-2 3 1 0 2 1.5 2 3v2c0 2 1 3 3 3M16 4c2 0 3 1 3 3v2c0 1.5 1 3 2 3-1 0-2 1.5-2 3v2c0 2-1 3-3 3" />
  </svg>
);
export const WebhookIcon = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...base(p)}>
    <path d="M10 6.5a3.5 3.5 0 1 1 5 3.2L18 15" />
    <path d="M6.5 13.5a3.5 3.5 0 1 0 4.4 4.5H17" />
    <path d="M17.5 21a3.5 3.5 0 1 0-1-6.9L13 8" />
  </svg>
);
export const TerminalIcon = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...base(p)}>
    <path d="m5 8 4 4-4 4M12 16h7" />
  </svg>
);
export const InboxIcon = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...base(p)}>
    <path d="M3 13h5l1.5 3h5L16 13h5M5.5 5h13L21 13v6H3v-6z" />
  </svg>
);
export const BookIcon = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...base(p)}>
    <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5zM4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5" />
  </svg>
);
export const ChatIcon = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...base(p)}>
    <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
  </svg>
);
export const TicketIcon = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...base(p)}>
    <path d="M3 8a2 2 0 0 0 0 4v0a2 2 0 0 1 0 4v3h18v-3a2 2 0 0 1 0-4 2 2 0 0 0 0-4V5H3zM14 5v14" strokeDasharray="0" />
  </svg>
);
export const CursorIcon = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...base(p)}>
    <path d="m5 3 6 17 2.5-7.5L21 10z" />
  </svg>
);
export const GaugeIcon = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...base(p)}>
    <path d="M4 18a8 8 0 1 1 16 0M12 14l4-5" />
  </svg>
);
export const SendIcon = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...base(p)}>
    <path d="M21 3 10 14M21 3l-7 18-4-7-7-4z" />
  </svg>
);
export const ArrowIcon = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...base(p)}>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);
export const GithubIcon = (p: P) => (
  <svg viewBox="0 0 24 24" fill="currentColor" {...base(p)}>
    <path d="M12 .5a11.5 11.5 0 0 0-3.6 22.4c.6.1.8-.3.8-.6v-2c-3.2.7-3.9-1.5-3.9-1.5-.5-1.3-1.3-1.7-1.3-1.7-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.7-1.6-2.6-.3-5.3-1.3-5.3-5.7 0-1.3.5-2.3 1.2-3.1-.1-.3-.5-1.5.1-3.1 0 0 1-.3 3.2 1.2a11 11 0 0 1 5.8 0c2.2-1.5 3.2-1.2 3.2-1.2.6 1.6.2 2.8.1 3.1.8.8 1.2 1.8 1.2 3.1 0 4.4-2.7 5.4-5.3 5.7.4.4.8 1.1.8 2.2v3.2c0 .3.2.7.8.6A11.5 11.5 0 0 0 12 .5z" />
  </svg>
);
export const ShieldIcon = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...base(p)}>
    <path d="M12 3 4 6v6c0 4.5 3.4 8.2 8 9 4.6-.8 8-4.5 8-9V6z" />
  </svg>
);
export const TagIcon = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...base(p)}>
    <path d="M3 12V3h9l9 9-9 9zM7.5 7.5h.01" />
  </svg>
);
export const CopyIcon = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...base(p)}>
    <rect x="8" y="8" width="13" height="13" rx="2" />
    <path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" />
  </svg>
);
export const CheckIcon = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...base(p)}>
    <path d="m5 12 5 5L20 7" />
  </svg>
);
export const SparkIcon = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...base(p)}>
    <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6.3 6.3l2.8 2.8M14.9 14.9l2.8 2.8M17.7 6.3l-2.8 2.8M9.1 14.9l-2.8 2.8" />
  </svg>
);
export const ChecklistIcon = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...base(p)}>
    <path d="m4 7 2 2 4-4M13 7h7M4 17l2 2 4-4M13 17h7" />
  </svg>
);
export const SmartphoneIcon = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...base(p)}>
    <rect x="6" y="2.5" width="12" height="19" rx="2.5" />
    <path d="M11 18h2" />
  </svg>
);
export const DevicesIcon = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...base(p)}>
    <rect x="3" y="4" width="11" height="16" rx="2" />
    <path d="M14 8h5a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-5" />
    <path d="M7.5 16.5h2" />
  </svg>
);
export const ChevronDownIcon = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...base(p)}>
    <path d="m6 9 6 6 6-6" />
  </svg>
);
