// Secret of an invitation link (#380): 32 random bytes in base64url. Only its SHA-256 is stored.
const TOKEN_BYTES = 32;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** A new invitation token. Call it from an action: real randomness. */
export function generateInvitationToken(): string {
  const bytes = new Uint8Array(TOKEN_BYTES);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** True when the text has the shape of an invitation token. Checked before any lookup. */
export function isWellFormedInvitationToken(value: string): boolean {
  return TOKEN_PATTERN.test(value);
}

/** SHA-256 of a token, in lowercase hexadecimal. */
export async function hashInvitationToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
