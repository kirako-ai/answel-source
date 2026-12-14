import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import { API_ROUTES } from "../convex/publicApi/routes";
import { RATE_LIMITS, RATE_LIMIT_WINDOW_MS } from "../convex/publicApi/rateLimit";
import { toApiError } from "../convex/publicApi/errors";
import { paginate } from "../convex/publicApi/route";
import {
  MAX_STORED_BODY_BYTES,
  findIdempotentResponse,
  storeIdempotentResponse,
} from "../convex/publicApi/idempotency";
import {
  addMember,
  call,
  insertContact,
  insertConversation,
  makeReadOnly,
  newTestConvex,
  seedWorkspace,
  type TestConvex,
} from "./helpers/publicApi";

/**
 * The public API (#33), whatever the route: authentication, scope of the key, workspace
 * boundary, read-only workspace, pagination, rate limits, idempotency, errors.
 */

let t: TestConvex;
let previousStripeKey: string | undefined;

beforeEach(() => {
  // Scheduled jobs (notifications, embeddings) stay pending: nothing reaches a provider
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  previousStripeKey = process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_SECRET_KEY;
  t = newTestConvex();
});

afterEach(() => {
  vi.useRealTimers();
  delete process.env.ALLOW_TEST_DATA;
  if (previousStripeKey !== undefined) {
    process.env.STRIPE_SECRET_KEY = previousStripeKey;
  }
});

/** A route's path with every parameter filled with a value that names no document. */
function samplePath(path: string): string {
  return path.replace(/\{[^}]+\}/g, (param) => (param === "{language}" ? "fr" : "unknown"));
}

describe("authentication", () => {
  it("refuses every route without a valid key, in the error format", async () => {
    const acme = await seedWorkspace(t);
    for (const route of API_ROUTES) {
      const response = await call(t, null, route.method, samplePath(route.path));
      expect(response.status, `${route.method} ${route.path}`).toBe(401);
    }
    const unknown = `ans_live_${"A".repeat(40)}`;
    for (const key of [unknown, "not-a-key", `${acme.writeKey}x`]) {
      const response = await call(t, key, "GET", "/v1/me");
      expect(response.status).toBe(401);
      expect(response.headers.get("WWW-Authenticate")).toBe('Bearer realm="answel"');
      expect(response.body).toEqual({
        error: {
          type: "authentication_error",
          code: "invalid_api_key",
          message: "Missing, invalid or revoked API key.",
          param: null,
          requestId: expect.stringMatching(/^req_[0-9a-f]{24}$/),
        },
      });
      expect(response.headers.get("Request-Id")).toBe(response.body.error.requestId);
    }
  });

  it("refuses a revoked key at once", async () => {
    const acme = await seedWorkspace(t);
    expect((await call(t, acme.writeKey, "GET", "/v1/me")).status).toBe(200);
    await t
      .withIdentity({ subject: `${acme.admin.userId}|${acme.admin.sessionId}` })
      .mutation(api.apiKeys.revoke, { workspaceId: acme.workspaceId, keyId: acme.writeKeyId });
    expect((await call(t, acme.writeKey, "GET", "/v1/me")).status).toBe(401);
  });

  it("accepts ans_test_ keys on a test deployment only", async () => {
    const testKey = `ans_test_${"B".repeat(40)}`;
    expect((await call(t, testKey, "GET", "/v1/me")).status).toBe(401);

    process.env.ALLOW_TEST_DATA = "true";
    const acme = await seedWorkspace(t);
    expect(acme.writeKey.startsWith("ans_test_")).toBe(true);
    expect((await call(t, acme.writeKey, "GET", "/v1/me")).status).toBe(200);

    // The same key on a production deployment is refused
    delete process.env.ALLOW_TEST_DATA;
    expect((await call(t, acme.writeKey, "GET", "/v1/me")).status).toBe(401);
  });

  it("authenticates with a query and writes the last use at most once a minute", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-13T10:00:00Z"));
    const acme = await seedWorkspace(t);
    const lastUsedAt = async () => (await t.run((ctx) => ctx.db.get(acme.writeKeyId)))?.lastUsedAt;

    await call(t, acme.writeKey, "GET", "/v1/me");
    expect(await lastUsedAt()).toBe(Date.parse("2026-12-13T10:00:00Z"));

    vi.setSystemTime(new Date("2026-12-13T10:00:40Z"));
    await call(t, acme.writeKey, "GET", "/v1/me");
    expect(await lastUsedAt()).toBe(Date.parse("2026-12-13T10:00:00Z"));

    vi.setSystemTime(new Date("2026-12-13T10:01:10Z"));
    await call(t, acme.writeKey, "GET", "/v1/me");
    expect(await lastUsedAt()).toBe(Date.parse("2026-12-13T10:01:10Z"));

    // The authentication itself is a query: it cannot write
    const authenticated = await t.query(internal.apiKeys.authenticate, { keyHash: "nothing" });
    expect(authenticated).toBeNull();
  });
});

