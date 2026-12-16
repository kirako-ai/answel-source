"use client";

import { useEffect, useState } from "react";
import { isVisitorOnline } from "@answel/types";

const LIVE_CLOCK_INTERVAL_MS = 15_000;

export function useLiveClock(intervalMs = LIVE_CLOCK_INTERVAL_MS): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const interval = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(interval);
  }, [intervalMs]);
  return now;
}

export function resolveVisitorOnline(
  visitor: { lastSeenAt?: number },
  now: number | null
): boolean {
  if (now === null) {
    return false;
  }
  return isVisitorOnline(visitor.lastSeenAt, now);
}

export function formatVisitorLocation(location?: {
  city?: string;
  region?: string;
  country?: string;
}): string | null {
  const parts = [location?.city, location?.region, location?.country]
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join(", ") : null;
}
