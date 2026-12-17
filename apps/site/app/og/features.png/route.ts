import { renderFeatureOgImage } from "@/lib/feature-og";
import { pricing } from "@/lib/pricing";

export const dynamic = "force-static";

export function GET() {
  return renderFeatureOgImage({
    eyebrow: "PRODUCT · FEATURES",
    title: "Every feature. One flat plan.",
    subtitle:
      "Chat widget, shared inbox, AI agent, help center, tickets, tours, surveys, campaigns, mobile SDKs, REST API and MCP.",
    footerLeft: `answel.com/features · $${pricing.plan.month}/mo · ${pricing.includedSeats} seats included`,
    footerRight: "GNU AGPL-3.0",
  });
}
