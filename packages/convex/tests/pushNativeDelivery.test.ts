import { generateKeyPairSync, randomBytes } from "node:crypto";
import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { importSPKI, jwtVerify } from "jose";

type MockHttp2RequestRecord = {
  authority: string;
  headers: Record<string, string>;
  body: string;
};

type MockHttp2Response = {
  status: number;
  apnsId?: string;
  body?: Record<string, unknown>;
};

const http2State = vi.hoisted(() => ({
  requests: [] as MockHttp2RequestRecord[],
  closedAuthorities: [] as string[],
  responder: null as
    | ((req: MockHttp2RequestRecord) => MockHttp2Response)
    | null,
}));

vi.mock("node:http2", () => {
  const connect = vi.fn((authority: string) => {
    const session = new EventEmitter() as EventEmitter & {
      closed: boolean;
      close: () => void;
      request: (headers: Record<string, string>) => EventEmitter & {
        setEncoding: () => void;
        setTimeout: () => void;
        close: () => void;
        end: (chunk?: string) => void;
      };
    };
    session.closed = false;
    session.close = () => {
      session.closed = true;
      http2State.closedAuthorities.push(authority);
    };
    session.request = (headers: Record<string, string>) => {
      const stream = new EventEmitter() as EventEmitter & {
        setEncoding: () => void;
        setTimeout: () => void;
        close: () => void;
        end: (chunk?: string) => void;
      };
      stream.setEncoding = () => {};
      stream.setTimeout = () => {};
      stream.close = () => {};
      stream.end = (chunk?: string) => {
        const record: MockHttp2RequestRecord = {
          authority,
          headers,
          body: chunk ?? "",
        };
        http2State.requests.push(record);
        const reply: MockHttp2Response = http2State.responder
          ? http2State.responder(record)
          : { status: 200, apnsId: "apns-default-id" };
        queueMicrotask(() => {
          stream.emit("response", {
            ":status": reply.status,
            ...(reply.apnsId ? { "apns-id": reply.apnsId } : {}),
          });
          if (reply.body) {
            stream.emit("data", JSON.stringify(reply.body));
          }
          stream.emit("end");
        });
      };
      return stream;
    };
    return session;
  });

  return {
    default: {
      connect,
      constants: { NGHTTP2_CANCEL: 8 },
    },
    connect,
    constants: { NGHTTP2_CANCEL: 8 },
  };
});

import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import {
  PUSH_CREDENTIALS_ENCRYPTION_KEY_ENV,
  decryptPushCredentialPayload,
} from "../convex/lib/pushCrypto";

const modules = import.meta.glob("../convex/**/*.ts");

// Generate ephemeral test keypairs at runtime (no real or static private keys in the repo).
const rsaKeyPair = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});
const ecKeyPair = generateKeyPairSync("ec", {
  namedCurve: "prime256v1",
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});

const TEST_FCM_PROJECT_ID = "answel-demo-project";
const TEST_FCM_CLIENT_EMAIL = "firebase-adminsdk@answel-demo-project.iam.gserviceaccount.com";
const TEST_FCM_JSON = JSON.stringify({
  type: "service_account",
  project_id: TEST_FCM_PROJECT_ID,
  private_key_id: "test-key-id",
  private_key: rsaKeyPair.privateKey,
  client_email: TEST_FCM_CLIENT_EMAIL,
  token_uri: "https://oauth2.googleapis.com/token",
});

const TEST_APNS_KEY_ID = "AB12CD34EF";
const TEST_APNS_TEAM_ID = "9Z8Y7X6W5V";
const TEST_APNS_BUNDLE_ID = "com.example.answelapp";
const TEST_APNS_HEX_TOKEN = "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90";
const TEST_APNS_HEX_TOKEN_2 = "0102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f20";
const TEST_FCM_TOKEN = "fcm_native_device_token_example_12345";
const TEST_EXPO_TOKEN = "ExponentPushToken[rn-device-token]";

let t: ReturnType<typeof convexTest>;
const savedEnv: Record<string, string | undefined> = {};

function setEnv(name: string, value: string | undefined) {
  if (!(name in savedEnv)) {
    savedEnv[name] = process.env[name];
  }
  if (value === undefined) {
    delete process.env[name];
  } else {
    process.env[name] = value;
  }
}

function asUser(userId: Id<"users">) {
  return t.withIdentity({ subject: `${userId}|session`, tokenIdentifier: `test|${userId}` });
}

