import { LegalPage, legalMetadata } from "@/components/site/legal-page";

export const metadata = legalMetadata("legal");

export default function Page() {
  return <LegalPage slug="legal" />;
}
