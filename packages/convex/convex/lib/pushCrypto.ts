import { createError } from "../utils/errors";

// AES-256-GCM encryption at rest for per-workspace push credentials (FCM service account JSON
// and APNs .p8 auth key). Uses Web Crypto (`crypto.subtle`) so it works identically in both
// Convex's default runtime and `"use node"` actions with no extra dependency.

export const PUSH_CREDENTIALS_ENCRYPTION_KEY_ENV = "PUSH_CREDENTIALS_ENCRYPTION_KEY";

const ENVELOPE_VERSION = "v1";
const IV_BYTES = 12;
const KEY_BYTES = 32;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64ToBytes(encoded: string): Uint8Array {
  const normalized = encoded.replace(/-/g, "+").replace(/_/g, "/");
  const padding = normalized.length % 4 === 0 ? "" : "=".repeat(4 - (normalized.length % 4));
  const binary = atob(normalized + padding);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function decodeEncryptionKeyMaterial(raw: string): Uint8Array | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return hexToBytes(trimmed);
  }
  try {
    const decoded = base64ToBytes(trimmed);
    return decoded.length === KEY_BYTES ? decoded : null;
  } catch {
    return null;
  }
}

export function isPushCredentialEncryptionConfigured(): boolean {
  const raw = process.env[PUSH_CREDENTIALS_ENCRYPTION_KEY_ENV];
  if (!raw) {
    return false;
  }
  return decodeEncryptionKeyMaterial(raw) !== null;
}

async function importEncryptionKey(usage: "encrypt" | "decrypt"): Promise<CryptoKey> {
  const raw = process.env[PUSH_CREDENTIALS_ENCRYPTION_KEY_ENV];
  if (!raw) {
    throw createError(
      "CONFLICT",
      "Push credential encryption is not configured on this deployment."
    );
  }
  const keyBytes = decodeEncryptionKeyMaterial(raw);
  if (!keyBytes) {
    throw new Error(
      `${PUSH_CREDENTIALS_ENCRYPTION_KEY_ENV} must be a 32-byte key encoded as base64 or 64-char hex.`
    );
  }
  const keyBuffer = new ArrayBuffer(keyBytes.byteLength);
  new Uint8Array(keyBuffer).set(keyBytes);
  return await crypto.subtle.importKey("raw", keyBuffer, { name: "AES-GCM" }, false, [usage]);
}

function buildAdditionalData(workspaceId: string, kind: "fcm" | "apns"): ArrayBuffer {
  const encoded = textEncoder.encode(`${ENVELOPE_VERSION}:${workspaceId}:${kind}`);
  const buffer = new ArrayBuffer(encoded.byteLength);
  new Uint8Array(buffer).set(encoded);
  return buffer;
}

export async function encryptPushCredentialPayload(
  plaintext: string,
  context: { workspaceId: string; kind: "fcm" | "apns" }
): Promise<string> {
  const key = await importEncryptionKey("encrypt");
  const iv = new Uint8Array(IV_BYTES);
  crypto.getRandomValues(iv);
  const additionalData = buildAdditionalData(context.workspaceId, context.kind);

  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData },
    key,
    textEncoder.encode(plaintext)
  );

  return `${ENVELOPE_VERSION}.${bytesToBase64Url(iv)}.${bytesToBase64Url(new Uint8Array(encrypted))}`;
}

export async function decryptPushCredentialPayload(
  envelope: string,
  context: { workspaceId: string; kind: "fcm" | "apns" }
): Promise<string> {
  const parts = envelope.split(".");
  if (parts.length !== 3 || parts[0] !== ENVELOPE_VERSION) {
    throw new Error("Unsupported push credential ciphertext format.");
  }

  const ivBytes = base64ToBytes(parts[1]);
  if (ivBytes.length !== IV_BYTES) {
    throw new Error("Invalid push credential IV length.");
  }
  const ciphertextBytes = base64ToBytes(parts[2]);

  const ivBuffer = new ArrayBuffer(ivBytes.byteLength);
  new Uint8Array(ivBuffer).set(ivBytes);
  const ciphertextBuffer = new ArrayBuffer(ciphertextBytes.byteLength);
  new Uint8Array(ciphertextBuffer).set(ciphertextBytes);

  const key = await importEncryptionKey("decrypt");
  const additionalData = buildAdditionalData(context.workspaceId, context.kind);

  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: new Uint8Array(ivBuffer), additionalData },
    key,
    ciphertextBuffer
  );

  return textDecoder.decode(decrypted);
}