async function seedWorkspace() {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", {
      name: "Native Push Workspace",
      createdAt: now,
    });

    const ownerId = await ctx.db.insert("users", {
      email: "owner@example.com",
      name: "Owner",
      workspaceId,
      role: "admin",
      createdAt: now,
    });
    await ctx.db.insert("workspaceMembers", {
      userId: ownerId,
      workspaceId,
      role: "owner",
      createdAt: now,
    });

    const adminId = await ctx.db.insert("users", {
      email: "admin@example.com",
      name: "Admin",
      workspaceId,
      role: "admin",
      createdAt: now,
    });
    await ctx.db.insert("workspaceMembers", {
      userId: adminId,
      workspaceId,
      role: "admin",
      createdAt: now,
    });

    const agentId = await ctx.db.insert("users", {
      email: "agent@example.com",
      name: "Agent",
      workspaceId,
      role: "agent",
      createdAt: now,
    });
    await ctx.db.insert("workspaceMembers", {
      userId: agentId,
      workspaceId,
      role: "agent",
      createdAt: now,
    });

    const viewerId = await ctx.db.insert("users", {
      email: "viewer@example.com",
      name: "Viewer",
      workspaceId,
      role: "agent",
      createdAt: now,
    });
    await ctx.db.insert("workspaceMembers", {
      userId: viewerId,
      workspaceId,
      role: "viewer",
      createdAt: now,
    });

    const otherWorkspaceId = await ctx.db.insert("workspaces", {
      name: "Other Workspace",
      createdAt: now,
    });
    const outsiderId = await ctx.db.insert("users", {
      email: "outsider@example.com",
      name: "Outsider",
      workspaceId: otherWorkspaceId,
      role: "admin",
      createdAt: now,
    });
    await ctx.db.insert("workspaceMembers", {
      userId: outsiderId,
      workspaceId: otherWorkspaceId,
      role: "owner",
      createdAt: now,
    });

    const visitorId = await ctx.db.insert("visitors", {
      workspaceId,
      sessionId: "visitor-native-push-session",
      name: "Alice",
      createdAt: now,
    });
    const sessionToken = "wst_native_push_session";
    await ctx.db.insert("widgetSessions", {
      token: sessionToken,
      visitorId,
      workspaceId,
      identityVerified: false,
      expiresAt: now + 3_600_000,
      createdAt: now,
    });

    const conversationId = await ctx.db.insert("conversations", {
      workspaceId,
      visitorId,
      status: "open",
      createdAt: now,
      updatedAt: now,
    });

    return {
      workspaceId,
      ownerId,
      adminId,
      agentId,
      viewerId,
      outsiderId,
      visitorId,
      sessionToken,
      conversationId,
    };
  });
}

