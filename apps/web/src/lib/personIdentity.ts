export interface PersonIdentityLike {
  name?: string | null;
  email?: string | null;
}

/**
 * Consistent initials across the entire app:
 * - "Gauthier Huguenin" -> "GH"
 * - "Alice" -> "A"
 * - "gauthier@kirako.ai" -> "G"
 */
export function getPersonInitials(person: PersonIdentityLike | null | undefined): string {
  const name = person?.name?.trim();
  if (name) {
    const words = name.split(/\s+/).filter(Boolean);
    const initials = words.length > 1 ? `${words[0][0]}${words[words.length - 1][0]}` : words[0][0];
    return initials.toUpperCase();
  }
  const email = person?.email?.trim();
  if (email) {
    return email[0].toUpperCase();
  }
  return "?";
}
