import { renderFeatureOgImage } from "@/lib/feature-og";
import { featurePages, getFeaturePage } from "@/lib/feature-pages";
import { pricing } from "@/lib/pricing";

export const dynamic = "force-static";

export function generateStaticParams() {
  return featurePages.map((feature) => ({ file: `${feature.slug}.png` }));
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ file: string }> }
) {
  const { file } = await params;
  const slug = file.replace(/\.png$/, "");
  const feature = getFeaturePage(slug);

  if (!feature) {
    return renderFeatureOgImage({
      eyebrow: "ANSWEL · FEATURE",
      title: "Customer messaging for developers.",
      subtitle: "One flat plan, every feature included, open source under GNU AGPL-3.0.",
      footerLeft: "answel.com/features",
      footerRight: "GNU AGPL-3.0",
    });
  }

  return renderFeatureOgImage({
    eyebrow: feature.eyebrow,
    title: feature.name,
    subtitle: feature.ogSubtitle,
    footerLeft: `answel.com/features/${feature.slug}`,
    footerRight: feature.comingSoon
      ? "COMING SOON"
      : `$${pricing.plan.month}/mo · ${pricing.includedSeats} seats`,
  });
}