describe("native push delivery (FCM HTTP v1 & APNs HTTP/2, #311)", () => {
  beforeEach(() => {
    t = convexTest(schema, modules);
    http2State.requests = [];
    http2State.closedAuthorities = [];
    http2State.responder = null;
    setEnv(PUSH_CREDENTIALS_ENCRYPTION_KEY_ENV, randomBytes(32).toString("base64"));
    setEnv("STRIPE_SECRET_KEY", undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    for (const [name, value] of Object.entries(savedEnv)) {
      if (value === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = value;
      }
      delete savedEnv[name];
    }
  });

  it("encrypts credentials at rest, never returns secrets to clients, and enforces settings.integrations permissions", async () => {
    const seeded = await seedWorkspace();
    const owner = asUser(seeded.ownerId);
    const admin = asUser(seeded.adminId);
    const agent = asUser(seeded.agentId);
    const viewer = asUser(seeded.viewerId);
    const outsider = asUser(seeded.outsiderId);

    // Unauthenticated callers are rejected
    await expect(
      t.query(api.pushCredentials.getStatus, { workspaceId: seeded.workspaceId })
    ).rejects.toThrow("Not authenticated");

    // Non-members are rejected
    await expect(
      outsider.query(api.pushCredentials.getStatus, { workspaceId: seeded.workspaceId })
    ).rejects.toThrow("Not a member of this workspace");

    // Agent and viewer lack settings.integrations: query returns null, writes throw PERMISSION_DENIED
    expect(
      await agent.query(api.pushCredentials.getStatus, { workspaceId: seeded.workspaceId })
    ).toBeNull();
    expect(
      await viewer.query(api.pushCredentials.getStatus, { workspaceId: seeded.workspaceId })
    ).toBeNull();

    await expect(
      agent.action(api.pushCredentialsActions.saveFcm, {
        workspaceId: seeded.workspaceId,
        serviceAccountJson: TEST_FCM_JSON,
      })
    ).rejects.toThrow("Permission denied");

    await expect(
      viewer.action(api.pushCredentialsActions.saveApns, {
        workspaceId: seeded.workspaceId,
        keyId: TEST_APNS_KEY_ID,
        teamId: TEST_APNS_TEAM_ID,
        bundleId: TEST_APNS_BUNDLE_ID,
        privateKey: ecKeyPair.privateKey,
      })
    ).rejects.toThrow("Permission denied");

    await expect(
      agent.mutation(api.pushCredentials.updateApnsDefaultEnvironment, {
        workspaceId: seeded.workspaceId,
        environment: "sandbox",
      })
    ).rejects.toThrow("Permission denied");

    await expect(
      agent.mutation(api.pushCredentials.removeFcm, { workspaceId: seeded.workspaceId })
    ).rejects.toThrow("Permission denied");

    // Admin saves FCM and APNs credentials
    const fcmSaved = await admin.action(api.pushCredentialsActions.saveFcm, {
      workspaceId: seeded.workspaceId,
      serviceAccountJson: TEST_FCM_JSON,
    });
    expect(fcmSaved.configured).toBe(true);
    expect(typeof fcmSaved.configuredAt).toBe("number");

    const apnsSaved = await owner.action(api.pushCredentialsActions.saveApns, {
      workspaceId: seeded.workspaceId,
      keyId: TEST_APNS_KEY_ID.toLowerCase(),
      teamId: TEST_APNS_TEAM_ID,
      bundleId: TEST_APNS_BUNDLE_ID,
      privateKey: ecKeyPair.privateKey,
      defaultEnvironment: "sandbox",
    });
    expect(apnsSaved.configured).toBe(true);
    expect(apnsSaved.defaultEnvironment).toBe("sandbox");

    // Public status query returns ONLY configured flag, timestamp, and non-secret APNs fallback env
    const status = await admin.query(api.pushCredentials.getStatus, {
      workspaceId: seeded.workspaceId,
    });
    expect(status).toEqual({
      encryptionConfigured: true,
      fcm: { configured: true, configuredAt: fcmSaved.configuredAt },
      apns: {
        configured: true,
        configuredAt: apnsSaved.configuredAt,
        defaultEnvironment: "sandbox",
      },
    });
    const serializedStatus = JSON.stringify(status);
    expect(serializedStatus).not.toContain("PRIVATE KEY");
    expect(serializedStatus).not.toContain(TEST_FCM_PROJECT_ID);
    expect(serializedStatus).not.toContain(TEST_FCM_CLIENT_EMAIL);
    expect(serializedStatus).not.toContain(TEST_APNS_KEY_ID);
    expect(serializedStatus).not.toContain(TEST_APNS_TEAM_ID);
    expect(serializedStatus).not.toContain(TEST_APNS_BUNDLE_ID);
    expect(serializedStatus).not.toContain("v1.");

    // Stored DB document holds ciphertext only, bound to workspaceId via AES-GCM AAD
    const storedRow = await t.run(async (ctx) =>
      ctx.db
        .query("workspacePushCredentials")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", seeded.workspaceId))
        .first()
    );
    expect(storedRow).not.toBeNull();
    expect(storedRow!.fcmEncryptedCredentials).toMatch(/^v1\.[^.]+\.[^.]+$/);
    expect(storedRow!.apnsEncryptedCredentials).toMatch(/^v1\.[^.]+\.[^.]+$/);
    const rawRowJson = JSON.stringify(storedRow);
    expect(rawRowJson).not.toContain("PRIVATE KEY");
    expect(rawRowJson).not.toContain(TEST_FCM_CLIENT_EMAIL);
    expect(rawRowJson).not.toContain(TEST_APNS_BUNDLE_ID);

    // Cross-workspace ciphertext swap fails AAD verification
    await expect(
      decryptPushCredentialPayload(storedRow!.fcmEncryptedCredentials!, {
        workspaceId: "other-workspace-id",
        kind: "fcm",
      })
    ).rejects.toThrow();

    // Removing credentials clears them cleanly
    await admin.mutation(api.pushCredentials.removeFcm, { workspaceId: seeded.workspaceId });
    await admin.mutation(api.pushCredentials.removeApns, { workspaceId: seeded.workspaceId });
    const afterRemove = await admin.query(api.pushCredentials.getStatus, {
      workspaceId: seeded.workspaceId,
    });
    expect(afterRemove?.fcm).toEqual({ configured: false, configuredAt: null });
    expect(afterRemove?.apns.configured).toBe(false);
    expect(afterRemove?.apns.configuredAt).toBeNull();
  });

  it("rejects invalid Firebase JSON, SSRF token_uri, invalid APNs .p8 keys, and missing encryption key", async () => {
    const seeded = await seedWorkspace();
    const admin = asUser(seeded.adminId);

    // SSRF token_uri blocked
    const evilFcmJson = JSON.stringify({
      type: "service_account",
      project_id: TEST_FCM_PROJECT_ID,
      client_email: TEST_FCM_CLIENT_EMAIL,
      private_key: rsaKeyPair.privateKey,
      token_uri: "https://internal.evil.example/oauth/token",
    });
    await expect(
      admin.action(api.pushCredentialsActions.saveFcm, {
        workspaceId: seeded.workspaceId,
        serviceAccountJson: evilFcmJson,
      })
    ).rejects.toThrow("Google's OAuth 2.0 token endpoint");

    // Wrong key type (RSA instead of EC P-256) rejected for APNs
    await expect(
      admin.action(api.pushCredentialsActions.saveApns, {
        workspaceId: seeded.workspaceId,
        keyId: TEST_APNS_KEY_ID,
        teamId: TEST_APNS_TEAM_ID,
        bundleId: TEST_APNS_BUNDLE_ID,
        privateKey: rsaKeyPair.privateKey,
      })
    ).rejects.toThrow("P-256");

    // Missing encryption key fails clearly
    setEnv(PUSH_CREDENTIALS_ENCRYPTION_KEY_ENV, undefined);
    const statusWithoutKey = await admin.query(api.pushCredentials.getStatus, {
      workspaceId: seeded.workspaceId,
    });
    expect(statusWithoutKey?.encryptionConfigured).toBe(false);
    await expect(
      admin.action(api.pushCredentialsActions.saveFcm, {
        workspaceId: seeded.workspaceId,
        serviceAccountJson: TEST_FCM_JSON,
      })
    ).rejects.toThrow("Push credential encryption is not configured");
  });

  it("blocks saving push credentials in a read-only workspace while still allowing removal", async () => {
    const seeded = await seedWorkspace();
    const admin = asUser(seeded.adminId);

    // Save before workspace becomes read-only
    await admin.action(api.pushCredentialsActions.saveFcm, {
      workspaceId: seeded.workspaceId,
      serviceAccountJson: TEST_FCM_JSON,
    });

    // Enable billing and mark subscription expired/read-only
    setEnv("STRIPE_SECRET_KEY", "sk_test_fake");
    await t.run(async (ctx) => {
      const now = Date.now();
      await ctx.db.insert("workspaceSubscriptions", {
        workspaceId: seeded.workspaceId,
        status: "trial_expired",
        trialStartedAt: now - 20 * 86_400_000,
        trialEndsAt: now - 6 * 86_400_000,
        readOnlySince: now - 6 * 86_400_000,
        createdAt: now - 20 * 86_400_000,
        updatedAt: now,
      });
    });

    await expect(
      admin.action(api.pushCredentialsActions.saveApns, {
        workspaceId: seeded.workspaceId,
        keyId: TEST_APNS_KEY_ID,
        teamId: TEST_APNS_TEAM_ID,
        bundleId: TEST_APNS_BUNDLE_ID,
        privateKey: ecKeyPair.privateKey,
      })
    ).rejects.toThrow();

    // Removing existing secret remains permitted
    await admin.mutation(api.pushCredentials.removeFcm, { workspaceId: seeded.workspaceId });
    const status = await admin.query(api.pushCredentials.getStatus, {
      workspaceId: seeded.workspaceId,
    });
    expect(status?.fcm.configured).toBe(false);
  });

  it("routes mixed Expo, FCM, and APNs tokens to their respective providers with verified JWTs and payloads", async () => {
    const seeded = await seedWorkspace();
    const admin = asUser(seeded.adminId);

    await admin.action(api.pushCredentialsActions.saveFcm, {
      workspaceId: seeded.workspaceId,
      serviceAccountJson: TEST_FCM_JSON,
    });
    await admin.action(api.pushCredentialsActions.saveApns, {
      workspaceId: seeded.workspaceId,
      keyId: TEST_APNS_KEY_ID,
      teamId: TEST_APNS_TEAM_ID,
      bundleId: TEST_APNS_BUNDLE_ID,
      privateKey: ecKeyPair.privateKey,
      defaultEnvironment: "production",
    });

    // Register one token per provider for the visitor
    await t.mutation(api.visitorPushTokens.register, {
      visitorId: seeded.visitorId,
      workspaceId: seeded.workspaceId,
      sessionToken: seeded.sessionToken,
      token: TEST_EXPO_TOKEN,
      platform: "ios",
      provider: "expo",
    });
    await t.mutation(api.visitorPushTokens.register, {
      visitorId: seeded.visitorId,
      workspaceId: seeded.workspaceId,
      sessionToken: seeded.sessionToken,
      token: TEST_FCM_TOKEN,
      platform: "android",
      provider: "fcm",
    });
    await t.mutation(api.visitorPushTokens.register, {
      visitorId: seeded.visitorId,
      workspaceId: seeded.workspaceId,
      sessionToken: seeded.sessionToken,
      token: TEST_APNS_HEX_TOKEN,
      platform: "ios",
      provider: "apns",
      apnsEnvironment: "sandbox",
    });

    const fetchCalls: Array<{ url: string; init?: RequestInit }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL, init?: RequestInit) => {
        const url = String(input);
        fetchCalls.push({ url, init });
        if (url === "https://exp.host/--/api/v2/push/send") {
          return {
            ok: true,
            status: 200,
            json: async () => ({ data: [{ status: "ok", id: "expo-ticket-1" }] }),
            text: async () => JSON.stringify({ data: [{ status: "ok", id: "expo-ticket-1" }] }),
          };
        }
        if (url === "https://oauth2.googleapis.com/token") {
          return {
            ok: true,
            status: 200,
            json: async () => ({ access_token: "ya29.mock-fcm-access-token", expires_in: 3600 }),
            text: async () => JSON.stringify({ access_token: "ya29.mock-fcm-access-token" }),
          };
        }
        if (url === `https://fcm.googleapis.com/v1/projects/${TEST_FCM_PROJECT_ID}/messages:send`) {
          return {
            ok: true,
            status: 200,
            text: async () =>
              JSON.stringify({ name: `projects/${TEST_FCM_PROJECT_ID}/messages/fcm-msg-1` }),
          };
        }
        throw new Error(`Unexpected fetch URL: ${url}`);
      }) as unknown as typeof fetch
    );

    const result = await t.action(internal.push.sendPush, {
      workspaceId: seeded.workspaceId,
      tokens: [TEST_EXPO_TOKEN, TEST_FCM_TOKEN, TEST_APNS_HEX_TOKEN],
      title: "Support",
      body: "Hello from the team",
      data: {
        type: "new_message",
        conversationId: seeded.conversationId,
        unreadCount: 3,
      },
      badge: 3,
    });

    expect(result.success).toBe(true);
    expect(result.sent).toBe(3);
    expect(result.failed).toBe(0);
    expect(result.skipped).toBe(0);

    // 1. Expo received ONLY the Expo token
    const expoCall = fetchCalls.find((call) => call.url === "https://exp.host/--/api/v2/push/send");
    expect(expoCall).toBeDefined();
    const expoMessages = JSON.parse(String(expoCall!.init?.body)) as Array<{ to: string }>;
    expect(expoMessages.map((m) => m.to)).toEqual([TEST_EXPO_TOKEN]);

    // 2. Google OAuth2 received a valid RS256-signed JWT assertion for FCM scope
    const oauthCall = fetchCalls.find((call) => call.url === "https://oauth2.googleapis.com/token");
    expect(oauthCall).toBeDefined();
    const oauthParams = new URLSearchParams(String(oauthCall!.init?.body));
    expect(oauthParams.get("grant_type")).toBe("urn:ietf:params:oauth:grant-type:jwt-bearer");
    const assertion = oauthParams.get("assertion")!;
    const rsaPubKey = await importSPKI(rsaKeyPair.publicKey, "RS256");
    const verifiedFcmJwt = await jwtVerify(assertion, rsaPubKey, {
      issuer: TEST_FCM_CLIENT_EMAIL,
      audience: "https://oauth2.googleapis.com/token",
    });
    expect(verifiedFcmJwt.payload.scope).toBe("https://www.googleapis.com/auth/firebase.messaging");

    // 3. FCM HTTP v1 received the native Android token with stringified data values
    const fcmCall = fetchCalls.find(
      (call) =>
        call.url === `https://fcm.googleapis.com/v1/projects/${TEST_FCM_PROJECT_ID}/messages:send`
    );
    expect(fcmCall).toBeDefined();
    expect((fcmCall!.init?.headers as Record<string, string>).Authorization).toBe(
      "Bearer ya29.mock-fcm-access-token"
    );
    const fcmBody = JSON.parse(String(fcmCall!.init?.body)) as {
      message: {
        token: string;
        notification: { title: string; body: string };
        data: Record<string, string>;
        android: { priority: string; notification: { sound: string } };
      };
    };
    expect(fcmBody.message.token).toBe(TEST_FCM_TOKEN);
    expect(fcmBody.message.notification).toEqual({
      title: "Support",
      body: "Hello from the team",
    });
    expect(fcmBody.message.data).toEqual({
      type: "new_message",
      conversationId: seeded.conversationId,
      unreadCount: "3",
    });
    expect(fcmBody.message.android).toEqual({
      priority: "HIGH",
      notification: { sound: "default" },
    });

    // 4. APNs HTTP/2 received the iOS token on sandbox host (from token.apnsEnvironment) with valid ES256 JWT
    expect(http2State.requests).toHaveLength(1);
    const apnsReq = http2State.requests[0];
    expect(apnsReq.authority).toBe("https://api.sandbox.push.apple.com");
    expect(apnsReq.headers[":method"]).toBe("POST");
    expect(apnsReq.headers[":path"]).toBe(`/3/device/${TEST_APNS_HEX_TOKEN}`);
    expect(apnsReq.headers["apns-topic"]).toBe(TEST_APNS_BUNDLE_ID);
    expect(apnsReq.headers["apns-push-type"]).toBe("alert");
    expect(apnsReq.headers["apns-priority"]).toBe("10");

    const authHeader = apnsReq.headers.authorization;
    expect(authHeader.startsWith("bearer ")).toBe(true);
    const apnsJwt = authHeader.slice("bearer ".length);
    const ecPubKey = await importSPKI(ecKeyPair.publicKey, "ES256");
    const verifiedApnsJwt = await jwtVerify(apnsJwt, ecPubKey, { issuer: TEST_APNS_TEAM_ID });
    expect(verifiedApnsJwt.protectedHeader.alg).toBe("ES256");
    expect(verifiedApnsJwt.protectedHeader.kid).toBe(TEST_APNS_KEY_ID);
    expect(typeof verifiedApnsJwt.payload.iat).toBe("number");

    const apnsPayload = JSON.parse(apnsReq.body) as Record<string, unknown>;
    expect(apnsPayload.conversationId).toBe(seeded.conversationId);
    expect(apnsPayload.type).toBe("new_message");
    expect(apnsPayload.aps).toEqual({
      alert: { title: "Support", body: "Hello from the team" },
      sound: "default",
      badge: 3,
    });
    expect(http2State.closedAuthorities).toContain("https://api.sandbox.push.apple.com");
  });

  it("falls back to the workspace APNs default environment when a token has no apnsEnvironment", async () => {
    const seeded = await seedWorkspace();
    const admin = asUser(seeded.adminId);

    await admin.action(api.pushCredentialsActions.saveApns, {
      workspaceId: seeded.workspaceId,
      keyId: TEST_APNS_KEY_ID,
      teamId: TEST_APNS_TEAM_ID,
      bundleId: TEST_APNS_BUNDLE_ID,
      privateKey: ecKeyPair.privateKey,
      defaultEnvironment: "sandbox",
    });

    // Token 1: no apnsEnvironment -> falls back to workspace setting ("sandbox")
    await t.mutation(api.visitorPushTokens.register, {
      visitorId: seeded.visitorId,
      workspaceId: seeded.workspaceId,
      sessionToken: seeded.sessionToken,
      token: TEST_APNS_HEX_TOKEN,
      platform: "ios",
      provider: "apns",
    });
    // Token 2: explicit "production" overrides workspace fallback
    await t.mutation(api.visitorPushTokens.register, {
      visitorId: seeded.visitorId,
      workspaceId: seeded.workspaceId,
      sessionToken: seeded.sessionToken,
      token: TEST_APNS_HEX_TOKEN_2,
      platform: "ios",
      provider: "apns",
      apnsEnvironment: "production",
    });

    await t.action(internal.push.sendPush, {
      workspaceId: seeded.workspaceId,
      tokens: [TEST_APNS_HEX_TOKEN, TEST_APNS_HEX_TOKEN_2],
      title: "Support",
      body: "Environment routing test",
    });

    const byPath = new Map(http2State.requests.map((r) => [r.headers[":path"], r.authority]));
    expect(byPath.get(`/3/device/${TEST_APNS_HEX_TOKEN}`)).toBe("https://api.sandbox.push.apple.com");
    expect(byPath.get(`/3/device/${TEST_APNS_HEX_TOKEN_2}`)).toBe("https://api.push.apple.com");

    // Flip workspace fallback to production and re-send token 1
    http2State.requests = [];
    await admin.mutation(api.pushCredentials.updateApnsDefaultEnvironment, {
      workspaceId: seeded.workspaceId,
      environment: "production",
    });
    await t.action(internal.push.sendPush, {
      workspaceId: seeded.workspaceId,
      tokens: [TEST_APNS_HEX_TOKEN],
      title: "Support",
      body: "Now production",
    });
    expect(http2State.requests[0].authority).toBe("https://api.push.apple.com");
  });

  it("deletes tokens on permanent FCM and APNs errors and preserves tokens on transient errors or missing credentials", async () => {
    const seeded = await seedWorkspace();
    const admin = asUser(seeded.adminId);

    // 1. Without workspace credentials configured, native tokens are NOT deleted
    await t.mutation(api.visitorPushTokens.register, {
      visitorId: seeded.visitorId,
      workspaceId: seeded.workspaceId,
      sessionToken: seeded.sessionToken,
      token: TEST_FCM_TOKEN,
      platform: "android",
      provider: "fcm",
    });
    await t.mutation(api.visitorPushTokens.register, {
      visitorId: seeded.visitorId,
      workspaceId: seeded.workspaceId,
      sessionToken: seeded.sessionToken,
      token: TEST_APNS_HEX_TOKEN,
      platform: "ios",
      provider: "apns",
    });

    const missingCredsResult = await t.action(internal.push.sendPush, {
      workspaceId: seeded.workspaceId,
      tokens: [TEST_FCM_TOKEN, TEST_APNS_HEX_TOKEN],
      title: "Support",
      body: "No creds yet",
    });
    expect(missingCredsResult.sent).toBe(0);
    expect(missingCredsResult.failed).toBe(2);

    const remainingBeforeCreds = await t.run(async (ctx) =>
      ctx.db
        .query("visitorPushTokens")
        .withIndex("by_visitor", (q) => q.eq("visitorId", seeded.visitorId))
        .collect()
    );
    expect(remainingBeforeCreds).toHaveLength(2);

    // 2. Configure credentials and test permanent vs transient failures
    await admin.action(api.pushCredentialsActions.saveFcm, {
      workspaceId: seeded.workspaceId,
      serviceAccountJson: TEST_FCM_JSON,
    });
    await admin.action(api.pushCredentialsActions.saveApns, {
      workspaceId: seeded.workspaceId,
      keyId: TEST_APNS_KEY_ID,
      teamId: TEST_APNS_TEAM_ID,
      bundleId: TEST_APNS_BUNDLE_ID,
      privateKey: ecKeyPair.privateKey,
    });

    const fcmTransientToken = "fcm_transient_keep_token";
    await t.mutation(api.visitorPushTokens.register, {
      visitorId: seeded.visitorId,
      workspaceId: seeded.workspaceId,
      sessionToken: seeded.sessionToken,
      token: fcmTransientToken,
      platform: "android",
      provider: "fcm",
    });
    await t.mutation(api.visitorPushTokens.register, {
      visitorId: seeded.visitorId,
      workspaceId: seeded.workspaceId,
      sessionToken: seeded.sessionToken,
      token: TEST_APNS_HEX_TOKEN_2,
      platform: "ios",
      provider: "apns",
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === "https://oauth2.googleapis.com/token") {
          return {
            ok: true,
            status: 200,
            json: async () => ({ access_token: "ya29.mock-token" }),
            text: async () => JSON.stringify({ access_token: "ya29.mock-token" }),
          };
        }
        const body = JSON.parse(String(init?.body)) as { message: { token: string } };
        if (body.message.token === TEST_FCM_TOKEN) {
          return {
            ok: false,
            status: 404,
            text: async () =>
              JSON.stringify({
                error: {
                  code: 404,
                  message: "Requested entity was not found.",
                  status: "NOT_FOUND",
                  details: [
                    {
                      "@type": "type.googleapis.com/google.firebase.fcm.v1.FcmError",
                      errorCode: "UNREGISTERED",
                    },
                  ],
                },
              }),
          };
        }
        return {
          ok: false,
          status: 503,
          text: async () =>
            JSON.stringify({
              error: {
                code: 503,
                message: "Service unavailable",
                status: "UNAVAILABLE",
                details: [
                  {
                    "@type": "type.googleapis.com/google.firebase.fcm.v1.FcmError",
                    errorCode: "UNAVAILABLE",
                  },
                ],
              },
            }),
        };
      }) as unknown as typeof fetch
    );

    http2State.responder = (req) => {
      if (req.headers[":path"] === `/3/device/${TEST_APNS_HEX_TOKEN}`) {
        return { status: 410, body: { reason: "Unregistered" } };
      }
      return { status: 429, body: { reason: "TooManyRequests" } };
    };

    const failResult = await t.action(internal.push.sendPush, {
      workspaceId: seeded.workspaceId,
      tokens: [TEST_FCM_TOKEN, fcmTransientToken, TEST_APNS_HEX_TOKEN, TEST_APNS_HEX_TOKEN_2],
      title: "Support",
      body: "Testing error handling",
    });
    expect(failResult.sent).toBe(0);
    expect(failResult.failed).toBe(4);

    // Permanent errors removed their tokens; transient errors kept them with failureCount incremented
    const remaining = await t.run(async (ctx) =>
      ctx.db
        .query("visitorPushTokens")
        .withIndex("by_visitor", (q) => q.eq("visitorId", seeded.visitorId))
        .collect()
    );
    expect(remaining.map((row) => row.token).sort()).toEqual(
      [fcmTransientToken, TEST_APNS_HEX_TOKEN_2].sort()
    );
    for (const row of remaining) {
      expect(row.failureCount).toBe(1);
      expect(row.notificationsEnabled).toBe(true);
    }
  });

  it("delivers team chat replies to native FCM and APNs visitor tokens through notifyNewMessage", async () => {
    vi.useFakeTimers();
    const seeded = await seedWorkspace();
    const admin = asUser(seeded.adminId);

    await admin.action(api.pushCredentialsActions.saveFcm, {
      workspaceId: seeded.workspaceId,
      serviceAccountJson: TEST_FCM_JSON,
    });
    await admin.action(api.pushCredentialsActions.saveApns, {
      workspaceId: seeded.workspaceId,
      keyId: TEST_APNS_KEY_ID,
      teamId: TEST_APNS_TEAM_ID,
      bundleId: TEST_APNS_BUNDLE_ID,
      privateKey: ecKeyPair.privateKey,
    });

    await t.mutation(api.visitorPushTokens.register, {
      visitorId: seeded.visitorId,
      workspaceId: seeded.workspaceId,
      sessionToken: seeded.sessionToken,
      token: TEST_FCM_TOKEN,
      platform: "android",
      provider: "fcm",
    });
    await t.mutation(api.visitorPushTokens.register, {
      visitorId: seeded.visitorId,
      workspaceId: seeded.workspaceId,
      sessionToken: seeded.sessionToken,
      token: TEST_APNS_HEX_TOKEN,
      platform: "ios",
      provider: "apns",
      apnsEnvironment: "production",
    });

    const fcmSentPayloads: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === "https://oauth2.googleapis.com/token") {
          return {
            ok: true,
            status: 200,
            json: async () => ({ access_token: "ya29.reply-token" }),
            text: async () => JSON.stringify({ access_token: "ya29.reply-token" }),
          };
        }
        if (url.includes("fcm.googleapis.com")) {
          fcmSentPayloads.push(JSON.parse(String(init?.body)));
          return {
            ok: true,
            status: 200,
            text: async () => JSON.stringify({ name: "projects/test/messages/reply-1" }),
          };
        }
        throw new Error(`Unexpected fetch URL: ${url}`);
      }) as unknown as typeof fetch
    );

    await t.mutation(internal.notifications.notifyNewMessage, {
      conversationId: seeded.conversationId,
      messageContent: "We resolved your issue!",
      senderType: "agent",
      senderId: seeded.adminId,
    });

    await t.finishAllScheduledFunctions(() => {
      vi.runAllTimers();
    });

    expect(fcmSentPayloads).toHaveLength(1);
    expect(fcmSentPayloads[0]).toMatchObject({
      message: {
        token: TEST_FCM_TOKEN,
        notification: { title: "Support", body: "We resolved your issue!" },
        data: { conversationId: seeded.conversationId, type: "new_message" },
      },
    });
    expect(http2State.requests).toHaveLength(1);
    expect(http2State.requests[0].authority).toBe("https://api.push.apple.com");
    expect(JSON.parse(http2State.requests[0].body)).toMatchObject({
      conversationId: seeded.conversationId,
      type: "new_message",
      aps: { alert: { title: "Support", body: "We resolved your issue!" }, sound: "default" },
    });
  });

  it("migrates legacy push tokens without provider using Expo format and platform fallback", async () => {
    const seeded = await seedWorkspace();

    const ids = await t.run(async (ctx) => {
      const now = Date.now();
      const expoIos = await ctx.db.insert("visitorPushTokens", {
        visitorId: seeded.visitorId,
        workspaceId: seeded.workspaceId,
        token: "ExponentPushToken[legacy-ios]",
        platform: "ios",
        createdAt: now,
        updatedAt: now,
      });
      const expoAndroid = await ctx.db.insert("visitorPushTokens", {
        visitorId: seeded.visitorId,
        workspaceId: seeded.workspaceId,
        token: "ExpoPushToken[legacy-android]",
        platform: "android",
        createdAt: now,
        updatedAt: now,
      });
      const apnsLegacy = await ctx.db.insert("visitorPushTokens", {
        visitorId: seeded.visitorId,
        workspaceId: seeded.workspaceId,
        token: TEST_APNS_HEX_TOKEN,
        platform: "ios",
        createdAt: now,
        updatedAt: now,
      });
      const fcmLegacy = await ctx.db.insert("visitorPushTokens", {
        visitorId: seeded.visitorId,
        workspaceId: seeded.workspaceId,
        token: TEST_FCM_TOKEN,
        platform: "android",
        createdAt: now,
        updatedAt: now,
      });
      const adminExpo = await ctx.db.insert("pushTokens", {
        userId: seeded.adminId,
        token: "ExponentPushToken[legacy-admin]",
        platform: "ios",
        createdAt: now,
        updatedAt: now,
      });
      return { expoIos, expoAndroid, apnsLegacy, fcmLegacy, adminExpo };
    });

    const firstPass = await t.mutation(internal["migrations/backfillPushTokenProviders"].migrate, {
      batchSize: 3,
    });
    expect(firstPass.status).toBe("in_progress");
    expect(firstPass.processed).toBe(3);
    expect(firstPass.remaining).toBe(2);

    const secondPass = await t.mutation(internal["migrations/backfillPushTokenProviders"].migrate, {
      batchSize: 10,
    });
    expect(secondPass.status).toBe("complete");
    expect(secondPass.processed).toBe(2);
    expect(secondPass.remaining).toBe(0);

    const thirdPass = await t.mutation(internal["migrations/backfillPushTokenProviders"].migrate, {});
    expect(thirdPass.status).toBe("complete");
    expect(thirdPass.processed).toBe(0);

    const migrated = await t.run(async (ctx) => ({
      expoIos: (await ctx.db.get(ids.expoIos))?.provider,
      expoAndroid: (await ctx.db.get(ids.expoAndroid))?.provider,
      apnsLegacy: (await ctx.db.get(ids.apnsLegacy))?.provider,
      fcmLegacy: (await ctx.db.get(ids.fcmLegacy))?.provider,
      adminExpo: (await ctx.db.get(ids.adminExpo))?.provider,
    }));

    expect(migrated).toEqual({
      expoIos: "expo",
      expoAndroid: "expo",
      apnsLegacy: "apns",
      fcmLegacy: "fcm",
      adminExpo: "expo",
    });
  });

  it("deletes tokens on FCM INVALID_ARGUMENT registration token and APNs BadDeviceToken, while keeping SENDER_ID_MISMATCH and DeviceTokenNotForTopic", async () => {
    const seeded = await seedWorkspace();
    const admin = asUser(seeded.adminId);

    await admin.action(api.pushCredentialsActions.saveFcm, {
      workspaceId: seeded.workspaceId,
      serviceAccountJson: TEST_FCM_JSON,
    });
    await admin.action(api.pushCredentialsActions.saveApns, {
      workspaceId: seeded.workspaceId,
      keyId: TEST_APNS_KEY_ID,
      teamId: TEST_APNS_TEAM_ID,
      bundleId: TEST_APNS_BUNDLE_ID,
      privateKey: ecKeyPair.privateKey,
    });

    const fcmInvalidArgToken = "fcm_invalid_arg_token";
    const fcmSenderMismatchToken = "fcm_sender_mismatch_token";
    await t.mutation(api.visitorPushTokens.register, {
      visitorId: seeded.visitorId,
      workspaceId: seeded.workspaceId,
      sessionToken: seeded.sessionToken,
      token: fcmInvalidArgToken,
      platform: "android",
      provider: "fcm",
    });
    await t.mutation(api.visitorPushTokens.register, {
      visitorId: seeded.visitorId,
      workspaceId: seeded.workspaceId,
      sessionToken: seeded.sessionToken,
      token: fcmSenderMismatchToken,
      platform: "android",
      provider: "fcm",
    });
    await t.mutation(api.visitorPushTokens.register, {
      visitorId: seeded.visitorId,
      workspaceId: seeded.workspaceId,
      sessionToken: seeded.sessionToken,
      token: TEST_APNS_HEX_TOKEN,
      platform: "ios",
      provider: "apns",
    });
    await t.mutation(api.visitorPushTokens.register, {
      visitorId: seeded.visitorId,
      workspaceId: seeded.workspaceId,
      sessionToken: seeded.sessionToken,
      token: TEST_APNS_HEX_TOKEN_2,
      platform: "ios",
      provider: "apns",
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === "https://oauth2.googleapis.com/token") {
          return {
            ok: true,
            status: 200,
            json: async () => ({ access_token: "ya29.mock-token" }),
            text: async () => JSON.stringify({ access_token: "ya29.mock-token" }),
          };
        }
        const body = JSON.parse(String(init?.body)) as { message: { token: string } };
        if (body.message.token === fcmInvalidArgToken) {
          return {
            ok: false,
            status: 400,
            text: async () =>
              JSON.stringify({
                error: {
                  code: 400,
                  message: "The registration token is not a valid FCM registration token",
                  status: "INVALID_ARGUMENT",
                  details: [
                    {
                      "@type": "type.googleapis.com/google.firebase.fcm.v1.FcmError",
                      errorCode: "INVALID_ARGUMENT",
                    },
                  ],
                },
              }),
          };
        }
        return {
          ok: false,
          status: 403,
          text: async () =>
            JSON.stringify({
              error: {
                code: 403,
                message: "SenderId mismatch",
                status: "PERMISSION_DENIED",
                details: [
                  {
                    "@type": "type.googleapis.com/google.firebase.fcm.v1.FcmError",
                    errorCode: "SENDER_ID_MISMATCH",
                  },
                ],
              },
            }),
        };
      }) as unknown as typeof fetch
    );

    http2State.responder = (req) => {
      if (req.headers[":path"] === `/3/device/${TEST_APNS_HEX_TOKEN}`) {
        return { status: 400, body: { reason: "BadDeviceToken" } };
      }
      return { status: 400, body: { reason: "DeviceTokenNotForTopic" } };
    };

    const result = await t.action(internal.push.sendPush, {
      workspaceId: seeded.workspaceId,
      tokens: [
        fcmInvalidArgToken,
        fcmSenderMismatchToken,
        TEST_APNS_HEX_TOKEN,
        TEST_APNS_HEX_TOKEN_2,
        "unregistered-unknown-format-token",
      ],
      title: "Support",
      body: "Error classification test",
    });

    expect(result.sent).toBe(0);
    expect(result.failed).toBe(4);
    expect(result.skipped).toBe(1);

    const remaining = await t.run(async (ctx) =>
      ctx.db
        .query("visitorPushTokens")
        .withIndex("by_visitor", (q) => q.eq("visitorId", seeded.visitorId))
        .collect()
    );
    expect(remaining.map((row) => row.token).sort()).toEqual(
      [fcmSenderMismatchToken, TEST_APNS_HEX_TOKEN_2].sort()
    );
  });

  it("rejects registering an APNs token with platform android", async () => {
    const seeded = await seedWorkspace();
    await expect(
      t.mutation(api.visitorPushTokens.register, {
        visitorId: seeded.visitorId,
        workspaceId: seeded.workspaceId,
        sessionToken: seeded.sessionToken,
        token: TEST_APNS_HEX_TOKEN,
        platform: "android",
        provider: "apns",
      })
    ).rejects.toThrow("APNs push tokens require platform 'ios'");
  });
});
