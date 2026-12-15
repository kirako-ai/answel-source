"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useAuthOptional } from "@/contexts/AuthContext";
import { FounderBannerA, FounderModalA } from "@/components/founder-offer/DirectionA";
import { FounderBannerB, FounderModalB } from "@/components/founder-offer/DirectionB";
import {
  FOUNDER_ENDS_AT_UTC,
  useCountdown,
  type FounderMoment,
} from "@/components/founder-offer/shared";

/*
 * Design preview of the founder offer in the app (#406): /design-preview/founder-offer?v=a|b.
 * Open in development; in production only for an owner or admin of the active workspace.
 * Nothing here is wired to billing: the buttons do nothing, the app frame is a mock.
 * Params: `modal=daily|first_reply|trial_3_days` opens the upgrade screen, `now=<ISO>` freezes
 * the clock (screenshots, or 2027-01-01T00:00:00Z to see that everything disappears).
 */

const NAV = ["Inbox", "AI Agent", "Knowledge", "Engage", "Contacts", "Analytics", "Developers", "Settings"];
const MOMENTS: { id: FounderMoment; label: string }[] = [
  { id: "daily", label: "First visit of the day" },
  { id: "first_reply", label: "First conversation answered" },
  { id: "trial_3_days", label: "3 days of trial left" },
];

function MockApp({ banner }: { banner: React.ReactNode }) {
  return (
    <div className="flex min-h-[640px] flex-1 overflow-hidden rounded-xl border border-border bg-background">
      <aside className="hidden w-52 shrink-0 flex-col gap-1 border-r border-border p-3 md:flex">
        <span className="mb-3 px-2 font-mono text-sm text-foreground">answel</span>
        {NAV.map((item, i) => (
          <span
            key={item}
            className={`rounded-md px-2 py-1.5 text-sm ${i === 0 ? "bg-surface-2 text-foreground" : "text-muted-foreground"}`}
          >
            {item}
          </span>
        ))}
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        {banner}
        <div className="flex min-h-0 flex-1">
          <div className="w-full shrink-0 border-r border-border md:w-80">
            {["Maya Chen", "Lucas Martin", "Priya Patel", "Tom Becker", "Sofia Rossi"].map((name, i) => (
              <div key={name} className="flex flex-col gap-1 border-b border-border px-4 py-3">
                <div className="flex justify-between text-sm">
                  <span className={i === 0 ? "font-medium text-foreground" : "text-foreground"}>{name}</span>
                  <span className="font-mono text-[11px] text-muted-foreground">{`${i + 2}m`}</span>
                </div>
                <span className="h-2 w-4/5 rounded bg-surface-2" />
              </div>
            ))}
          </div>
          <div className="hidden flex-1 flex-col gap-3 p-6 md:flex">
            <span className="h-3 w-40 rounded bg-surface-2" />
            <span className="h-16 w-2/3 rounded-xl bg-surface-2" />
            <span className="ml-auto h-12 w-1/2 rounded-xl bg-primary/15" />
            <span className="h-10 w-1/2 rounded-xl bg-surface-2" />
          </div>
        </div>
      </div>
    </div>
  );
}

function Preview() {
  const params = useSearchParams();
  const auth = useAuthOptional();
  const v = params.get("v") === "b" ? "b" : "a";
  const momentParam = params.get("modal");
  const initialMoment = MOMENTS.find((m) => m.id === momentParam)?.id ?? null;
  const nowParam = params.get("now");
  const parsedNow = nowParam ? Date.parse(nowParam) : NaN;
  const remaining = useCountdown(FOUNDER_ENDS_AT_UTC, Number.isNaN(parsedNow) ? null : parsedNow);
  const [moment, setMoment] = useState<FounderMoment | null>(initialMoment);
  useEffect(() => setMoment(initialMoment), [initialMoment]);

  const role = auth?.activeWorkspace?.role;
  const allowed = process.env.NODE_ENV !== "production" || role === "owner" || role === "admin";
  if (!allowed) {
    return <p className="p-8 text-sm text-muted-foreground">Page not found.</p>;
  }

  const common = {
    remaining,
    currency: "$" as const,
    trialEndsLabel: "Dec 29",
    onLock: () => undefined,
  };
  const Banner = v === "b" ? FounderBannerB : FounderBannerA;
  const Modal = v === "b" ? FounderModalB : FounderModalA;

  return (
    <div className="flex min-h-screen flex-col gap-4 bg-canvas p-4 text-foreground">
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed border-border-strong px-3 py-2 text-xs">
        <span className="font-mono uppercase tracking-[0.08em] text-muted-foreground">
          Design preview · founder offer
        </span>
        {(["a", "b"] as const).map((d) => (
          <Link
            key={d}
            href={`?v=${d}`}
            className={`rounded-full px-2.5 py-1 ${v === d ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}
          >
            Direction {d.toUpperCase()}
          </Link>
        ))}
        <span className="text-muted-foreground">Open the screen:</span>
        {MOMENTS.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setMoment(m.id)}
            className="rounded-full border border-border px-2.5 py-1 text-muted-foreground hover:text-foreground"
          >
            {m.label}
          </button>
        ))}
      </div>
      <MockApp banner={<Banner {...common} />} />
      <Modal
        {...common}
        open={moment !== null}
        onOpenChange={(open) => !open && setMoment(null)}
        moment={moment ?? "daily"}
      />
    </div>
  );
}

export default function FounderOfferDesignPreviewPage() {
  return (
    <Suspense fallback={null}>
      <Preview />
    </Suspense>
  );
}
