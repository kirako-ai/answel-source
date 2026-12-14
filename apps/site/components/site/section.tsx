import type { ReactNode } from "react";

// A page section separated by a 1px border, with an optional mono label and title.
export function Section({
  id,
  label,
  title,
  intro,
  children,
  className = "",
}: {
  id?: string;
  label?: string;
  title?: ReactNode;
  intro?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <section id={id} className="border-t border-a-line">
      <div className={`site-container flex flex-col gap-10 py-16 md:py-24 ${className}`}>
        {(label || title || intro) && (
          <div className="flex max-w-[720px] flex-col gap-3">
            {label && <p className="answel-label">{label}</p>}
            {title && (
              <h2 className="text-[32px] leading-[1.1] font-medium tracking-[-0.035em] md:text-[40px]">
                {title}
              </h2>
            )}
            {intro && <p className="text-a-muted">{intro}</p>}
          </div>
        )}
        {children}
      </div>
    </section>
  );
}

// Page header: label, h1 and lead paragraph.
export function PageHero({
  label,
  title,
  lead,
  children,
  center = false,
}: {
  label: string;
  title: ReactNode;
  lead?: ReactNode;
  children?: ReactNode;
  center?: boolean;
}) {
  return (
    <section
      className={`site-container flex flex-col gap-5 pt-16 pb-12 md:pt-20 ${center ? "items-center text-center" : ""}`}
    >
      <p className="answel-label">{label}</p>
      <h1 className="max-w-[900px] text-[40px] leading-[1.05] font-medium tracking-[-0.04em] md:text-[56px]">
        {title}
      </h1>
      {lead && <p className="max-w-[640px] text-lg text-a-muted">{lead}</p>}
      {children}
    </section>
  );
}

// Uppercase mono status badge preceded by a dot: "● OPEN".
export function StatusBadge({
  tone,
  children,
}: {
  tone: "ai" | "open" | "snoozed";
  children: ReactNode;
}) {
  const color = {
    ai: "var(--answel-accent)",
    open: "var(--answel-status-open)",
    snoozed: "var(--answel-status-snoozed)",
  }[tone];
  return (
    <span
      className="self-start rounded-full border px-2 py-0.5 font-mono text-[11px]"
      style={{ color, borderColor: `color-mix(in srgb, ${color} 45%, transparent)` }}
    >
      <span aria-hidden="true">● </span>
      {children}
    </span>
  );
}

export function Check() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      className="mt-1 size-4 shrink-0 text-a-accent"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3 8.5l3 3 7-7" />
    </svg>
  );
}
