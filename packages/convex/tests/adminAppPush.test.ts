import { generateKeyPairSync, randomBytes } from "node:crypto";
import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type MockHttp2RequestRecord = {
  authority: string;
  headers: Record<string, string>;
  body: string;
};

const http2State = vi.hoisted(() => ({
  requests: [] as MockHttp2RequestRecord[],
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
        http2State.requests.push({ authority, headers, body: chunk ?? "" });
        queueMicrotask(() => {
          stream.emit("response", { ":status": 200, "apns-id": "apns-admin-id" });
          stream.emit("end");
        });
      };
      return stream;
    };
    return session;
  });

  return {
    default: { connect, constants: { NGHTTP2_CANCEL: 8 } },
    connect,
    constants: { NGHTTP2_CANCEL: 8 },
  };
});

import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { PUSH_CREDENTIALS_ENCRYPTION_KEY_ENV } from "../convex/lib/pushCrypto";

const modules = import.meta.glob("../convex/**/*.ts");

// Ephemeral keypairs generated at runtime: no real or static private key in the repository.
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

const ADMIN_FCM_PROJECT_ID = "answel-mobile-kirako";
const CUSTOMER_FCM_PROJECT_ID = "customer-project";

function serviceAccountJson(projectId: string) {
  return JSON.stringify({
    type: "service_account",
    project_id: projectId,
    private_key: rsaKeyPair.privateKey,
    client_email: `push@${projectId}.iam.gserviceaccount.com`,
    token_uri: "https://oauth2.googleapis.com/token",
  });
}

const ADMIN_ENV_NAMES = [
  "ANSWEL_APP_FCM_SERVICE_ACCOUNT_JSON",
  "ANSWEL_APP_APNS_KEY_P8",
  "ANSWEL_APP_APNS_KEY_ID",
  "ANSWEL_APP_APNS_TEAM_ID",
  "ANSWEL_APP_APNS_BUNDLE_ID",
  "ANSWEL_APP_APNS_PRODUCTION",
] as const;

const ADMIN_FCM_TOKEN = "admin_fcm_device_token_0123456789";
const ADMIN_APNS_TOKEN = "aa".repeat(32);
const ADMIN_APNS_TOKEN_NO_ENV = "bb".repeat(32);
const VISITOR_FCM_TOKEN = "visitor_fcm_device_token_0123456789";
const VISITOR_EXPO_TOKEN = "ExponentPushToken[visitor-device]";
const LEGACY_ADMIN_EXPO_TOKEN = "ExponentPushToken[legacy-admin-device]";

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

function setAdminAppEnv(options: { apnsProduction?: boolean } = {}) {
  setEnv("ANSWEL_APP_FCM_SERVICE_ACCOUNT_JSON", serviceAccountJson(ADMIN_FCM_PROJECT_ID));
  // Stored as a one-line value with escaped newlines, as in a deployment environment variable.
  setEnv("ANSWEL_APP_APNS_KEY_P8", ecKeyPair.privateKey.replace(/\n/g, "\\n"));
  setEnv("ANSWEL_APP_APNS_KEY_ID", "AB12CD34EF");
  setEnv("ANSWEL_APP_APNS_TEAM_ID", "9Z8Y7X6W5V");
  setEnv("ANSWEL_APP_APNS_PRODUCTION", options.apnsProduction ? "true" : undefined);
}

function asUser(userId: Id<"users">) {
  return t.withIdentity({ subject: `${userId}|session`, tokenIdentifier: `test|${userId}` });
}

async function seed() {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", { name: "Admin Push", createdAt: now });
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
      role: "owner",
      createdAt: now,
    });
    const visitorId = await ctx.db.insert("visitors", {
      workspaceId,
      sessionId: "admin-push-visitor",
      createdAt: now,
    });
    for (const token of [VISITOR_FCM_TOKEN, VISITOR_EXPO_TOKEN]) {
      await ctx.db.insert("visitorPushTokens", {
        visitorId,
        workspaceId,
        token,
        platform: "android",
        provider: token === VISITOR_EXPO_TOKEN ? "expo" : "fcm",
        notificationsEnabled: true,
        createdAt: now,
        updatedAt: now,
      });
    }
    await ctx.db.insert("pushTokens", {
      userId: adminId,
      token: LEGACY_ADMIN_EXPO_TOKEN,
      platform: "ios",
      provider: "expo",
      notificationsEnabled: true,
      createdAt: now,
      updatedAt: now,
    });
    return { workspaceId, adminId };
  });
}

