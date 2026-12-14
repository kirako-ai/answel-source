// Signature of the webhooks (#34), as the public Standard Webhooks specification describes it
// (https://www.standardwebhooks.com), so that customers can verify with its libraries:
//
//   webhook-id: <event id>          stable from one attempt to the next
//   webhook-timestamp: <seconds>    time of the attempt
//   webhook-signature: v1,<base64>  HMAC-SHA256 of "<id>.<timestamp>.<body>", key = the
//                                   base64-decoded secret after "whsec_"
//
// After a rotation, the header carries one signature per valid secret, separated by spaces.

const SECRET_PREFIX = "whsec_";
const SECRET_BYTES = 32;
const SECRET_PATTERN = /^whsec_[A-Za-z0-9+/]{43}=$/;

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

/** A new secret, `whsec_` and 32 random bytes in base64. Call it from an action. */
export function generateWebhookSecret(): string {
  const bytes = new Uint8Array(SECRET_BYTES);
  crypto.getRandomValues(bytes);
  return `${SECRET_PREFIX}${toBase64(bytes)}`;
}

export function isWellFormedWebhookSecret(value: string): boolean {
  return SECRET_PATTERN.test(value);
}

/** The base64 signature of one attempt with one secret. */
export async function signWebhook(
  secret: string,
  eventId: string,
  timestamp: number,
  body: string
): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    fromBase64(secret.startsWith(SECRET_PREFIX) ? secret.slice(SECRET_PREFIX.length) : secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${eventId}.${timestamp}.${body}`)
  );
  return toBase64(new Uint8Array(signature));
}

/** The three Standard Webhooks headers of an attempt, signed with every valid secret. */
export async function webhookHeaders(
  secrets: string[],
  eventId: string,
  timestamp: number,
  body: string
): Promise<Record<string, string>> {
  const signatures: string[] = [];
  for (const secret of secrets) {
    signatures.push(`v1,${await signWebhook(secret, eventId, timestamp, body)}`);
  }
  return {
    "webhook-id": eventId,
    "webhook-timestamp": String(timestamp),
    "webhook-signature": signatures.join(" "),
  };
}
