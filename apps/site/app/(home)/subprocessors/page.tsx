import type { Metadata } from "next";
import { LegalPage, legalMetadata } from "@/components/site/legal-page";

const baseMetadata = legalMetadata("subprocessors");

export const metadata: Metadata = {
  ...baseMetadata,
  alternates: {
    ...baseMetadata.alternates,
    types: {
      "application/rss+xml": "/subprocessors/feed.xml",
    },
  },
};

export default function Page() {
  return <LegalPage slug="subprocessors" />;
}