async function registerAdminTokens(adminId: Id<"users">) {
  const admin = asUser(adminId);
  await admin.mutation(api.pushTokens.register, {
    token: ADMIN_FCM_TOKEN,
    userId: adminId,
    platform: "android",
    provider: "fcm",
  });
  await admin.mutation(api.pushTokens.register, {
    token: ADMIN_APNS_TOKEN,
    userId: adminId,
    platform: "ios",
    provider: "apns",
    apnsEnvironment: "sandbox",
  });
  await admin.mutation(api.pushTokens.register, {
    token: ADMIN_APNS_TOKEN_NO_ENV,
    userId: adminId,
    platform: "ios",
    provider: "apns",
  });
}

type FcmCall = { projectId: string; token: string };

function stubFetch(options: { fcmError?: Record<string, string> } = {}) {
  const fcmCalls: FcmCall[] = [];
  const expoBatches: string[][] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "https://oauth2.googleapis.com/token") {
        return {
          ok: true,
          status: 200,
          json: async () => ({ access_token: "ya29.mock", expires_in: 3600 }),
          text: async () => JSON.stringify({ access_token: "ya29.mock" }),
        };
      }
      const fcmMatch =
        /^https:\/\/fcm\.googleapis\.com\/v1\/projects\/([^/]+)\/messages:send$/.exec(url);
      if (fcmMatch) {
        const token = (JSON.parse(String(init?.body)) as { message: { token: string } }).message
          .token;
        fcmCalls.push({ projectId: fcmMatch[1], token });
        const errorCode = options.fcmError?.[token];
        if (errorCode) {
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
                    { "@type": "type.googleapis.com/google.firebase.fcm.v1.FcmError", errorCode },
                  ],
                },
              }),
          };
        }
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ name: `projects/${fcmMatch[1]}/messages/1` }),
        };
      }
      if (url === "https://exp.host/--/api/v2/push/send") {
        const messages = JSON.parse(String(init?.body)) as Array<{ to: string }>;
        expoBatches.push(messages.map((message) => message.to));
        return {
          ok: true,
          status: 200,
          json: async () => ({ data: messages.map(() => ({ status: "ok", id: "expo-ticket" })) }),
        };
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    }) as unknown as typeof fetch
  );
  return { fcmCalls, expoBatches };
}

function collectConsole() {
  const lines: string[] = [];
  const record = (...args: unknown[]) => {
    lines.push(args.map((arg) => (arg instanceof Error ? arg.message : String(arg))).join(" "));
  };
  vi.spyOn(console, "error").mockImplementation(record);
  vi.spyOn(console, "warn").mockImplementation(record);
  vi.spyOn(console, "log").mockImplementation(record);
  return lines;
}