describe("scope of the key", () => {
  it("refuses every write to a read key, before touching anything", async () => {
    const acme = await seedWorkspace(t);
    const writes = API_ROUTES.filter((route) => route.kind === "write");
    expect(writes.length).toBeGreaterThan(30);
    for (const route of writes) {
      const response = await call(t, acme.readKey, route.method, samplePath(route.path), {
        body: {},
      });
      expect(response.status, `${route.method} ${route.path}`).toBe(403);
      expect(response.body.error.code).toBe("insufficient_scope");
    }
  });

  it("lets a read key read", async () => {
    const acme = await seedWorkspace(t);
    const contactId = await insertContact(t, acme.workspaceId, { name: "Ada" });
    expect((await call(t, acme.readKey, "GET", `/v1/contacts/${contactId}`)).status).toBe(200);
    expect((await call(t, acme.readKey, "GET", "/v1/conversations")).status).toBe(200);
  });
});

describe("workspace boundary", () => {
  it("never shows or changes another workspace's data", async () => {
    const acme = await seedWorkspace(t, "Acme");
    const globex = await seedWorkspace(t, "Globex");
    const contactId = await insertContact(t, acme.workspaceId, { name: "Ada", email: "ada@acme.test" });
    const conversationId = await insertConversation(t, acme.workspaceId, contactId);
    const tag = await call(t, acme.writeKey, "POST", "/v1/tags", { body: { name: "billing" } });
    const article = await call(t, acme.writeKey, "POST", "/v1/articles", {
      body: { title: "Refunds", body: "How refunds work" },
    });
    const ticket = await call(t, acme.writeKey, "POST", "/v1/tickets", {
      body: { contactId, subject: "Broken invoice" },
    });

    const reads = [
      `/v1/contacts/${contactId}`,
      `/v1/contacts/${contactId}/export`,
      `/v1/contacts/${contactId}/events`,
      `/v1/conversations/${conversationId}`,
      `/v1/conversations/${conversationId}/messages`,
      `/v1/conversations/${conversationId}/notes`,
      `/v1/tags/${tag.body.id}`,
      `/v1/articles/${article.body.id}`,
      `/v1/articles/${article.body.id}/translations`,
      `/v1/tickets/${ticket.body.id}`,
      `/v1/tickets/${ticket.body.id}/comments`,
      `/v1/members/${acme.owner.userId}`,
    ];
    for (const path of reads) {
      const response = await call(t, globex.writeKey, "GET", path);
      expect(response.status, path).toBe(404);
      expect(response.body.error.type).toBe("not_found_error");
    }

    const writes: Array<[string, string, unknown]> = [
      ["PATCH", `/v1/contacts/${contactId}`, { name: "Eve" }],
      ["DELETE", `/v1/contacts/${contactId}`, undefined],
      ["POST", `/v1/conversations/${conversationId}/messages`, { body: "Hi" }],
      ["PATCH", `/v1/conversations/${conversationId}`, { status: "closed" }],
      ["POST", `/v1/conversations`, { contactId, body: "Hello" }],
      ["PATCH", `/v1/tickets/${ticket.body.id}`, { priority: "high" }],
      ["DELETE", `/v1/tags/${tag.body.id}`, undefined],
      ["POST", `/v1/articles/${article.body.id}/publish`, undefined],
    ];
    for (const [method, path, body] of writes) {
      const response = await call(t, globex.writeKey, method, path, { body });
      expect(response.status, `${method} ${path}`).toBe(404);
    }

    // Globex's own lists hold nothing of Acme's
    for (const path of ["/v1/contacts", "/v1/conversations", "/v1/tickets", "/v1/tags", "/v1/articles"]) {
      expect((await call(t, globex.writeKey, "GET", path)).body.data, path).toEqual([]);
    }
    // And Acme's data is untouched
    const contact = await call(t, acme.readKey, "GET", `/v1/contacts/${contactId}`);
    expect(contact.body.name).toBe("Ada");
  });

  it("refuses a member of another workspace as author or assignee", async () => {
    const acme = await seedWorkspace(t, "Acme");
    const globex = await seedWorkspace(t, "Globex");
    const contactId = await insertContact(t, acme.workspaceId);
    const conversationId = await insertConversation(t, acme.workspaceId, contactId);
    const reply = await call(t, acme.writeKey, "POST", `/v1/conversations/${conversationId}/messages`, {
      body: { body: "Hello", authorId: globex.owner.userId },
    });
    expect(reply.status).toBe(422);
    expect(reply.body.error).toMatchObject({ code: "not_workspace_member", param: "authorId" });
    const assign = await call(t, acme.writeKey, "PATCH", `/v1/conversations/${conversationId}`, {
      body: { assigneeId: globex.owner.userId },
    });
    expect(assign.status).toBe(422);
  });
});

