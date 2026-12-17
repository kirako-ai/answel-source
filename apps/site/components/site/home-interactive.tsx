"use client";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { SiteLink as Link } from "@/components/site/site-link";
import { CodeWindow } from "./home/code-frame";
import { CheckIcon, CopyIcon } from "./home/icons";

/* ---------- copy ---------- */

export function CopyButton({ text, label, compact = false }: { text: string; label: string; compact?: boolean }) {
  const [copied, setCopied] = useState(false);

  function handleCopy() {
    navigator.clipboard
      ?.writeText(text)
      .then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      })
      .catch(() => {});
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={label}
      className={`home-copy ${compact ? "home-copy-icon" : ""}`}
    >
      {copied ? <CheckIcon className="text-a-accent" /> : <CopyIcon />}
      {!compact && <span>{copied ? "Copied" : "Copy"}</span>}
      <span className="sr-only" aria-live="polite">
        {copied ? "Copied" : ""}
      </span>
    </button>
  );
}

const widgetSnippet = `<script
  src="https://cdn.answel.com/widget.js"
  data-answel-convex-url="YOUR_BACKEND_URL"
  data-answel-workspace-id="YOUR_WORKSPACE_ID"
></script>`;

/** The install line next to the hero button. Copies the full quickstart snippet. */
export function InstallSnippet() {
  return (
    <div className="home-install">
      <code className="min-w-0 truncate">
        <span className="hidden text-a-muted min-[420px]:inline">&lt;script src=&quot;</span>
        <span className="text-a-text">cdn.answel.com/widget.js</span>
        <span className="hidden text-a-muted min-[420px]:inline">&quot;&gt;</span>
      </code>
      <CopyButton text={widgetSnippet} label="Copy the widget install snippet" compact />
    </div>
  );
}

/* ---------- tabs ---------- */

export type CodeTab = {
  key: string;
  label: string;
  shortLabel?: string;
  icon?: ReactNode;
  title: string;
  copy?: string;
  docs?: { href: string; label: string };
  note?: string;
  panel: ReactNode;
};

/** Keyboard model of the WAI-ARIA tabs pattern: roving tabIndex, arrows, Home and End. */
function useTabs(count: number, initial = 0) {
  const [active, setActive] = useState(initial);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  function onKeyDown(e: KeyboardEvent) {
    let next = active;
    if (e.key === "ArrowRight") next = (active + 1) % count;
    else if (e.key === "ArrowLeft") next = (active - 1 + count) % count;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = count - 1;
    else return;
    e.preventDefault();
    setActive(next);
    refs.current[next]?.focus();
  }
  return { active, setActive, refs, onKeyDown };
}

export function CodeTabs({
  tabs,
  label,
  initial = 0,
  className = "",
  minHeight,
}: {
  tabs: CodeTab[];
  label: string;
  initial?: number;
  className?: string;
  minHeight?: string;
}) {
  const id = useId();
  const { active, setActive, refs, onKeyDown } = useTabs(tabs.length, initial);
  const tab = tabs[active];
  return (
    <CodeWindow
      className={className}
      title={
        <span role="tablist" aria-label={label} className="home-tablist" onKeyDown={onKeyDown} style={{ ["--tab-i" as string]: active, ["--tab-n" as string]: tabs.length }}>
          {tabs.map((t, i) => (
            <button
              key={t.key}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`${id}-tab-${t.key}`}
              aria-selected={i === active}
              aria-controls={`${id}-panel-${t.key}`}
              tabIndex={i === active ? 0 : -1}
              onClick={() => setActive(i)}
              className="home-tab"
            >
              <span className="hidden sm:inline-flex">{t.icon}</span>
              {t.shortLabel ? (
                <>
                  <span className="sm:hidden">{t.shortLabel}</span>
                  <span className="hidden sm:inline">{t.label}</span>
                </>
              ) : (
                <span>{t.label}</span>
              )}
            </button>
          ))}
        </span>
      }
      actions={tab.copy ? <CopyButton text={tab.copy} label={`Copy the ${tab.label} example`} compact /> : undefined}
      footer={
        <>
          <span className="truncate">{tab.title}</span>
          {tab.docs && (
            <Link href={tab.docs.href} className="text-a-accent hover:underline">
              {tab.docs.label} →
            </Link>
          )}
        </>
      }
    >
      {tabs.map((t, i) => (
        <div
          key={t.key}
          role="tabpanel"
          id={`${id}-panel-${t.key}`}
          aria-labelledby={`${id}-tab-${t.key}`}
          hidden={i !== active}
          tabIndex={0}
          style={minHeight ? { minHeight } : undefined}
          className="focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-a-accent"
        >
          {t.panel}
        </div>
      ))}
    </CodeWindow>
  );
}