describe("admin app push with answel's own credentials", () => {
  beforeEach(() => {
    t = convexTest(schema, modules);
    http2State.requests = [];
    setEnv(PUSH_CREDENTIALS_ENCRYPTION_KEY_ENV, randomBytes(32).toString("base64"));
    for (const name of ADMIN_ENV_NAMES) {
      setEnv(name, undefined);
    }
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    for (const [name, value] of Object.entries(savedEnv)) {
      if (value === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = value;
      }
      delete savedEnv[name];
    }
  });

  it("refuses Expo tokens and stores the APNs environment of native tokens", async () => {
    const { adminId } = await seed();
    const admin = asUser(adminId);

    await expect(
      admin.mutation(api.pushTokens.register, {
        token: "ExponentPushToken[new-admin-device]",
        userId: adminId,
        platform: "ios",
      })
    ).rejects.toThrow("Expo push tokens are no longer supported");

    await registerAdminTokens(adminId);
    await admin.mutation(api.pushTokens.register, {
      token: ADMIN_FCM_TOKEN,
      userId: adminId,
      platform: "android",
      provider: "fcm",
      apnsEnvironment: "production",
    });

    const rows = await t.run(async (ctx) =>
      ctx.db
        .query("pushTokens")
        .withIndex("by_user", (q) => q.eq("userId", adminId))
        .collect()
    );
    const byToken = new Map(rows.map((row) => [row.token, row]));
    expect(byToken.get(ADMIN_APNS_TOKEN)).toMatchObject({
      provider: "apns",
      apnsEnvironment: "sandbox",
    });
    expect(byToken.get(ADMIN_APNS_TOKEN_NO_ENV)?.apnsEnvironment).toBeUndefined();
    expect(byToken.get(ADMIN_FCM_TOKEN)?.provider).toBe("fcm");
    // The APNs environment only applies to APNs tokens.
    expect(byToken.get(ADMIN_FCM_TOKEN)?.apnsEnvironment).toBeUndefined();
  });

  it("sends admin app tokens with answel's env credentials and visitor tokens with the workspace's", async () => {
    const { workspaceId, adminId } = await seed();
    setAdminAppEnv({ apnsProduction: true });
    await registerAdminTokens(adminId);
    await asUser(adminId).action(api.pushCredentialsActions.saveFcm, {
      workspaceId,
      serviceAccountJson: serviceAccountJson(CUSTOMER_FCM_PROJECT_ID),
    });
    const { fcmCalls, expoBatches } = stubFetch();

    const result = await t.action(internal.push.sendPush, {
      workspaceId,
      tokens: [
        ADMIN_FCM_TOKEN,
        ADMIN_APNS_TOKEN,
        ADMIN_APNS_TOKEN_NO_ENV,
        VISITOR_FCM_TOKEN,
        VISITOR_EXPO_TOKEN,
        LEGACY_ADMIN_EXPO_TOKEN,
      ],
      title: "New message",
      body: "Hello",
      data: { type: "new_message", conversationId: "conv_1" },
    });

    expect(result.sent).toBe(5);
    expect(result.failed).toBe(0);
    expect(result.skipped).toBe(1);

    // FCM: the admin token goes to answel's Firebase project, the visitor token to the customer's.
    expect(fcmCalls).toEqual(
      expect.arrayContaining([
        { projectId: ADMIN_FCM_PROJECT_ID, token: ADMIN_FCM_TOKEN },
        { projectId: CUSTOMER_FCM_PROJECT_ID, token: VISITOR_FCM_TOKEN },
      ])
    );
    expect(fcmCalls).toHaveLength(2);

    // APNs: topic com.answel.app by default; the token's environment wins, else
    // ANSWEL_APP_APNS_PRODUCTION decides.
    const apnsByPath = new Map(http2State.requests.map((req) => [req.headers[":path"], req]));
    expect(apnsByPath.get(`/3/device/${ADMIN_APNS_TOKEN}`)?.authority).toBe(
      "https://api.sandbox.push.apple.com"
    );
    expect(apnsByPath.get(`/3/device/${ADMIN_APNS_TOKEN_NO_ENV}`)?.authority).toBe(
      "https://api.push.apple.com"
    );
    for (const req of http2State.requests) {
      expect(req.headers["apns-topic"]).toBe("com.answel.app");
    }

    // Expo only receives the visitor token: legacy admin Expo tokens are skipped.
    expect(expoBatches).toEqual([[VISITOR_EXPO_TOKEN]]);
  });

  it("uses the sandbox host by default and a custom bundle ID when set", async () => {
    const { adminId } = await seed();
    setAdminAppEnv();
    setEnv("ANSWEL_APP_APNS_BUNDLE_ID", "com.answel.app.dev");
    await registerAdminTokens(adminId);
    stubFetch();

    const result = await t.action(internal.push.sendPush, {
      tokens: [ADMIN_APNS_TOKEN_NO_ENV],
      body: "Hello",
    });

    expect(result.sent).toBe(1);
    expect(http2State.requests).toHaveLength(1);
    expect(http2State.requests[0].authority).toBe("https://api.sandbox.push.apple.com");
    expect(http2State.requests[0].headers["apns-topic"]).toBe("com.answel.app.dev");
  });

  it("fails closed without env credentials, keeps the tokens and still sends other tokens", async () => {
    const { workspaceId, adminId } = await seed();
    await registerAdminTokens(adminId);
    const { fcmCalls, expoBatches } = stubFetch();
    const logs = collectConsole();

    const result = await t.action(internal.push.sendPush, {
      workspaceId,
      tokens: [ADMIN_FCM_TOKEN, ADMIN_APNS_TOKEN, VISITOR_EXPO_TOKEN],
      body: "Hello",
    });

    expect(result.sent).toBe(1);
    expect(result.failed).toBe(2);
    expect(expoBatches).toEqual([[VISITOR_EXPO_TOKEN]]);
    expect(fcmCalls).toHaveLength(0);
    expect(http2State.requests).toHaveLength(0);

    const adminTickets = result.tickets.filter((ticket) => ticket.token !== VISITOR_EXPO_TOKEN);
    expect(adminTickets.map((ticket) => ticket.errorCode)).toEqual([
      "CredentialsNotConfigured",
      "CredentialsNotConfigured",
    ]);

    const rows = await t.run(async (ctx) =>
      ctx.db
        .query("pushTokens")
        .withIndex("by_user", (q) => q.eq("userId", adminId))
        .collect()
    );
    const adminRows = rows.filter((row) => row.token !== LEGACY_ADMIN_EXPO_TOKEN);
    expect(adminRows).toHaveLength(3);
    for (const row of adminRows) {
      // A configuration error is not a device failure.
      expect(row.failureCount).toBeUndefined();
      expect(row.notificationsEnabled).toBe(true);
    }

    const output = logs.join("\n");
    expect(output).toContain("ANSWEL_APP_FCM_SERVICE_ACCOUNT_JSON is not set");
    expect(output).toContain(
      "ANSWEL_APP_APNS_KEY_P8, ANSWEL_APP_APNS_KEY_ID, ANSWEL_APP_APNS_TEAM_ID not set"
    );
    for (const token of [ADMIN_FCM_TOKEN, ADMIN_APNS_TOKEN, VISITOR_EXPO_TOKEN]) {
      expect(output).not.toContain(token);
    }
  });

  it("reports invalid env credentials without logging their value", async () => {
    const { adminId } = await seed();
    await registerAdminTokens(adminId);
    const secretLike = "not-json-but-secret-value-123";
    setEnv("ANSWEL_APP_FCM_SERVICE_ACCOUNT_JSON", secretLike);
    stubFetch();
    const logs = collectConsole();

    const result = await t.action(internal.push.sendPush, {
      tokens: [ADMIN_FCM_TOKEN],
      body: "Hello",
    });

    expect(result.tickets[0]?.errorCode).toBe("CredentialsInvalid");
    const output = logs.join("\n");
    expect(output).toContain("ANSWEL_APP_FCM_SERVICE_ACCOUNT_JSON");
    expect(output).not.toContain(secretLike);
    expect(output).not.toContain(ADMIN_FCM_TOKEN);
  });

  it("removes an admin app token that FCM reports as unregistered", async () => {
    const { adminId } = await seed();
    setAdminAppEnv();
    await registerAdminTokens(adminId);
    stubFetch({ fcmError: { [ADMIN_FCM_TOKEN]: "UNREGISTERED" } });

    const result = await t.action(internal.push.sendPush, {
      tokens: [ADMIN_FCM_TOKEN],
      body: "Hello",
    });

    expect(result.failed).toBe(1);
    const remaining = await t.run(async (ctx) =>
      ctx.db
        .query("pushTokens")
        .withIndex("by_token", (q) => q.eq("token", ADMIN_FCM_TOKEN))
        .first()
    );
    expect(remaining).toBeNull();
  });
});