describe("filters naming another workspace's data", () => {
  it("answers 404 for a contact or collection, and 422 for a member, of another workspace", async () => {
    const acme = await seedWorkspace(t, "Acme");
    const globex = await seedWorkspace(t, "Globex");
    const contactId = await insertContact(t, acme.workspaceId, { name: "Ada" });
    await insertConversation(t, acme.workspaceId, contactId);
    const collection = await call(t, acme.writeKey, "POST", "/v1/collections", {
      body: { name: "Billing" },
    });
    expect(collection.status).toBe(201);

    for (const path of [
      `/v1/conversations?contactId=${contactId}`,
      `/v1/tickets?contactId=${contactId}`,
      `/v1/articles?collectionId=${collection.body.id}`,
      "/v1/conversations?contactId=unknown",
    ]) {
      const response = await call(t, globex.readKey, "GET", path);
      expect(response.status, path).toBe(404);
      expect(response.body.error.param, path).toMatch(/contactId|collectionId/);
    }
    for (const path of [
      `/v1/conversations?assigneeId=${acme.admin.userId}`,
      `/v1/tickets?assigneeId=${acme.admin.userId}`,
    ]) {
      const response = await call(t, globex.readKey, "GET", path);
      expect(response.status, path).toBe(422);
      expect(response.body.error).toMatchObject({ code: "not_workspace_member", param: "assigneeId" });
    }
    // In its own workspace, the same filters work
    const own = await call(t, acme.readKey, "GET", `/v1/conversations?contactId=${contactId}`);
    expect(own.body.data).toHaveLength(1);
  });
});

