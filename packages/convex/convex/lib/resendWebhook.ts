// Resend delivers webhooks through Svix. Each webhook has its own signing secret ("whsec_...").
// See: https://resend.com/docs/webhooks/verify-webhooks-requests
// and https://docs.svix.com/receiving/verifying-payloads/how-manual

export type SvixHeaders = {
  id: string | null;
  timestamp: string | null;
  signature: string | null;
};

export function readSvixHeaders(headers: Headers): SvixHeaders {
  return {
    id: headers.get("svix-id") ?? headers.get("webhook-id"),
    timestamp: headers.get("svix-timestamp") ?? headers.get("webhook-timestamp"),
    signature: headers.get("svix-signature") ?? headers.get("webhook-signature"),
  };
}

function decodeBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function encodeBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

export async function computeSvixSignature(
  secret: string,
  id: string,
  timestamp: string,
  body: string
): Promise<string> {
  const keyBytes = decodeBase64(secret.startsWith("whsec_") ? secret.slice(6) : secret);
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signed = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${id}.${timestamp}.${body}`)
  );
  return encodeBase64(new Uint8Array(signed));
}

export async function verifySvixSignature(
  body: string,
  headers: SvixHeaders,
  secret: string,
  maxAgeSeconds: number,
  nowMs: number = Date.now()
): Promise<boolean> {
  if (!secret || !headers.id || !headers.timestamp || !headers.signature) {
    return false;
  }

  const timestampSeconds = Number.parseInt(headers.timestamp, 10);
  if (!Number.isFinite(timestampSeconds)) {
    return false;
  }
  if (Math.abs(Math.floor(nowMs / 1000) - timestampSeconds) > maxAgeSeconds) {
    return false;
  }

  try {
    const expected = await computeSvixSignature(secret, headers.id, headers.timestamp, body);
    // The header holds one or more space-separated "v1,<base64>" entries (several during a
    // secret rotation).
    return headers.signature
      .split(" ")
      .map((entry) => entry.split(","))
      .some(
        ([version, value]) => version === "v1" && !!value && constantTimeEqual(value, expected)
      );
  } catch (error) {
    console.error("Webhook signature verification failed:", error);
    return false;
  }
}
