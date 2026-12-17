import { User } from "../../icons";
import { classNames } from "./classNames";

export type AvatarSize = "sm" | "md" | "lg";

/** Up to two initials, from the first and last words of a name ("Sarah Martin" gives "SM"). */
export function getInitials(name: string | null | undefined): string {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  const first = Array.from(words[0])[0] ?? "";
  const last = words.length > 1 ? (Array.from(words[words.length - 1])[0] ?? "") : "";
  return (first + last).toUpperCase();
}

export interface AvatarProps {
  /** Person's name: gives the initials and the image's alt text. */
  name?: string | null;
  imageUrl?: string | null;
  /** sm: 22 px; md: 26 px (default); lg: 32 px. */
  size?: AvatarSize;
  className?: string;
}

/** Round avatar: photo, or initials in mono. Classes: answel-avatar, answel-avatar-{sm,lg}. */
export function Avatar({ name, imageUrl, size = "md", className }: AvatarProps) {
  const initials = getInitials(name);
  return (
    <span
      className={classNames("answel-avatar", size !== "md" && `answel-avatar-${size}`, className)}
      title={name ?? undefined}
    >
      {imageUrl ? (
        <img src={imageUrl} alt={name ?? ""} />
      ) : initials ? (
        initials
      ) : (
        <User size={14} />
      )}
    </span>
  );
}

export interface AvatarStackProps {
  people: Array<{ name?: string | null; imageUrl?: string | null }>;
  /** How many avatars to show at most. Default 3. */
  max?: number;
  size?: AvatarSize;
  className?: string;
}

/** Overlapping avatars (the team). Class: answel-avatar-stack. */
export function AvatarStack({ people, max = 3, size = "md", className }: AvatarStackProps) {
  if (people.length === 0) return null;
  return (
    <span className={classNames("answel-avatar-stack", className)}>
      {people.slice(0, max).map((person, index) => (
        <Avatar key={index} name={person.name} imageUrl={person.imageUrl} size={size} />
      ))}
    </span>
  );
}
