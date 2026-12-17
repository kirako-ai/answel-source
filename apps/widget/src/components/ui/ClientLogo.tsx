import { classNames } from "./classNames";

export interface ClientLogoProps {
  /** Logo from the messenger settings (`logo`). */
  logoUrl?: string | null;
  /** Workspace or company name: its first letter is shown when there is no logo. */
  name?: string | null;
  className?: string;
}

/**
 * The client's logo in a 32 px square (radius 8), or the first letter of its name on the primary
 * fill. Renders nothing without a logo or a name. Classes: answel-logo, answel-logo-image.
 */
export function ClientLogo({ logoUrl, name, className }: ClientLogoProps) {
  if (logoUrl) {
    return (
      <span className={classNames("answel-logo", "answel-logo-image", className)}>
        <img src={logoUrl} alt="" />
      </span>
    );
  }
  const initial = Array.from(name?.trim() ?? "")[0]?.toUpperCase();
  if (!initial) return null;
  return (
    <span className={classNames("answel-logo", className)} aria-hidden="true">
      {initial}
    </span>
  );
}
