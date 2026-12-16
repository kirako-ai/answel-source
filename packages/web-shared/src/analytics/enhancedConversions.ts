/**
 * Google Ads Enhanced Conversions for Web: email normalization and SHA-256 hashing.
 * Follows Google's official specification:
 * - Strip leading, trailing and internal whitespace
 * - Convert to lowercase
 * - For gmail.com and googlemail.com addresses, remove periods (.) and "+tag" suffixes
 *   before the "@" symbol
 * - Hash with SHA-256 and encode as lowercase hex
 * Plain personal data is never passed to any tag.
 */
export function normalizeEmailForEnhancedConversions(email: string): string | null {
  const cleaned = email.replace(/\s+/g, "").toLowerCase();
  const atIndex = cleaned.indexOf("@");
  if (atIndex <= 0 || atIndex !== cleaned.lastIndexOf("@") || atIndex === cleaned.length - 1) {
    return null;
  }
  let local = cleaned.slice(0, atIndex);
  const domain = cleaned.slice(atIndex + 1);
  if (!domain.includes(".")) {
    return null;
  }
  if (domain === "gmail.com" || domain === "googlemail.com") {
    const plusIndex = local.indexOf("+");
    if (plusIndex !== -1) {
      local = local.slice(0, plusIndex);
    }
    local = local.replace(/\./g, "");
  }
  if (!local) {
    return null;
  }
  return `${local}@${domain}`;
}

export async function sha256Hex(value: string): Promise<string | null> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    return null;
  }
  const encoded = new TextEncoder().encode(value);
  const digest = await subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function hashEmailForEnhancedConversions(email: string): Promise<string | null> {
  const normalized = normalizeEmailForEnhancedConversions(email);
  if (!normalized) {
    return null;
  }
  return await sha256Hex(normalized);
}
