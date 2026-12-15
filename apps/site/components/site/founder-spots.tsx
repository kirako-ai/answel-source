"use client";
import { useEffect, useState } from "react";
import { FOUNDER_OFFER_DEADLINE_MS as FOUNDER_ENDS_AT_UTC } from "@/lib/pricing";

/*
 * Founder offer status, read in the browser from the public Convex query
 * billing/founder:getFounderOffer (decision of 2026-12-14: open until Dec 31, 2026 UTC).
 * Falls back cleanly to checking the deadline date locally if the query is unavailable.
 */
interface FounderOffer {
  available: boolean;
  endsAt: number;
}

const convexUrl = process.env.NEXT_PUBLIC_ANSWEL_CONVEX_URL;

export function useFounderOffer(): FounderOffer | null {
  const [offer, setOffer] = useState<FounderOffer | null>(null);
  useEffect(() => {
    if (!convexUrl) {
      setOffer({ available: Date.now() < FOUNDER_ENDS_AT_UTC, endsAt: FOUNDER_ENDS_AT_UTC });
      return;
    }
    const controller = new AbortController();
    fetch(`${convexUrl.replace(/\/$/, "")}/api/query`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: "billing/founder:getFounderOffer", args: {}, format: "json" }),
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { status?: string; value?: FounderOffer } | null) => {
        if (body?.status === "success" && body.value) {
          setOffer(body.value);
        } else {
          setOffer({ available: Date.now() < FOUNDER_ENDS_AT_UTC, endsAt: FOUNDER_ENDS_AT_UTC });
        }
      })
      .catch(() => {
        setOffer({ available: Date.now() < FOUNDER_ENDS_AT_UTC, endsAt: FOUNDER_ENDS_AT_UTC });
      });
    return () => controller.abort();
  }, []);
  return offer;
}

export function FounderSpots({ className = "" }: { className?: string }) {
  const offer = useFounderOffer();
  const available = offer ? offer.available : true;
  return (
    <span className={`font-mono text-xs text-a-accent ${className}`} aria-live="polite">
      <span aria-hidden="true">● </span>
      {available ? "UNTIL DEC 31, 2026" : "OFFER ENDED"}
    </span>
  );
}
