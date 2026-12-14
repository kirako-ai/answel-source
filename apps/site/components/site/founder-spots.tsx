"use client";
import { useEffect, useState } from "react";

/*
 * Founder places left, read in the browser from the public Convex query
 * billing/founder:getFounderOffer (decision of 2026-12-09, #63) through the Convex HTTP API.
 * The backend address comes from NEXT_PUBLIC_ANSWEL_CONVEX_URL at build time. Without it, or if
 * the request fails, nothing is shown: the page never displays a made-up count.
 */
interface FounderOffer {
  available: boolean;
  total: number;
  remaining: number;
}

const convexUrl = process.env.NEXT_PUBLIC_ANSWEL_CONVEX_URL;

export function useFounderOffer(): FounderOffer | null {
  const [offer, setOffer] = useState<FounderOffer | null>(null);
  useEffect(() => {
    if (!convexUrl) return;
    const controller = new AbortController();
    fetch(`${convexUrl.replace(/\/$/, "")}/api/query`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: "billing/founder:getFounderOffer", args: {}, format: "json" }),
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { status?: string; value?: FounderOffer } | null) => {
        if (body?.status === "success" && body.value) setOffer(body.value);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);
  return offer;
}

export function FounderSpots({ className = "" }: { className?: string }) {
  const offer = useFounderOffer();
  if (!offer) return null;
  return (
    <span className={`font-mono text-xs text-a-accent ${className}`} aria-live="polite">
      <span aria-hidden="true">● </span>
      {offer.available ? `${offer.remaining} OF ${offer.total} LEFT` : "ALL PLACES TAKEN"}
    </span>
  );
}
