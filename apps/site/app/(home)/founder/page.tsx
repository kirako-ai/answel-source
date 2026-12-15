import type { Metadata } from "next";
import { FounderPage } from "@/components/site/founder/founder-page";
import { pricing } from "@/lib/pricing";

export const metadata: Metadata = {
  title: "Founder price",
  description: `Lock answel at $${pricing.founder.month}/month (${pricing.founder.month} € in Europe) for as long as you stay subscribed. Open to every workspace that subscribes by ${pricing.founder.endsAtLabel}, 23:59 UTC. ${pricing.trialDays}-day free trial, no card.`,
  alternates: { canonical: "/founder" },
};

export default function FounderOfferPage() {
  return <FounderPage />;
}