describe("read-only workspace", () => {
  it("still reads, refuses writes, but still deletes a contact", async () => {
    const acme = await seedWorkspace(t);
    const contactId = await insertContact(t, acme.workspaceId, { name: "Ada" });
    const conversationId = await insertConversation(t, acme.workspaceId, contactId);
    const restore = await makeReadOnly(t, acme.workspaceId);
    try {
      expect((await call(t, acme.writeKey, "GET", `/v1/conversations/${conversationId}`)).status).toBe(
        200
      );
      const me = await call(t, acme.writeKey, "GET", "/v1/me");
      expect(me.body.workspace.access).toBe("read_only");

      const writes: Array<[string, string, unknown]> = [
        ["POST", `/v1/conversations/${conversationId}/messages`, { body: "Hi" }],
        ["POST", `/v1/conversations/${conversationId}/notes`, { body: "Note" }],
        ["PATCH", `/v1/conversations/${conversationId}`, { status: "closed" }],
        ["POST", "/v1/contacts", { email: "new@acme.test" }],
        ["PATCH", `/v1/contacts/${contactId}`, { name: "Eve" }],
        ["POST", "/v1/tags", { name: "billing" }],
        ["POST", "/v1/articles", { title: "Refunds", body: "..." }],
        ["POST", "/v1/tickets", { contactId, subject: "Help" }],
      ];
      for (const [method, path, body] of writes) {
        const response = await call(t, acme.writeKey, method, path, { body });
        expect(response.status, `${method} ${path}`).toBe(403);
        expect(response.body.error.code).toBe("workspace_read_only");
      }
      const messages = await t.run((ctx) =>
        ctx.db
          .query("messages")
          .withIndex("by_conversation", (q) => q.eq("conversationId", conversationId))
          .collect()
      );
      expect(messages).toHaveLength(1);

      const deletion = await call(t, acme.writeKey, "DELETE", `/v1/contacts/${contactId}`);
      expect(deletion.status).toBe(202);
    } finally {
      restore();
    }
  });
});