/* ---------- MCP tool chips that point at their call in the session ---------- */

export function McpToolChips({ tools, inSession }: { tools: string[]; inSession: string[] }) {
  const [on, setOn] = useState<string | null>(null);
  useEffect(() => {
    document.querySelectorAll<HTMLElement>("[data-mcp-call]").forEach((el) => {
      el.dataset.dim = on && el.dataset.mcpCall !== on ? "true" : "false";
      el.dataset.lit = on === el.dataset.mcpCall ? "true" : "false";
    });
  }, [on]);
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="MCP tools">
      {tools.map((tool) => {
        const live = inSession.includes(tool);
        return (
          <li key={tool}>
            {live ? (
              <button
                type="button"
                aria-pressed={on === tool}
                onClick={() => setOn(on === tool ? null : tool)}
                className="home-chip home-chip-live"
              >
                <i aria-hidden="true" />
                {tool}
              </button>
            ) : (
              <code className="home-chip">{tool}</code>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/* ---------- hero: inbox or widget on small screens ---------- */

export function StageSwitch() {
  const [view, setView] = useState<"inbox" | "widget">("inbox");
  useEffect(() => {
    document.querySelector("[data-home-stage]")?.setAttribute("data-view", view);
  }, [view]);
  return (
    <div className="home-segmented sm:hidden" role="group" aria-label="Choose the view">
      {(["inbox", "widget"] as const).map((v) => (
        <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>
          {v === "inbox" ? "Inbox" : "Widget"}
        </button>
      ))}
    </div>
  );
}

/* ---------- product bento demos ---------- */

// The client's color, and the fill and text the widget computes from it in dark theme
// (computePrimaryFill and readableTextOnColor in apps/widget/src/utils/themeColors.ts): a graphite
// too close to the dark background gives way to the text color. Never answel's cyan.
const accents = [
  { name: "Blue", color: "#2563eb", fill: "#2563eb", fg: "#ffffff" },
  { name: "Graphite", color: "#111317", fill: "#ededed", fg: "#0a0a0a" },
  { name: "Green", color: "#059669", fill: "#059669", fg: "#0a0a0a" },
  { name: "Orange", color: "#ea580c", fill: "#ea580c", fg: "#0a0a0a" },
  { name: "Violet", color: "#7c3aed", fill: "#7c3aed", fg: "#ffffff" },
  { name: "Yellow", color: "#facc15", fill: "#facc15", fg: "#0a0a0a" },
];

export function WidgetColors() {
  const [i, setI] = useState(0);
  const a = accents[i];
  return (
    <div
      className="home-widget-demo"
      style={{ ["--demo-accent" as string]: a.fill, ["--demo-fg" as string]: a.fg }}
    >
      <div className="flex flex-wrap items-center gap-2.5" role="group" aria-label="Widget color">
        {accents.map((c, n) => (
          <button
            key={c.name}
            type="button"
            aria-pressed={n === i}
            aria-label={c.name}
            onClick={() => setI(n)}
            className="home-swatch"
            style={{ background: c.color }}
          />
        ))}
      </div>
      <div className="mt-5 flex items-end justify-end gap-3" aria-hidden="true">
        <span className="home-demo-bubble">Hi! Ask us anything about Lumen.</span>
        <span className="home-demo-launcher">
          {/* Lucide message-circle, like the widget's launcher */}
          <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />
          </svg>
        </span>
      </div>
    </div>
  );
}

const tourSteps = [
  { target: 0, title: "Connect your repo", text: "Step 1 of 3 · Pick the project to watch." },
  { target: 1, title: "Bring your team in", text: "Step 2 of 3 · Seats are shared." },
  { target: 2, title: "Ship your first alert", text: "Step 3 of 3 · Done in a minute." },
];

export function OnboardingDemo() {
  const [step, setStep] = useState(0);
  const s = tourSteps[step];
  return (
    <div className="home-tour" data-step={step}>
      <div className="flex gap-2" aria-hidden="true">
        {["Repository", "Invite", "Alerts"].map((l, n) => (
          <span key={l} className="home-tour-target" data-on={n === s.target}>
            {l}
          </span>
        ))}
      </div>
      <div className="home-tour-tip" style={{ ["--x" as string]: s.target }}>
        <span className="block text-[13px] font-medium text-a-text">{s.title}</span>
        <span className="mt-0.5 block text-[12.5px] text-a-muted">{s.text}</span>
        <span className="mt-2.5 flex items-center justify-between">
          <span className="flex gap-1" aria-hidden="true">
            {tourSteps.map((_, n) => (
              <i key={n} className={`size-1.5 rounded-full ${n === step ? "bg-a-accent" : "bg-white/25"}`} />
            ))}
          </span>
          <button
            type="button"
            onClick={() => setStep((step + 1) % tourSteps.length)}
            className="rounded-full bg-a-text px-3 py-1 text-[11.5px] font-medium text-a-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent"
          >
            {step === tourSteps.length - 1 ? "Restart" : "Next"}
          </button>
        </span>
      </div>
    </div>
  );
}

// A fixed, illustrative distribution for the demo (not a measurement).
const npsDemo = [1, 0, 1, 1, 2, 3, 4, 7, 12, 15, 14];

export function NpsDemo() {
  const [pick, setPick] = useState<number | null>(null);
  const counts = npsDemo.map((c, n) => (n === pick ? c + 1 : c));
  const total = counts.reduce((a, b) => a + b, 0);
  const pro = counts.slice(9).reduce((a, b) => a + b, 0);
  const det = counts.slice(0, 7).reduce((a, b) => a + b, 0);
  const pas = total - pro - det;
  return (
    <div>
      <p className="mb-2.5 text-[13px] text-a-text" id="nps-q">
        How likely are you to recommend Lumen to a colleague?
      </p>
      <div className="flex gap-1" role="group" aria-labelledby="nps-q">
        {Array.from({ length: 11 }, (_, n) => (
          <button
            key={n}
            type="button"
            aria-pressed={pick === n}
            onClick={() => setPick(n)}
            className="home-nps"
          >
            {n}
          </button>
        ))}
      </div>
      <div className="mt-3 flex h-1.5 overflow-hidden rounded-full bg-white/[0.06]" aria-hidden="true">
        <span className="bg-white/25 transition-[width] duration-300" style={{ width: `${(det / total) * 100}%` }} />
        <span className="bg-white/50 transition-[width] duration-300" style={{ width: `${(pas / total) * 100}%` }} />
        <span className="bg-a-accent transition-[width] duration-300" style={{ width: `${(pro / total) * 100}%` }} />
      </div>
      <p className="mt-2 font-mono text-[11px] text-a-muted tabular-nums" aria-live="polite">
        {pick === null ? "Pick a score" : `Thanks! Score ${pick} recorded.`} · NPS {Math.round(((pro - det) / total) * 100)}{" "}
        <span className="text-white/40">(demo data)</span>
      </p>
    </div>
  );
}

/* ---------- live support widget ---------- */

export function LiveWidgetButton() {
  return (
    <button
      type="button"
      className="site-btn-secondary !min-h-10 !text-sm"
      onClick={() => {
        const root = document.getElementById("answel-widget")?.shadowRoot;
        root?.querySelector<HTMLButtonElement>('[data-testid="widget-launcher"]')?.click();
      }}
    >
      Try the live widget on this page
    </button>
  );
}

/* ---------- page effects: reveal on scroll, spotlight borders on card grids ---------- */

export function HomeEffects() {
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const items = Array.from(document.querySelectorAll<HTMLElement>(".home-reveal"));
    let cleanupIo: (() => void) | undefined;
    if (reduce || !("IntersectionObserver" in window)) {
      items.forEach((el) => el.setAttribute("data-shown", ""));
    } else {
      const io = new IntersectionObserver(
        (entries) => {
          let n = 0;
          for (const e of entries) {
            if (!e.isIntersecting) continue;
            const el = e.target as HTMLElement;
            el.style.transitionDelay = `${Math.min(n++, 6) * 60}ms`;
            el.setAttribute("data-shown", "");
            io.unobserve(el);
          }
        },
        { threshold: 0.1, rootMargin: "0px 0px -5% 0px" }
      );
      // Already on screen at load: shown at once, so nothing blinks.
      items.forEach((el) => {
        if (el.getBoundingClientRect().top < window.innerHeight) el.setAttribute("data-shown", "");
      });
      document.documentElement.classList.add("home-js");
      items.forEach((el) => {
        if (!el.hasAttribute("data-shown")) io.observe(el);
      });
      cleanupIo = () => io.disconnect();
    }

    const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const grids = fine && !reduce ? Array.from(document.querySelectorAll<HTMLElement>("[data-spotlight]")) : [];
    const handlers = grids.map((grid) => {
      const onMove = (e: PointerEvent) => {
        for (const card of grid.querySelectorAll<HTMLElement>(".home-card")) {
          const r = card.getBoundingClientRect();
          card.style.setProperty("--mx", `${e.clientX - r.left}px`);
          card.style.setProperty("--my", `${e.clientY - r.top}px`);
        }
      };
      grid.addEventListener("pointermove", onMove, { passive: true });
      return () => grid.removeEventListener("pointermove", onMove);
    });
    return () => {
      cleanupIo?.();
      handlers.forEach((h) => h());
    };
  }, []);
  return null;
}
