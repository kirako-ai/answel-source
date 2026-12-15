"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useCountdown } from "./countdown";
import { PageA, StripA } from "./direction-a";
import { PageB, StripB } from "./direction-b";

/*
 * Preview of the founder offer directions (#406), at /preview/founder?v=a or ?v=b.
 * Not linked, not in the sitemap, noindex. `now=<ISO date>` freezes the clock (screenshots,
 * or `now=2027-01-01T00:00:00Z` to see the closed state).
 */
function useParams() {
  const params = useSearchParams();
  const v = params.get("v") === "b" ? "b" : "a";
  const nowParam = params.get("now");
  const parsed = nowParam ? Date.parse(nowParam) : NaN;
  return { v, frozenNow: Number.isNaN(parsed) ? null : parsed };
}

function StripInner() {
  const { v, frozenNow } = useParams();
  const r = useCountdown(undefined, frozenNow);
  return v === "b" ? <StripB r={r} /> : <StripA r={r} />;
}

function PageInner() {
  const { v, frozenNow } = useParams();
  const r = useCountdown(undefined, frozenNow);
  return v === "b" ? <PageB r={r} /> : <PageA r={r} />;
}

export function FounderPreviewStrip() {
  return (
    <Suspense fallback={null}>
      <StripInner />
    </Suspense>
  );
}

export function FounderPreviewPage() {
  return (
    <Suspense fallback={null}>
      <PageInner />
    </Suspense>
  );
}
