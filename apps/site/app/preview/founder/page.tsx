import type { Metadata } from "next";
import { FounderPreviewPage } from "@/components/site/founder/preview";

export const metadata: Metadata = {
  title: "Founder price (preview)",
  robots: { index: false, follow: false },
};

export default function FounderPreview() {
  return <FounderPreviewPage />;
}
