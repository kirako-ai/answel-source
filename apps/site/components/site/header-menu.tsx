"use client";

import { useEffect, useRef, useState } from "react";
import { SiteLink as Link } from "@/components/site/site-link";
import { featureGroups, getFeaturesByGroup } from "@/lib/feature-pages";
import { FeatureIcon } from "./feature-icon";
import { ChevronDownIcon } from "./home/icons";

/* Small-screen menu: a dark blurred panel under the header, with expandable Features list. */
export function HeaderMenu({ items, login }: { items: { href: string; label: string }[]; login: string }) {
  const [open, setOpen] = useState(false);
  const [featuresOpen, setFeaturesOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const closeAll = () => {
    setOpen(false);
    setFeaturesOpen(false);
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls="site-menu"
        aria-label={open ? "Close menu" : "Open menu"}
        onClick={() => setOpen(!open)}
        className="site-menu-button md:hidden"
      >
        <span aria-hidden="true" data-open={open} />
      </button>
      <div id="site-menu" hidden={!open} className="site-menu-panel max-h-[calc(100dvh-56px)] overflow-y-auto md:hidden">
        <ul className="flex flex-col">
          <li>
            <button
              type="button"
              aria-expanded={featuresOpen}
              aria-controls="site-mobile-features"
              onClick={() => setFeaturesOpen((prev) => !prev)}
              className="site-menu-link w-full cursor-pointer justify-between text-left"
            >
              <span>Features</span>
              <ChevronDownIcon
                className={`size-4 text-a-muted transition-transform duration-150 motion-reduce:transition-none ${
                  featuresOpen ? "rotate-180" : ""
                }`}
              />
            </button>
            <div id="site-mobile-features" hidden={!featuresOpen} className="border-b border-a-line pb-4">
              <Link
                href="/features"
                onClick={closeAll}
                className="mt-3 mb-2 inline-flex min-h-9 items-center font-mono text-xs text-a-accent underline-offset-4 hover:underline"
              >
                All features overview →
              </Link>
              <div className="flex flex-col gap-4 pt-1">
                {featureGroups.map((group) => (
                  <div key={group.id} className="flex flex-col gap-1">
                    <p className="font-mono text-[10.5px] font-medium tracking-[0.08em] text-a-muted uppercase">
                      {group.label}
                    </p>
                    <ul className="flex flex-col gap-0.5">
                      {getFeaturesByGroup(group.id).map((feature) => (
                        <li key={feature.slug}>
                          <Link
                            href={`/features/${feature.slug}`}
                            onClick={closeAll}
                            className="flex items-start gap-3 rounded-xl px-2 py-2.5 text-left transition-colors hover:bg-a-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent"
                          >
                            <span
                              aria-hidden="true"
                              className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md border border-a-line bg-a-surface text-a-muted"
                            >
                              <FeatureIcon id={feature.icon} className="size-3.5" />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center gap-2 text-sm font-medium text-a-text">
                                <span>{feature.name}</span>
                                {feature.comingSoon && (
                                  <span className="rounded border border-a-line px-1.5 py-0.5 font-mono text-[9px] text-a-muted uppercase">
                                    Soon
                                  </span>
                                )}
                              </span>
                              <span className="mt-0.5 block text-xs leading-snug text-a-muted">
                                {feature.menuDescription}
                              </span>
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          </li>
          {items.map((item) => (
            <li key={item.href}>
              <Link href={item.href} onClick={closeAll} className="site-menu-link">
                {item.label}
              </Link>
            </li>
          ))}
          <li>
            <a href={login} className="site-menu-link">
              Sign in
            </a>
          </li>
        </ul>
      </div>
    </>
  );
}
