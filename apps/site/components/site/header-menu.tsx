"use client";
import { useEffect, useRef, useState } from "react";
import { SiteLink as Link } from "@/components/site/site-link";

/* Small-screen menu: a dark blurred panel under the header, closed by Escape or a link. */
export function HeaderMenu({ items, login }: { items: { href: string; label: string }[]; login: string }) {
  const [open, setOpen] = useState(false);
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
      <div id="site-menu" hidden={!open} className="site-menu-panel md:hidden">
        <ul className="flex flex-col">
          {items.map((item) => (
            <li key={item.href}>
              <Link href={item.href} onClick={() => setOpen(false)} className="site-menu-link">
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
