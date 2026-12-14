/*
 * Third-party logos, shown only to state a documented compatibility or to compare (decision of
 * 2026-12-14 and its amendment, docs/decisions/2026-12-14-logos-homepage.md). Files in
 * public/logos are the owners' published files, unmodified apart from lossless svgo cleanup.
 * A brand that publishes a light and a dark variant gets both; the others show as published.
 * `size` is the square box of the image in CSS pixels, set per logo so that marks with different
 * shapes and built-in clear space look equally heavy.
 */
export interface BrandMark {
  /** One file for both themes, or the brand's own variants for dark and light backgrounds. */
  src: string | { onDark: string; onLight: string };
  size: number;
}

export function BrandLogo({ mark, scale = 1 }: { mark: BrandMark; scale?: number }) {
  const size = Math.round(mark.size * scale);
  // Decorative: the brand name is always written next to the logo.
  const img = (src: string, className?: string) => (
    <img src={src} alt="" width={size} height={size} className={className} decoding="async" draggable={false} />
  );
  if (typeof mark.src === "string") return img(mark.src);
  return (
    <>
      {img(mark.src.onDark, "logo-on-dark")}
      {img(mark.src.onLight, "logo-on-light")}
    </>
  );
}
