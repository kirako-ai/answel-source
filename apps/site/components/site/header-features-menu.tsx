"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { SiteLink as Link } from "@/components/site/site-link";
import {
  getFeaturesByGroup,
  type FeaturePageData,
} from "@/lib/feature-pages";
import { FeatureIcon } from "./feature-icon";
import { ChevronDownIcon } from "./home/icons";

const supportFeatures = getFeaturesByGroup("support");
const engageFeatures = getFeaturesByGroup("engage");
const mobileFeatures = getFeaturesByGroup("mobile");
const platformFeatures = getFeaturesByGroup("platform");

function MegaMenuList({
  label,
  items,
  onSelect,
}: {
  label: string;
  items: FeaturePageData[];
  onSelect: () => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <p className="px-2.5 font-mono text-[10.5px] font-medium tracking-[0.08em] text-a-muted uppercase">
        {label}
      </p>
      <ul className="flex flex-col gap-0.5">
        {items.map((item) => (
          <li key={item.slug}>
            <Link
              href={`/features/${item.slug}`}
              onClick={onSelect}
              className="group flex items-start gap-3 rounded-xl px-2.5 py-2 transition-colors hover:bg-a-surface-2 focus-visible:bg-a-surface-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-a-accent"
            >
              <span
                aria-hidden="true"
                className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border border-a-line bg-a-surface text-a-muted transition-colors group-hover:border-a-accent/40 group-hover:text-a-accent"
              >
                <FeatureIcon id={item.icon} className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 text-[13.5px] leading-snug font-medium text-a-text">
                  <span className="truncate">{item.name}</span>
                  {item.comingSoon && (
                    <span className="rounded border border-a-line bg-a-surface px-1.5 py-0.5 font-mono text-[9.5px] tracking-[0.06em] text-a-muted uppercase">
                      Soon
                    </span>
                  )}
                </span>
                <span className="mt-0.5 block line-clamp-2 text-[12px] leading-snug text-a-muted">
                  {item.menuDescription}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/*
 * Desktop "Features" dropdown mega-menu. Keyboard accessible (Enter/Space/ArrowDown to open,
 * Escape to close and restore focus, outside click closes). Grouped in 3 balanced columns:
 * Support (5), Engage (4), Mobile + Platform (2 + 2).
 */
export function HeaderFeaturesMenu() {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openedByHoverAtRef = useRef<number>(0);

  const cancelCloseTimer = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const scheduleClose = () => {
    cancelCloseTimer();
    closeTimerRef.current = setTimeout(() => setOpen(false), 140);
  };

  useEffect(() => {
    return () => cancelCloseTimer();
  }, []);

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  function onTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      requestAnimationFrame(() => {
        panelRef.current?.querySelector<HTMLAnchorElement>("a")?.focus();
      });
    }
  }

  return (
    <div
      ref={containerRef}
      className="static"
      onMouseEnter={() => {
        cancelCloseTimer();
        if (!open) {
          openedByHoverAtRef.current = Date.now();
          setOpen(true);
        }
      }}
      onMouseLeave={scheduleClose}
      onBlur={(event) => {
        if (!containerRef.current?.contains(event.relatedTarget as Node | null)) {
          setOpen(false);
        }
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls="site-features-menu"
        aria-haspopup="true"
        onClick={() => {
          if (Date.now() - openedByHoverAtRef.current < 350) {
            return;
          }
          setOpen((prev) => !prev);
        }}
        onKeyDown={onTriggerKeyDown}
        className={`site-link inline-flex min-h-11 cursor-pointer items-center gap-1.5 ${
          open ? "text-a-text" : ""
        }`}
      >
        <span>Features</span>
        <ChevronDownIcon
          className={`size-3.5 transition-transform duration-150 motion-reduce:transition-none ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div
          ref={panelRef}
          id="site-features-menu"
          role="region"
          aria-label="Features"
          className="site-mega-menu absolute top-full right-4 left-4 z-50 mx-auto max-w-[1060px] pt-2 sm:right-8 sm:left-8"
        >
          <div className="site-mega-panel overflow-hidden rounded-2xl border border-a-line">
            <div className="grid gap-6 p-5 lg:grid-cols-3 lg:gap-5 lg:p-6">
              <MegaMenuList
                label="Support"
                items={supportFeatures}
                onSelect={() => setOpen(false)}
              />
              <MegaMenuList
                label="Engage"
                items={engageFeatures}
                onSelect={() => setOpen(false)}
              />
              <div className="flex flex-col gap-5">
                <MegaMenuList
                  label="Mobile"
                  items={mobileFeatures}
                  onSelect={() => setOpen(false)}
                />
                <div className="border-t border-a-line pt-4">
                  <MegaMenuList
                    label="Platform"
                    items={platformFeatures}
                    onSelect={() => setOpen(false)}
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-a-line bg-a-surface/70 px-6 py-3.5 text-xs">
              <span className="font-mono text-[11px] text-a-muted">
                Every feature included in one flat plan · 14-day free trial, no card
              </span>
              <div className="flex flex-wrap items-center gap-5">
                <Link
                  href="/features"
                  onClick={() => setOpen(false)}
                  className="font-mono text-[11.5px] font-medium text-a-accent underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent"
                >
                  All features overview →
                </Link>
                <Link
                  href="/compare"
                  onClick={() => setOpen(false)}
                  className="font-mono text-[11.5px] text-a-muted underline-offset-4 hover:text-a-text hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent"
                >
                  Compare competitors →
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