describe("pagination", () => {
  it("walks a list page by page with a cursor", async () => {
    const acme = await seedWorkspace(t);
    for (let index = 0; index < 5; index += 1) {
      await insertContact(t, acme.workspaceId, { name: `Contact ${index}` });
    }
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const response: { status: number; body: { data: Array<{ id: string }>; nextCursor: string | null; hasMore: boolean } } =
        await call(t, acme.readKey, "GET", `/v1/contacts?limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
      expect(response.status).toBe(200);
      expect(response.body.hasMore).toBe(response.body.nextCursor !== null);
      seen.push(...response.body.data.map((contact) => contact.id));
      cursor = response.body.nextCursor;
      pages += 1;
    } while (cursor && pages < 10);
    expect(seen).toHaveLength(5);
    expect(new Set(seen).size).toBe(5);
    expect(pages).toBe(3);
  });

  it("refuses an invalid cursor or limit", async () => {
    const acme = await seedWorkspace(t);
    const limit = await call(t, acme.readKey, "GET", "/v1/contacts?limit=500");
    expect(limit.status).toBe(400);
    expect(limit.body.error.param).toBe("limit");

    // Convex refuses a cursor from another list; the test backend accepts any text, so the
    // translation into a 400 is checked on its own
    const refusing = {
      paginate: async () => {
        throw new Error("InvalidCursor");
      },
    };
    const failure = await paginate(refusing, { cursor: "garbage" }).catch((error) => error);
    expect(toApiError(failure, "req_test")).toMatchObject({
      status: 400,
      body: { error: { code: "invalid_cursor", param: "cursor" } },
    });
  });

  it("does not report a failure without a cursor as an invalid cursor", async () => {
    const failing = {
      paginate: async () => {
        throw new Error("Too many reads");
      },
    };
    const failure = await paginate(failing, {}).catch((error) => error);
    expect(failure).toBeInstanceOf(Error);
    expect(failure.message).toBe("Too many reads");
    expect(toApiError(failure, "req_test").status).toBe(500);
  });
});

describe("rate limits", () => {
  async function fillBucket(
    workspaceId: string,
    bucket: "default" | "search",
    now: number
  ): Promise<void> {
    const { limit, shards } = RATE_LIMITS[bucket];
    const windowStart = Math.floor(now / RATE_LIMIT_WINDOW_MS) * RATE_LIMIT_WINDOW_MS;
    await t.run(async (ctx) => {
      const existing = (await ctx.db.query("apiRateLimits").collect()).filter(
        (row) => row.workspaceId === workspaceId && row.bucket === bucket
      );
      for (const row of existing) {
        await ctx.db.delete(row._id);
      }
      for (let shard = 0; shard < shards; shard += 1) {
        await ctx.db.insert("apiRateLimits", {
          workspaceId: workspaceId as never,
          bucket,
          windowStart,
          shard,
          count: Math.ceil(limit / shards),
        });
      }
    });
  }

  it("reports the limit and refuses requests beyond it until the next minute", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-13T10:00:10Z"));
    const acme = await seedWorkspace(t);
    const globex = await seedWorkspace(t, "Globex");

    const first = await call(t, acme.readKey, "GET", "/v1/me");
    expect(first.headers.get("RateLimit-Limit")).toBe("600");
    expect(Number(first.headers.get("RateLimit-Remaining"))).toBeGreaterThan(500);
    expect(first.headers.get("RateLimit-Reset")).toBe("50");

    await fillBucket(acme.workspaceId, "default", Date.now());
    // Every key of the workspace shares the limit
    for (const key of [acme.readKey, acme.writeKey]) {
      const refused = await call(t, key, "GET", "/v1/me");
      expect(refused.status).toBe(429);
      expect(refused.body.error).toMatchObject({ type: "rate_limit_error", code: "rate_limited" });
      expect(refused.headers.get("Retry-After")).toBe("50");
      expect(refused.headers.get("RateLimit-Remaining")).toBe("0");
    }
    // Another workspace is not affected
    expect((await call(t, globex.readKey, "GET", "/v1/me")).status).toBe(200);

    vi.setSystemTime(new Date("2026-12-13T10:01:00Z"));
    expect((await call(t, acme.readKey, "GET", "/v1/me")).status).toBe(200);
  });

  it("limits searches separately, at 60 a minute", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-13T10:00:10Z"));
    const acme = await seedWorkspace(t);
    await fillBucket(acme.workspaceId, "search", Date.now());
    for (const path of ["/v1/contacts/search?q=ada", "/v1/conversations/search?q=invoice", "/v1/articles/search?q=refund"]) {
      const refused = await call(t, acme.readKey, "GET", path);
      expect(refused.status, path).toBe(429);
      expect(refused.headers.get("RateLimit-Limit")).toBe("60");
    }
    expect((await call(t, acme.readKey, "GET", "/v1/contacts")).status).toBe(200);
  });

  it("counts requests until the limit", async () => {
    const acme = await seedWorkspace(t);
    // 2 shards of 30 for search: 30 requests always fit, whatever shards are drawn
    for (let index = 0; index < 30; index += 1) {
      expect((await call(t, acme.readKey, "GET", "/v1/contacts/search?q=ada")).status).toBe(200);
    }
    const counted = await t.run(async (ctx) =>
      (await ctx.db.query("apiRateLimits").collect())
        .filter((row) => row.bucket === "search")
        .reduce((sum, row) => sum + row.count, 0)
    );
    expect(counted).toBe(30);
  });

  it("purges the counters of past windows", async () => {
    const acme = await seedWorkspace(t);
    await call(t, acme.readKey, "GET", "/v1/me");
    await t.run(async (ctx) => {
      for (const row of await ctx.db.query("apiRateLimits").collect()) {
        await ctx.db.patch(row._id, { windowStart: row.windowStart - 10 * RATE_LIMIT_WINDOW_MS });
      }
    });
    await t.mutation(internal.publicApi.rateLimit.purgeExpired, {});
    expect(await t.run((ctx) => ctx.db.query("apiRateLimits").collect())).toEqual([]);
  });
});

describe("idempotency", () => {
  it("sends a reply once when the request is sent again with the same key", async () => {
    const acme = await seedWorkspace(t);
    const contactId = await insertContact(t, acme.workspaceId);
    const conversationId = await insertConversation(t, acme.workspaceId, contactId);
    const path = `/v1/conversations/${conversationId}/messages`;
    const headers = { "Idempotency-Key": "retry-123" };

    const first = await call(t, acme.writeKey, "POST", path, { body: { body: "On it" }, headers });
    const second = await call(t, acme.writeKey, "POST", path, { body: { body: "On it" }, headers });
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.body).toEqual(first.body);
    expect(second.headers.get("Idempotent-Replayed")).toBe("true");
    expect(first.headers.get("Idempotent-Replayed")).toBeNull();

    const replies = await t.run(async (ctx) =>
      (
        await ctx.db
          .query("messages")
          .withIndex("by_conversation", (q) => q.eq("conversationId", conversationId))
          .collect()
      ).filter((message) => message.senderType === "agent")
    );
    expect(replies).toHaveLength(1);

    const reused = await call(t, acme.writeKey, "POST", path, { body: { body: "Other" }, headers });
    expect(reused.status).toBe(409);
    expect(reused.body.error.code).toBe("idempotency_key_reused");

    // Without the header, each request acts
    await call(t, acme.writeKey, "POST", path, { body: { body: "On it" } });
    await call(t, acme.writeKey, "POST", path, { body: { body: "On it" } });
    const all = await t.run((ctx) =>
      ctx.db
        .query("messages")
        .withIndex("by_conversation", (q) => q.eq("conversationId", conversationId))
        .collect()
    );
    expect(all.filter((message) => message.senderType === "agent")).toHaveLength(3);
  });

  it("forgets the responses after 24 hours", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-13T10:00:00Z"));
    const acme = await seedWorkspace(t);
    const headers = { "Idempotency-Key": "tag-1" };
    expect((await call(t, acme.writeKey, "POST", "/v1/tags", { body: { name: "a" }, headers })).status).toBe(201);
    vi.setSystemTime(new Date("2026-12-14T10:00:01Z"));
    await t.mutation(internal.publicApi.idempotency.purgeExpired, {});
    expect(await t.run((ctx) => ctx.db.query("apiIdempotencyKeys").collect())).toEqual([]);
  });

  it("stores a fixed-size fingerprint, and keeps an Idempotency-Key to the API key that sent it", async () => {
    const acme = await seedWorkspace(t);
    const as = t.withIdentity({ subject: `${acme.admin.userId}|${acme.admin.sessionId}` });
    const other = await as.action(api.apiKeys.create, {
      workspaceId: acme.workspaceId,
      name: "Other agent",
      scope: "read_write",
    });
    const headers = { "Idempotency-Key": "same-key" };
    const first = await call(t, acme.writeKey, "POST", "/v1/tags", { body: { name: "a" }, headers });
    const second = await call(t, other.key, "POST", "/v1/tags", { body: { name: "b" }, headers });
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.headers.get("Idempotent-Replayed")).toBeNull();
    expect(second.body.id).not.toBe(first.body.id);

    const rows = await t.run((ctx) => ctx.db.query("apiIdempotencyKeys").collect());
    expect(rows.map((row) => row.keyId).sort()).toEqual([acme.writeKeyId, other.keyId].sort());
    for (const row of rows) {
      expect(row.fingerprint).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it("does not keep a response larger than 700 KB in UTF-8", async () => {
    const acme = await seedWorkspace(t);
    // 300,000 characters, but 900,000 bytes: under the old limit in characters
    const body = { text: "\u20ac".repeat(300_000) };
    expect(new TextEncoder().encode(JSON.stringify(body)).length).toBeGreaterThan(
      MAX_STORED_BODY_BYTES
    );
    const now = Date.now();
    const lookup = {
      workspaceId: acme.workspaceId,
      keyId: acme.writeKeyId,
      key: "big",
      fingerprint: "f".repeat(64),
      now,
    };
    await t.run((ctx) =>
      storeIdempotentResponse(ctx, {
        ...lookup,
        operationId: "createTag",
        response: { status: 201, body },
      })
    );
    const row = await t.run((ctx) => ctx.db.query("apiIdempotencyKeys").first());
    expect(row?.body).toBeUndefined();
    const replay = await t
      .run((ctx) => findIdempotentResponse(ctx, lookup))
      .catch((error) => error);
    // The test backend hands the error's data back as (JSON-encoded) text
    const data = String(replay.data);
    expect(data).toContain("idempotency_response_unavailable");
    expect(data).toMatch(/status\\?":409/);
  });

  it("refuses an Idempotency-Key longer than 255 characters", async () => {
    const acme = await seedWorkspace(t);
    const response = await call(t, acme.writeKey, "POST", "/v1/tags", {
      body: { name: "a" },
      headers: { "Idempotency-Key": "k".repeat(256) },
    });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("invalid_idempotency_key");
  });
});

describe("errors", () => {
  it("answers unknown routes, wrong methods and invalid input in the error format", async () => {
    const acme = await seedWorkspace(t);
    const unknown = await call(t, acme.readKey, "GET", "/v1/nothing");
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.code).toBe("route_not_found");

    const method = await call(t, acme.writeKey, "PUT", "/v1/contacts");
    expect(method.status).toBe(405);
    expect(method.headers.get("Allow")).toBe("GET, POST");

    const json = await call(t, acme.writeKey, "POST", "/v1/tags", { rawBody: "{not json" });
    expect(json.status).toBe(400);
    expect(json.body.error.code).toBe("invalid_json");

    const field = await call(t, acme.writeKey, "POST", "/v1/tags", {
      body: { name: "a", colour: "red" },
    });
    expect(field.status).toBe(400);
    expect(field.body.error).toMatchObject({ code: "invalid_parameter", param: "colour" });

    const missing = await call(t, acme.writeKey, "POST", "/v1/tags", { body: {} });
    expect(missing.status).toBe(400);
    expect(missing.body.error.param).toBe("name");

    const query = await call(t, acme.readKey, "GET", "/v1/contacts?colour=red");
    expect(query.status).toBe(400);
    expect(query.body.error.param).toBe("colour");

    const duplicate = await call(t, acme.writeKey, "POST", "/v1/tags", { body: { name: "billing" } });
    expect(duplicate.status).toBe(201);
    const conflict = await call(t, acme.writeKey, "POST", "/v1/tags", { body: { name: "billing" } });
    expect(conflict.status).toBe(409);
    expect(conflict.body.error).toMatchObject({ type: "conflict_error", code: "already_exists" });
  });

  it("serves the OpenAPI description without a key", async () => {
    const response = await call(t, null, "GET", "/v1/openapi.json");
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("public, max-age=300");
    expect(response.body.openapi).toBe("3.1.0");
    expect(Object.keys(response.body.paths)).toContain("/v1/conversations/{conversationId}/messages");
  });
});

describe("audit log", () => {
  it("records each write as done by the API, with the key's name", async () => {
    const acme = await seedWorkspace(t);
    const created = await call(t, acme.writeKey, "POST", "/v1/tags", { body: { name: "vip" } });
    await call(t, acme.readKey, "GET", "/v1/tags");
    const logs = await t.run(async (ctx) =>
      (await ctx.db.query("auditLogs").collect()).filter((log) => log.action === "api.write")
    );
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      workspaceId: acme.workspaceId,
      actorType: "api",
      actorId: acme.admin.userId,
      resourceType: "tag",
      resourceId: created.body.id,
      metadata: { operation: "createTag", keyName: "Support agent" },
    });
  });
});

describe("acting member", () => {
  it("acts as the workspace owner once the key's creator has left", async () => {
    const acme = await seedWorkspace(t);
    expect((await call(t, acme.readKey, "GET", "/v1/me")).body.defaultAuthor.id).toBe(acme.admin.userId);
    await t.run(async (ctx) => {
      const membership = await ctx.db
        .query("workspaceMembers")
        .withIndex("by_user_workspace", (q) =>
          q.eq("userId", acme.admin.userId).eq("workspaceId", acme.workspaceId)
        )
        .first();
      await ctx.db.delete(membership!._id);
    });
    // The key keeps working: it belongs to the workspace
    const me = await call(t, acme.readKey, "GET", "/v1/me");
    expect(me.status).toBe(200);
    expect(me.body.defaultAuthor.id).toBe(acme.owner.userId);
    expect(me.body.defaultAuthor.role).toBe("owner");
  });

  it("refuses a read-only member as the author of a reply", async () => {
    const acme = await seedWorkspace(t);
    const viewer = await addMember(t, acme.workspaceId, "viewer");
    const contactId = await insertContact(t, acme.workspaceId);
    const conversationId = await insertConversation(t, acme.workspaceId, contactId);
    const response = await call(t, acme.writeKey, "POST", `/v1/conversations/${conversationId}/messages`, {
      body: { body: "Hello", authorId: viewer.userId },
    });
    expect(response.status).toBe(422);
    expect(response.body.error).toMatchObject({ code: "author_cannot_reply", param: "authorId" });
  });
});
