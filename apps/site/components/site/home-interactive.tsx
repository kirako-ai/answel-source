"use client";
import { useEffect, useState } from "react";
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
