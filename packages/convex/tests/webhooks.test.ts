import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import {
  ATTEMPT_LEASE_MS,
  BACKLOG_CHECK_INTERVAL_MS,
  DISABLE_AFTER_FAILING_MS,
  MAX_ATTEMPTS,
  MAX_CONCURRENT_ATTEMPTS,
  MAX_CONCURRENT_ATTEMPTS_PER_WORKSPACE,
  MAX_PENDING_DELIVERIES_PER_ENDPOINT,
  PREVIOUS_SECRET_TTL_MS,
  RETENTION_MS,
  RETRY_DELAYS_MS,
  STUCK_AFTER_MS,
} from "../convex/webhooks/catalog";
import { laneOf } from "../convex/webhooks/dispatcher";
import { emitWebhookEvent } from "../convex/webhooks/emit";
import { isAllowedWebhookUrl, sendWebhook, truncateUtf8 } from "../convex/webhooks/send";
import { setHostResolverForTests } from "../convex/lib/egressGuard";
import { generateWebhookSecret, signWebhook } from "../convex/webhooks/signature";
import {
  addMember,
  call,
  insertContact,
  makeReadOnly,
  newTestConvex,
  seedWorkspace,
  type Member,
  type TestConvex,
  type Workspace,
} from "./helpers/publicApi";

/**
 * Webhooks (#34): signature (Standard Webhooks), delivery and retries, disabling after 3 days
 * of failures, address checks (SSRF), workspace boundary, read-only workspace, 30-day purge.
 */

let t: TestConvex;
let previousStripeKey: string | undefined;
let previousResendKey: string | undefined;

const START = Date.parse("2026-12-13T10:00:00Z");
const RECEIVER = "https://hooks.example.com/answel";

type FetchCall = { url: string; init: RequestInit };
let fetchCalls: FetchCall[];
let respond: (url: string) => Response | Promise<Response>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(START);
  previousStripeKey = process.env.STRIPE_SECRET_KEY;
  previousResendKey = process.env.RESEND_API_KEY;
  delete process.env.STRIPE_SECRET_KEY;
  delete process.env.RESEND_API_KEY;
  fetchCalls = [];
  respond = () => new Response("ok", { status: 200 });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      fetchCalls.push({ url, init: init ?? {} });
      return await respond(url);
    })
  );
  t = newTestConvex();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  if (previousStripeKey !== undefined) process.env.STRIPE_SECRET_KEY = previousStripeKey;
  if (previousResendKey !== undefined) process.env.RESEND_API_KEY = previousResendKey;
  else delete process.env.RESEND_API_KEY;
});

function as(member: Member) {
  return t.withIdentity({ subject: `${member.userId}|${member.sessionId}` });
}

async function createEndpoint(
  workspace: Workspace,
  options: { url?: string; events?: string[] } = {}
): Promise<{ endpointId: Id<"webhookEndpoints">; secret: string }> {
  const created = await as(workspace.admin).action(api.webhooks.endpoints.create, {
    workspaceId: workspace.workspaceId,
    url: options.url ?? RECEIVER,
    events: options.events ?? ["*"],
  });
  return { endpointId: created.endpoint.id as Id<"webhookEndpoints">, secret: created.secret };
}

async function emit(
  workspaceId: Id<"workspaces">,
  type: "conversation.created" | "ticket.created" = "conversation.created"
): Promise<Id<"webhookEvents">> {
  const eventId = await t.run((ctx) =>
    emitWebhookEvent(ctx, {
      workspaceId,
      type,
      data: { object: { object: "conversation", id: "conv_1" } },
    })
  );
  return eventId!;
}

async function deliveriesOf(eventId: Id<"webhookEvents">) {
  return await t.run((ctx) =>
    ctx.db
      .query("webhookDeliveries")
      .withIndex("by_event_id", (q) => q.eq("eventId", eventId))
      .collect()
  );
}

async function onlyDelivery(eventId: Id<"webhookEvents">) {
  const deliveries = await deliveriesOf(eventId);
  expect(deliveries).toHaveLength(1);
  return deliveries[0];
}

async function getDelivery(deliveryId: Id<"webhookDeliveries">) {
  return (await t.run((ctx) => ctx.db.get(deliveryId)))!;
}

/**
 * Starts the attempt of a due delivery as a passage of the dispatcher does, and runs it. The
 * dispatcher itself (limits, order, lost attempts) is tested in "dispatcher" below.
 */
async function attempt(deliveryId: Id<"webhookDeliveries">) {
  const startedAt = await t.run(async (ctx) => {
    const delivery = await ctx.db.get(deliveryId);
    if (!delivery || delivery.status !== "pending") {
      return 0;
    }
    if (delivery.attemptStartedAt !== undefined) {
      return delivery.attemptStartedAt;
    }
    const now = Date.now();
    expect(delivery.nextAttemptAt).toBeLessThanOrEqual(now);
    await ctx.db.patch(deliveryId, {
      attemptStartedAt: now,
      nextAttemptAt: now + ATTEMPT_LEASE_MS,
    });
    return now;
  });
  await t.action(internal.webhooks.delivery.attempt, { deliveryId, startedAt });
  return await getDelivery(deliveryId);
}

/** A passage of the dispatcher: the attempts it starts. */
async function dispatch() {
  return await t.mutation(internal.webhooks.dispatcher.dispatch, {});
}

async function scheduledPassages() {
  const scheduled = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
  return scheduled.filter(
    (job) =>
      job.name.includes("webhooks/dispatcher") &&
      job.name.includes("dispatch") &&
      job.state.kind === "pending"
  );
}

/** Verifies a signature as a receiver would, with Node's crypto and nothing of ours. */
function expectedSignature(secret: string, id: string, timestamp: string, body: string): string {
  return createHmac("sha256", Buffer.from(secret.slice("whsec_".length), "base64"))
    .update(`${id}.${timestamp}.${body}`)
    .digest("base64");
}

function headersOf(call: FetchCall): Record<string, string> {
  return call.init.headers as Record<string, string>;
}

describe("signature (Standard Webhooks)", () => {
  it("matches the test vector of the specification", async () => {
    // Example of the Standard Webhooks specification and its libraries
    const signature = await signWebhook(
      "whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw",
      "msg_p5jXN8AQM9LWM0D4loKWxJek",
      1614265330,
      '{"test": 2432232314}'
    );
    expect(signature).toBe("g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=");
  });

  it("generates whsec_ secrets of 32 random bytes", () => {
    const secret = generateWebhookSecret();
    expect(secret).toMatch(/^whsec_[A-Za-z0-9+/]{43}=$/);
    expect(Buffer.from(secret.slice(6), "base64")).toHaveLength(32);
    expect(generateWebhookSecret()).not.toBe(secret);
  });

  it("signs each delivery so that a receiver can verify it with the secret", async () => {
    const acme = await seedWorkspace(t);
    const { secret } = await createEndpoint(acme);
    const eventId = await emit(acme.workspaceId);
    const delivery = await attempt((await onlyDelivery(eventId))._id);
    expect(delivery.status).toBe("succeeded");

    expect(fetchCalls).toHaveLength(1);
    const [sent] = fetchCalls;
    expect(sent.url).toBe(RECEIVER);
    expect(sent.init.method).toBe("POST");
    expect(sent.init.redirect).toBe("manual");
    const headers = headersOf(sent);
    const body = sent.init.body as string;
    expect(headers["Content-Type"]).toBe("application/json");
    expect(headers["webhook-id"]).toBe(eventId);
    expect(headers["webhook-timestamp"]).toBe(String(Math.floor(START / 1000)));
    expect(headers["webhook-signature"]).toBe(
      `v1,${expectedSignature(secret, eventId, headers["webhook-timestamp"], body)}`
    );
    expect(JSON.parse(body)).toEqual({
      object: "webhook_event",
      id: eventId,
      type: "conversation.created",
      createdAt: new Date(START).toISOString(),
      workspaceId: acme.workspaceId,
      apiVersion: "v1",
      data: { object: { object: "conversation", id: "conv_1" } },
    });
  });

  it("keeps the same id and body from one attempt to the next, with a new timestamp", async () => {
    const acme = await seedWorkspace(t);
    const { secret } = await createEndpoint(acme);
    respond = () => new Response("down", { status: 503 });
    const eventId = await emit(acme.workspaceId);
    const deliveryId = (await onlyDelivery(eventId))._id;
    await attempt(deliveryId);
    vi.setSystemTime(START + RETRY_DELAYS_MS[0]);
    await attempt(deliveryId);

    const [first, second] = fetchCalls;
    expect(second.init.body).toBe(first.init.body);
    expect(headersOf(second)["webhook-id"]).toBe(headersOf(first)["webhook-id"]);
    expect(Number(headersOf(second)["webhook-timestamp"])).toBe(
      Math.floor((START + RETRY_DELAYS_MS[0]) / 1000)
    );
    const timestamp = headersOf(second)["webhook-timestamp"];
    expect(headersOf(second)["webhook-signature"]).toBe(
      `v1,${expectedSignature(secret, eventId, timestamp, second.init.body as string)}`
    );
  });

  it("signs with both secrets for 24 hours after a rotation", async () => {
    const acme = await seedWorkspace(t);
    const { endpointId, secret: oldSecret } = await createEndpoint(acme);
    const { secret: newSecret } = await as(acme.admin).action(api.webhooks.endpoints.rotateSecret, {
      workspaceId: acme.workspaceId,
      endpointId,
    });
    expect(newSecret).not.toBe(oldSecret);

    await attempt((await onlyDelivery(await emit(acme.workspaceId)))._id);
    const during = fetchCalls[0];
    const timestamp = headersOf(during)["webhook-timestamp"];
    const body = during.init.body as string;
    const id = headersOf(during)["webhook-id"];
    expect(headersOf(during)["webhook-signature"].split(" ")).toEqual([
      `v1,${expectedSignature(newSecret, id, timestamp, body)}`,
      `v1,${expectedSignature(oldSecret, id, timestamp, body)}`,
    ]);

    vi.setSystemTime(START + PREVIOUS_SECRET_TTL_MS + 1000);
    await attempt((await onlyDelivery(await emit(acme.workspaceId)))._id);
    const after = fetchCalls[1];
    expect(headersOf(after)["webhook-signature"]).toBe(
      `v1,${expectedSignature(
        newSecret,
        headersOf(after)["webhook-id"],
        headersOf(after)["webhook-timestamp"],
        after.init.body as string
      )}`
    );
  });
});

describe("delivery and retries", () => {
  it("tries 8 times over about 45 hours, at the planned delays, then gives up", async () => {
    const acme = await seedWorkspace(t);
    const { endpointId } = await createEndpoint(acme);
    respond = () => new Response("Internal error", { status: 500 });
    const eventId = await emit(acme.workspaceId);
    const deliveryId = (await onlyDelivery(eventId))._id;
    // A passage of the dispatcher is planned at once
    expect((await scheduledPassages()).some((job) => job.scheduledTime === START)).toBe(true);

    let now = START;
    for (let index = 0; index < MAX_ATTEMPTS; index += 1) {
      vi.setSystemTime(now);
      const claims = await dispatch();
      expect(claims).toEqual([{ deliveryId, startedAt: now }]);
      await t.action(internal.webhooks.delivery.attempt, claims[0]);
      const delivery = await getDelivery(deliveryId);
      expect(delivery.attempts).toHaveLength(index + 1);
      expect(delivery.attempts[index]).toMatchObject({
        attemptedAt: now,
        statusCode: 500,
        responseBody: "Internal error",
      });
      if (index < MAX_ATTEMPTS - 1) {
        const due = now + RETRY_DELAYS_MS[index];
        expect(delivery.status).toBe("pending");
        expect(delivery.nextAttemptAt).toBe(due);
        // The passage after the attempt plans a passage by that time
        expect(await dispatch()).toEqual([]);
        expect(
          (await scheduledPassages()).some(
            (job) => job.scheduledTime > now && job.scheduledTime <= due
          )
        ).toBe(true);
        vi.setSystemTime(due - 1000);
        expect(await dispatch()).toEqual([]);
        now = due;
      } else {
        expect(delivery.status).toBe("failed");
        expect(delivery.nextAttemptAt).toBeUndefined();
      }
    }
    expect(MAX_ATTEMPTS).toBe(8);
    const hours = (now - START) / 3_600_000;
    expect(hours).toBeGreaterThan(44);
    expect(hours).toBeLessThan(46);
    expect(fetchCalls).toHaveLength(8);
    // Less than 3 days of failures: the endpoint stays enabled
    const endpoint = await t.run((ctx) => ctx.db.get(endpointId));
    expect(endpoint?.status).toBe("enabled");
    expect(endpoint?.failingSince).toBe(START);

    // Nothing more once failed
    vi.setSystemTime(now + 7 * 24 * 3_600_000);
    expect(await dispatch()).toEqual([]);
    await attempt(deliveryId);
    expect(fetchCalls).toHaveLength(8);
  });

  it("stops at once on 410 Gone, and treats redirects and timeouts as failures", async () => {
    const acme = await seedWorkspace(t);
    await createEndpoint(acme);

    respond = () => new Response(null, { status: 410 });
    const gone = await attempt((await onlyDelivery(await emit(acme.workspaceId)))._id);
    expect(gone.status).toBe("failed");
    expect(gone.attempts).toHaveLength(1);

    respond = () =>
      new Response(null, { status: 302, headers: { Location: "http://169.254.169.254/" } });
    const redirected = await attempt((await onlyDelivery(await emit(acme.workspaceId)))._id);
    expect(redirected.status).toBe("pending");
    expect(redirected.attempts[0]).toMatchObject({
      statusCode: 302,
      error: "Redirect not followed: give the final address",
    });
    // The redirect target was never called
    expect(fetchCalls.map((c) => c.url)).toEqual([RECEIVER, RECEIVER]);

    // No answer within 10 seconds
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init.signal?.addEventListener("abort", () => reject(new Error("aborted")));
          })
      )
    );
    const timedOut = sendWebhook({
      url: RECEIVER,
      eventId: "evt",
      body: "{}",
      secrets: [generateWebhookSecret()],
    });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await timedOut).toMatchObject({ error: "Timed out after 10 seconds" });
  });

  it("keeps only the first kilobyte of the response", async () => {
    const acme = await seedWorkspace(t);
    await createEndpoint(acme);
    respond = () => new Response("x".repeat(5000), { status: 200 });
    const delivery = await attempt((await onlyDelivery(await emit(acme.workspaceId)))._id);
    expect(delivery.attempts[0].responseBody).toHaveLength(1024);
    // A kilobyte of UTF-8, cut on a character
    respond = () => new Response("é".repeat(2000), { status: 200 });
    const accented = await attempt((await onlyDelivery(await emit(acme.workspaceId)))._id);
    expect(accented.attempts[0].responseBody).toBe("é".repeat(512));
    expect(truncateUtf8("aé", 2)).toBe("a");
  });

  it("counts an answer still sending its first kilobyte after 10 seconds as a timeout", async () => {
    let enqueue: (chunk: Uint8Array) => void = () => undefined;
    let fetched: () => void = () => undefined;
    const called = new Promise<void>((resolve) => {
      fetched = resolve;
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        const response = new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              enqueue = (chunk) => controller.enqueue(chunk);
            },
          }),
          { status: 200 }
        );
        fetched();
        return response;
      })
    );
    const pending = sendWebhook({
      url: RECEIVER,
      eventId: "evt",
      body: "{}",
      secrets: [generateWebhookSecret()],
    });
    // The headers are signed first
    await called;
    await vi.advanceTimersByTimeAsync(1000);
    enqueue(new TextEncoder().encode("ok so far"));
    await vi.advanceTimersByTimeAsync(9000);
    const outcome = await pending;
    expect(outcome).toMatchObject({
      statusCode: 200,
      error: "Timed out after 10 seconds",
      responseBody: "ok so far",
    });
    expect(outcome.durationMs).toBeLessThanOrEqual(10_000);
  });

  it("sends only the events an endpoint subscribed to", async () => {
    const acme = await seedWorkspace(t);
    const { endpointId: tickets } = await createEndpoint(acme, { events: ["ticket.created"] });
    const { endpointId: all } = await createEndpoint(acme, {
      url: "https://other.example.com/hook",
    });
    const conversationEvent = await emit(acme.workspaceId, "conversation.created");
    expect((await deliveriesOf(conversationEvent)).map((d) => d.endpointId)).toEqual([all]);
    const ticketEvent = await emit(acme.workspaceId, "ticket.created");
    expect((await deliveriesOf(ticketEvent)).map((d) => d.endpointId).sort()).toEqual(
      [tickets, all].sort()
    );
  });

  it("sends a stuck delivery again from the log, and only a stuck one", async () => {
    const acme = await seedWorkspace(t);
    await createEndpoint(acme);
    const eventId = await emit(acme.workspaceId);
    const delivery = await onlyDelivery(eventId);
    const resend = () =>
      as(acme.admin).mutation(api.webhooks.endpoints.resendDelivery, {
        workspaceId: acme.workspaceId,
        deliveryId: delivery._id,
      });
    // Due, waiting for its turn: refused
    await expect(resend()).rejects.toThrow(/still being attempted/);
    // Its attempt started and never reported back, and nothing took it up for 10 minutes
    await t.run((ctx) =>
      ctx.db.patch(delivery._id, { attemptStartedAt: START, nextAttemptAt: START + ATTEMPT_LEASE_MS })
    );
    vi.setSystemTime(START + ATTEMPT_LEASE_MS + STUCK_AFTER_MS);
    const resent = await resend();
    expect(resent).toMatchObject({ manual: true, status: "pending", eventId });
    expect(await getDelivery(delivery._id)).toMatchObject({
      status: "canceled",
      canceledReason: "resent",
    });
    expect((await attempt(resent.id as Id<"webhookDeliveries">)).status).toBe("succeeded");
    expect(fetchCalls).toHaveLength(1);
  });

  it("sends a past event again from the log, once, with the same id", async () => {
    const acme = await seedWorkspace(t);
    await createEndpoint(acme);
    respond = () => new Response(null, { status: 410 });
    const eventId = await emit(acme.workspaceId);
    const failed = await attempt((await onlyDelivery(eventId))._id);
    expect(failed.status).toBe("failed");

    respond = () => new Response(null, { status: 500 });
    const resent = await as(acme.admin).mutation(api.webhooks.endpoints.resendDelivery, {
      workspaceId: acme.workspaceId,
      deliveryId: failed._id,
    });
    expect(resent).toMatchObject({ manual: true, status: "pending", eventId });
    const afterResend = await attempt(resent.id as Id<"webhookDeliveries">);
    // A delivery sent again by hand has a single attempt
    expect(afterResend.status).toBe("failed");
    expect(headersOf(fetchCalls[1])["webhook-id"]).toBe(eventId);
  });
});

describe("disabling after 3 days of failures", () => {
  it("disables the endpoint, tells the owner and admins by e-mail, and stops sending", async () => {
    const acme = await seedWorkspace(t);
    await addMember(t, acme.workspaceId, "agent", "Agent Smith");
    const { endpointId } = await createEndpoint(acme);
    respond = () => new Response(null, { status: 500 });

    await attempt((await onlyDelivery(await emit(acme.workspaceId)))._id);
    expect((await t.run((ctx) => ctx.db.get(endpointId)))?.failingSince).toBe(START);

    // Still failing 3 days later
    vi.setSystemTime(START + DISABLE_AFTER_FAILING_MS - 60_000);
    await attempt((await onlyDelivery(await emit(acme.workspaceId)))._id);
    expect((await t.run((ctx) => ctx.db.get(endpointId)))?.status).toBe("enabled");
    vi.setSystemTime(START + DISABLE_AFTER_FAILING_MS);
    const pendingEvent = await emit(acme.workspaceId);
    await attempt((await onlyDelivery(await emit(acme.workspaceId)))._id);

    const endpoint = (await t.run((ctx) => ctx.db.get(endpointId)))!;
    expect(endpoint).toMatchObject({ status: "disabled", disabledReason: "failing" });
    const audit = await t.run((ctx) =>
      ctx.db
        .query("auditLogs")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", acme.workspaceId))
        .collect()
    );
    expect(audit.filter((log) => log.action === "integration.disabled")).toHaveLength(1);

    // A delivery still pending is dropped without being sent
    const callsBefore = fetchCalls.length;
    const dropped = await attempt((await onlyDelivery(pendingEvent))._id);
    expect(dropped).toMatchObject({ status: "canceled", canceledReason: "endpoint_disabled" });
    expect(fetchCalls).toHaveLength(callsBefore);
    // and a new event is not delivered at all
    expect(await deliveriesOf(await emit(acme.workspaceId))).toHaveLength(0);

    // The e-mail goes to the owner and the admin, not to the agent
    const scheduled = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
    expect(scheduled.filter((job) => job.name.includes("notifyDisabled"))).toHaveLength(1);
    process.env.RESEND_API_KEY = "re_test_dummy";
    respond = () => new Response(JSON.stringify({ id: "email_1" }), { status: 200 });
    fetchCalls = [];
    await t.action(internal.webhooks.delivery.notifyDisabled, { endpointId });
    const emails = fetchCalls.filter((c) => c.url.includes("api.resend.com"));
    const recipients = emails.map((c) => JSON.parse(c.init.body as string).to).flat();
    const owner = await t.run((ctx) => ctx.db.get(acme.owner.userId));
    const admin = await t.run((ctx) => ctx.db.get(acme.admin.userId));
    expect(recipients.sort()).toEqual([owner!.email, admin!.email].sort());
    expect(JSON.parse(emails[0].init.body as string).subject).toBe(
      'A webhook of "Acme" was disabled'
    );
    expect(JSON.parse(emails[0].init.body as string).html).toContain(RECEIVER);
    // It promises what exists: the journal, and a resend delivery by delivery
    expect(JSON.parse(emails[0].init.body as string).html).toContain("GET /v1/events");

    // Enabled again: the count starts over
    const enabled = await as(acme.admin).mutation(api.webhooks.endpoints.update, {
      workspaceId: acme.workspaceId,
      endpointId,
      enabled: true,
    });
    expect(enabled).toMatchObject({ status: "enabled", disabledReason: null, failingSince: null });
  });

  it("starts the count again after a success", async () => {
    const acme = await seedWorkspace(t);
    const { endpointId } = await createEndpoint(acme);
    respond = () => new Response(null, { status: 500 });
    await attempt((await onlyDelivery(await emit(acme.workspaceId)))._id);
    respond = () => new Response(null, { status: 204 });
    vi.setSystemTime(START + 2 * 24 * 3_600_000);
    await attempt((await onlyDelivery(await emit(acme.workspaceId)))._id);
    expect((await t.run((ctx) => ctx.db.get(endpointId)))?.failingSince).toBeUndefined();

    respond = () => new Response(null, { status: 500 });
    vi.setSystemTime(START + 4 * 24 * 3_600_000);
    await attempt((await onlyDelivery(await emit(acme.workspaceId)))._id);
    const endpoint = await t.run((ctx) => ctx.db.get(endpointId));
    expect(endpoint).toMatchObject({ status: "enabled", failingSince: START + 4 * 24 * 3_600_000 });
  });
});

describe("addresses (SSRF)", () => {
  it("accepts public https addresses only", () => {
    for (const url of [
      "https://hooks.example.com/answel",
      "https://example.com:443/hook?x=1",
      "https://[2606:4700:4700::1111]/hook",
      "https://93.184.216.34/hook",
    ]) {
      expect(isAllowedWebhookUrl(url), url).toBe(true);
    }
    for (const url of [
      "http://hooks.example.com/answel",
      "ftp://example.com/",
      "https://localhost/hook",
      "https://app.localhost/hook",
      "https://127.0.0.1/hook",
      "https://127.1/hook",
      "https://0x7f.1/hook",
      "https://2130706433/hook",
      "https://10.0.0.8/hook",
      "https://172.20.1.1/hook",
      "https://192.168.1.10/hook",
      "https://100.64.0.1/hook",
      "https://169.254.169.254/latest/meta-data",
      "https://0.0.0.0/hook",
      "https://[::1]/hook",
      "https://[::ffff:127.0.0.1]/hook",
      "https://[fd00::1]/hook",
      "https://[fe80::1]/hook",
      "https://[2002:7f00:1::]/hook",
      "https://metadata.google.internal/hook",
      "https://printer.local/hook",
      "https://intranet/hook",
      "https://user:secret@example.com/hook",
      // Other ports: an admin interface or a service that is not meant to receive webhooks
      "https://example.com:8443/hook",
      "https://example.com:22/hook",
      "not a url",
    ]) {
      expect(isAllowedWebhookUrl(url), url).toBe(false);
    }
  });

  it("refuses a private address when subscribing, from the app and from the API", async () => {
    const acme = await seedWorkspace(t);
    await expect(
      as(acme.admin).action(api.webhooks.endpoints.create, {
        workspaceId: acme.workspaceId,
        url: "https://169.254.169.254/latest",
        events: ["*"],
      })
    ).rejects.toThrow(/public host/);
    const response = await call(t, acme.writeKey, "POST", "/v1/webhook-endpoints", {
      body: { url: "http://hooks.example.com/answel", events: ["*"] },
    });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("invalid_parameter");
    expect(await t.run((ctx) => ctx.db.query("webhookEndpoints").collect())).toHaveLength(0);
  });

  it("checks the address again at each attempt, before any request", async () => {
    const acme = await seedWorkspace(t);
    const { endpointId } = await createEndpoint(acme);
    const eventId = await emit(acme.workspaceId);
    // An address that slipped in some other way is still never called
    await t.run((ctx) => ctx.db.patch(endpointId, { url: "https://10.1.2.3/hook" }));
    const delivery = await attempt((await onlyDelivery(eventId))._id);
    expect(fetchCalls).toHaveLength(0);
    expect(delivery.attempts[0].error).toBe(
      "Address refused: https on port 443 of a public host only"
    );
  });
  it("refuses at each attempt a name that resolves to a private address (#267)", async () => {
    const acme = await seedWorkspace(t);
    const { endpointId } = await createEndpoint(acme);
    const eventId = await emit(acme.workspaceId);
    // The receiver's name now points to the cloud metadata service
    setHostResolverForTests(async () => ["169.254.169.254"]);
    const delivery = await attempt((await onlyDelivery(eventId))._id);
    expect(fetchCalls).toHaveLength(0);
    expect(delivery.attempts[0].error).toBe(
      "Address refused: the host name points to a private, local or reserved network address"
    );
    expect(await t.run((ctx) => ctx.db.get(endpointId))).toMatchObject({ status: "enabled" });
  });
});

describe("workspace boundary", () => {
  it("delivers an event only to its workspace's endpoints", async () => {
    const acme = await seedWorkspace(t, "Acme");
    const globex = await seedWorkspace(t, "Globex");
    const { endpointId: acmeEndpoint } = await createEndpoint(acme);
    await createEndpoint(globex, { url: "https://globex.example.com/hook" });
    const eventId = await emit(acme.workspaceId);
    expect((await deliveriesOf(eventId)).map((d) => d.endpointId)).toEqual([acmeEndpoint]);
  });

  it("hides another workspace's endpoints, deliveries and events", async () => {
    const acme = await seedWorkspace(t, "Acme");
    const globex = await seedWorkspace(t, "Globex");
    const { endpointId } = await createEndpoint(acme);
    const eventId = await emit(acme.workspaceId);
    const delivery = await attempt((await onlyDelivery(eventId))._id);

    for (const path of [
      `/v1/webhook-endpoints/${endpointId}`,
      `/v1/webhook-endpoints/${endpointId}/deliveries`,
      `/v1/events/${eventId}`,
    ]) {
      expect((await call(t, globex.readKey, "GET", path)).status, path).toBe(404);
    }
    const retry = await call(
      t,
      globex.writeKey,
      "POST",
      `/v1/webhook-endpoints/${endpointId}/deliveries/${delivery._id}/retry`
    );
    expect(retry.status).toBe(404);
    expect((await call(t, globex.writeKey, "DELETE", `/v1/webhook-endpoints/${endpointId}`)).status).toBe(404);
    expect((await call(t, globex.readKey, "GET", "/v1/webhook-endpoints")).body.data).toEqual([]);
    expect((await call(t, globex.readKey, "GET", "/v1/events")).body.data).toEqual([]);

    // In the app, a member of Globex cannot read Acme's endpoints or log
    await expect(
      as(globex.admin).query(api.webhooks.endpoints.list, { workspaceId: acme.workspaceId })
    ).rejects.toThrow();
    await expect(
      as(globex.admin).mutation(api.webhooks.endpoints.sendTest, {
        workspaceId: globex.workspaceId,
        endpointId,
      })
    ).rejects.toThrow(/not found/i);
  });

  it("keeps the endpoints to members with the integrations permission", async () => {
    const acme = await seedWorkspace(t);
    const agent = await addMember(t, acme.workspaceId, "agent");
    expect(await as(agent).query(api.webhooks.endpoints.list, { workspaceId: acme.workspaceId })).toBeNull();
    await expect(
      as(agent).action(api.webhooks.endpoints.create, {
        workspaceId: acme.workspaceId,
        url: RECEIVER,
        events: ["*"],
      })
    ).rejects.toThrow();
  });
});

describe("read-only workspace", () => {
  it("records the events but delivers nothing", async () => {
    const acme = await seedWorkspace(t);
    const { endpointId } = await createEndpoint(acme);
    const pendingEvent = await emit(acme.workspaceId);
    const restore = await makeReadOnly(t, acme.workspaceId);
    try {
      const eventId = await emit(acme.workspaceId);
      expect(await t.run((ctx) => ctx.db.get(eventId))).not.toBeNull();
      expect(await deliveriesOf(eventId)).toHaveLength(0);

      // A delivery scheduled before is dropped at its attempt
      const dropped = await attempt((await onlyDelivery(pendingEvent))._id);
      expect(dropped).toMatchObject({ status: "canceled", canceledReason: "workspace_read_only" });
      expect(fetchCalls).toHaveLength(0);

      // No test either, from the app or the API
      await expect(
        as(acme.admin).mutation(api.webhooks.endpoints.sendTest, {
          workspaceId: acme.workspaceId,
          endpointId,
        })
      ).rejects.toThrow(/read-only/);
      const test = await call(t, acme.writeKey, "POST", `/v1/webhook-endpoints/${endpointId}/test`);
      expect(test.status).toBe(403);
      expect(test.body.error.code).toBe("workspace_read_only");
      // The journal stays readable
      expect((await call(t, acme.readKey, "GET", "/v1/events")).status).toBe(200);
    } finally {
      restore();
    }
  });
});

describe("retention", () => {
  it("purges events and deliveries older than 30 days", async () => {
    const acme = await seedWorkspace(t);
    const { endpointId } = await createEndpoint(acme);
    const oldEvent = await emit(acme.workspaceId);
    vi.setSystemTime(START + RETENTION_MS - 3_600_000);
    const recentEvent = await emit(acme.workspaceId);
    vi.setSystemTime(START + RETENTION_MS + 60_000);
    await t.mutation(internal.webhooks.delivery.purgeExpired, {});

    expect(await t.run((ctx) => ctx.db.get(oldEvent))).toBeNull();
    expect(await deliveriesOf(oldEvent)).toHaveLength(0);
    expect(await t.run((ctx) => ctx.db.get(recentEvent))).not.toBeNull();
    expect(await deliveriesOf(recentEvent)).toHaveLength(1);
    expect(await t.run((ctx) => ctx.db.get(endpointId))).not.toBeNull();
  });

  it("erases the events carrying a contact's data with the contact, and keeps contact.deleted", async () => {
    const acme = await seedWorkspace(t);
    const created = await call(t, acme.writeKey, "POST", "/v1/contacts", {
      body: { email: "ada@example.com", name: "Ada" },
    });
    const contactId = created.body.id as Id<"visitors">;
    const other = await insertContact(t, acme.workspaceId, { email: "bob@example.com" });
    await t.run((ctx) =>
      emitWebhookEvent(ctx, {
        workspaceId: acme.workspaceId,
        type: "contact.identified",
        data: { object: { object: "contact", id: other } },
        contactId: other,
      })
    );

    expect((await call(t, acme.writeKey, "DELETE", `/v1/contacts/${contactId}`)).status).toBe(202);
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    const events = await t.run((ctx) => ctx.db.query("webhookEvents").collect());
    expect(events.map((event) => [event.type, event.contactId ?? null])).toEqual([
      ["contact.identified", other],
      ["contact.deleted", null],
    ]);
    expect(JSON.parse(events[1].data)).toEqual({
      object: { object: "contact", id: contactId, deleted: true },
    });
  });
});

describe("subscription by the API", () => {
  it("creates, reads, changes, tests, rotates and deletes an endpoint", async () => {
    const acme = await seedWorkspace(t);
    const created = await call(t, acme.writeKey, "POST", "/v1/webhook-endpoints", {
      body: { url: RECEIVER, description: "CRM", events: ["ticket.created", "message.received"] },
    });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      object: "webhook_endpoint",
      url: RECEIVER,
      description: "CRM",
      events: ["message.received", "ticket.created"],
      status: "enabled",
    });
    expect(created.body.secret).toMatch(/^whsec_/);
    const endpointId = created.body.id;

    const read = await call(t, acme.readKey, "GET", `/v1/webhook-endpoints/${endpointId}`);
    expect(read.body.secret).toBeUndefined();
    const list = await call(t, acme.readKey, "GET", "/v1/webhook-endpoints");
    expect(list.body.data.map((e: { id: string }) => e.id)).toEqual([endpointId]);

    const disabled = await call(t, acme.writeKey, "PATCH", `/v1/webhook-endpoints/${endpointId}`, {
      body: { status: "disabled", events: ["*"], description: null },
    });
    expect(disabled.body).toMatchObject({
      status: "disabled",
      disabledReason: "manual",
      events: ["*"],
      description: null,
    });

    // A test reaches even a disabled endpoint
    const test = await call(t, acme.writeKey, "POST", `/v1/webhook-endpoints/${endpointId}/test`);
    expect(test.status).toBe(202);
    expect(test.body).toMatchObject({ object: "webhook_event", type: "webhook.test" });
    const testDelivery = await attempt((await onlyDelivery(test.body.id))._id);
    expect(testDelivery.status).toBe("succeeded");
    const deliveries = await call(
      t,
      acme.readKey,
      "GET",
      `/v1/webhook-endpoints/${endpointId}/deliveries?status=succeeded&eventType=webhook.test`
    );
    expect(deliveries.body.data).toHaveLength(1);
    expect(deliveries.body.data[0]).toMatchObject({ eventType: "webhook.test", status: "succeeded" });

    const rotated = await call(
      t,
      acme.writeKey,
      "POST",
      `/v1/webhook-endpoints/${endpointId}/rotate-secret`
    );
    expect(rotated.status).toBe(200);
    expect(rotated.body.secret).toMatch(/^whsec_/);
    expect(rotated.body.secret).not.toBe(created.body.secret);
    expect(rotated.body.previousSecretExpiresAt).toBe(
      new Date(START + PREVIOUS_SECRET_TTL_MS).toISOString()
    );

    const removed = await call(t, acme.writeKey, "DELETE", `/v1/webhook-endpoints/${endpointId}`);
    expect(removed.body).toEqual({ object: "webhook_endpoint", id: endpointId, deleted: true });
    expect((await call(t, acme.readKey, "GET", `/v1/webhook-endpoints/${endpointId}`)).status).toBe(404);
  });

  it("never keeps a secret in a stored response", async () => {
    const acme = await seedWorkspace(t);
    const headers = { "Idempotency-Key": "create-crm-hook" };
    const first = await call(t, acme.writeKey, "POST", "/v1/webhook-endpoints", {
      body: { url: RECEIVER, events: ["*"] },
      headers,
    });
    expect(first.status).toBe(201);
    // The creation is not idempotent: nothing is stored, a second call creates again
    const stored = await t.run((ctx) => ctx.db.query("apiIdempotencyKeys").collect());
    expect(JSON.stringify(stored)).not.toContain("whsec_");
    const second = await call(t, acme.writeKey, "POST", "/v1/webhook-endpoints", {
      body: { url: RECEIVER, events: ["*"] },
      headers,
    });
    expect(second.status).toBe(201);
    expect(second.body.id).not.toBe(first.body.id);
    const openapi = await call(t, acme.readKey, "GET", "/v1/openapi.json");
    const operation = openapi.body.paths["/v1/webhook-endpoints"].post;
    expect(JSON.stringify(operation.parameters ?? [])).not.toContain("Idempotency-Key");
  });

  it("refuses unknown events and more than 10 endpoints", async () => {
    const acme = await seedWorkspace(t);
    const unknown = await call(t, acme.writeKey, "POST", "/v1/webhook-endpoints", {
      body: { url: RECEIVER, events: ["contact.created"] },
    });
    expect(unknown.status).toBe(400);
    const test = await call(t, acme.writeKey, "POST", "/v1/webhook-endpoints", {
      body: { url: RECEIVER, events: ["webhook.test"] },
    });
    expect(test.status).toBe(400);
    for (let index = 0; index < 10; index += 1) {
      const response = await call(t, acme.writeKey, "POST", "/v1/webhook-endpoints", {
        body: { url: `${RECEIVER}/${index}`, events: ["*"] },
      });
      expect(response.status).toBe(201);
    }
    const eleventh = await call(t, acme.writeKey, "POST", "/v1/webhook-endpoints", {
      body: { url: `${RECEIVER}/10`, events: ["*"] },
    });
    expect(eleventh.status).toBe(409);
  });

  it("lists the journal newest first, by type and after a date", async () => {
    const acme = await seedWorkspace(t);
    const first = await emit(acme.workspaceId, "conversation.created");
    vi.setSystemTime(START + 1000);
    const second = await emit(acme.workspaceId, "ticket.created");
    vi.setSystemTime(START + 2000);
    const third = await emit(acme.workspaceId, "conversation.created");

    const all = await call(t, acme.readKey, "GET", "/v1/events");
    expect(all.body.data.map((e: { id: string }) => e.id)).toEqual([third, second, first]);
    const byType = await call(t, acme.readKey, "GET", "/v1/events?type=conversation.created");
    expect(byType.body.data.map((e: { id: string }) => e.id)).toEqual([third, first]);
    const after = await call(
      t,
      acme.readKey,
      "GET",
      `/v1/events?createdAfter=${encodeURIComponent(new Date(START).toISOString())}`
    );
    expect(after.body.data.map((e: { id: string }) => e.id)).toEqual([third, second]);
    const one = await call(t, acme.readKey, "GET", `/v1/events/${second}`);
    expect(one.body).toMatchObject({ id: second, type: "ticket.created", apiVersion: "v1" });
    // The description tells to read the last minute again and skip what was seen
    const openapi = await call(t, acme.readKey, "GET", "/v1/openapi.json");
    expect(openapi.body.paths["/v1/events"].get.description).toContain("60 seconds before");
  });
});

describe("dispatcher", () => {
  async function workspaceWithEvents(name: string, count: number): Promise<Workspace> {
    const workspace = await seedWorkspace(t, name);
    await createEndpoint(workspace);
    for (let index = 0; index < count; index += 1) {
      await emit(workspace.workspaceId);
    }
    return workspace;
  }

  async function running() {
    return (await t.run((ctx) => ctx.db.query("webhookDeliveries").collect())).filter(
      (delivery) => delivery.status === "pending" && delivery.attemptStartedAt !== undefined
    );
  }

  it("runs 10 attempts at most at once, 3 for one workspace, and the rest as places free up", async () => {
    for (const name of ["A", "B", "C", "D", "E"]) {
      await workspaceWithEvents(name, 3);
    }
    const first = await dispatch();
    expect(first).toHaveLength(MAX_CONCURRENT_ATTEMPTS);
    // No place left
    expect(await dispatch()).toEqual([]);
    const perWorkspace = new Map<string, number>();
    for (const delivery of await running()) {
      perWorkspace.set(delivery.workspaceId, (perWorkspace.get(delivery.workspaceId) ?? 0) + 1);
    }
    expect(Math.max(...perWorkspace.values())).toBeLessThanOrEqual(
      MAX_CONCURRENT_ATTEMPTS_PER_WORKSPACE
    );

    // Two attempts end: two places
    for (const claim of first.slice(0, 2)) {
      await t.action(internal.webhooks.delivery.attempt, claim);
    }
    expect(await dispatch()).toHaveLength(2);

    // Every event goes out in the end
    for (let rounds = 0; rounds < 10; rounds += 1) {
      const now = await running();
      if (now.length === 0) break;
      expect(now.length).toBeLessThanOrEqual(MAX_CONCURRENT_ATTEMPTS);
      for (const delivery of now) {
        await t.action(internal.webhooks.delivery.attempt, {
          deliveryId: delivery._id,
          startedAt: delivery.attemptStartedAt!,
        });
      }
      await dispatch();
    }
    expect(fetchCalls).toHaveLength(15);
  });

  it("keeps a workspace with a long queue to 3 attempts at once", async () => {
    await workspaceWithEvents("Acme", 6);
    const claims = await dispatch();
    expect(claims).toHaveLength(MAX_CONCURRENT_ATTEMPTS_PER_WORKSPACE);
    expect(await dispatch()).toEqual([]);
    await t.action(internal.webhooks.delivery.attempt, claims[0]);
    expect(await dispatch()).toHaveLength(1);
  });

  it("records an attempt that never reported back, then goes on with the next one", async () => {
    const acme = await seedWorkspace(t);
    const { endpointId } = await createEndpoint(acme);
    const deliveryId = (await onlyDelivery(await emit(acme.workspaceId)))._id;
    const [claim] = await dispatch();
    expect(claim).toEqual({ deliveryId, startedAt: START });
    // The end of its lease is planned, once
    await dispatch();
    expect(
      (await scheduledPassages()).filter((job) => job.scheduledTime === START + ATTEMPT_LEASE_MS)
    ).toHaveLength(1);

    // Its action failed before writing anything; the lease runs out
    vi.setSystemTime(START + ATTEMPT_LEASE_MS);
    expect(await dispatch()).toEqual([]);
    const lost = await getDelivery(deliveryId);
    expect(lost).toMatchObject({
      status: "pending",
      nextAttemptAt: START + ATTEMPT_LEASE_MS + RETRY_DELAYS_MS[0],
      attempts: [
        {
          attemptedAt: START,
          durationMs: ATTEMPT_LEASE_MS,
          error: "The attempt did not report back: counted as failed",
        },
      ],
    });
    expect(lost.attemptStartedAt).toBeUndefined();
    // Our failure, not the endpoint's
    expect((await t.run((ctx) => ctx.db.get(endpointId)))?.failingSince).toBeUndefined();
    // The lost action, should it ever run, changes nothing
    await t.action(internal.webhooks.delivery.attempt, claim);
    expect(fetchCalls).toHaveLength(0);

    vi.setSystemTime(START + ATTEMPT_LEASE_MS + RETRY_DELAYS_MS[0]);
    const [next] = await dispatch();
    await t.action(internal.webhooks.delivery.attempt, next);
    expect((await getDelivery(deliveryId)).status).toBe("succeeded");
    expect(fetchCalls).toHaveLength(1);
  });
});

describe("queue of an endpoint", () => {
  it("takes no more events for an endpoint with 1,000 pending deliveries, until it has room", async () => {
    const acme = await seedWorkspace(t);
    const { endpointId } = await createEndpoint(acme);
    respond = () => new Response(null, { status: 500 });
    const eventId = await emit(acme.workspaceId);
    const firstId = (await onlyDelivery(eventId))._id;
    const backlog = await t.run(async (ctx) => {
      const ids: Id<"webhookDeliveries">[] = [];
      for (let index = 0; index < MAX_PENDING_DELIVERIES_PER_ENDPOINT - 1; index += 1) {
        ids.push(
          await ctx.db.insert("webhookDeliveries", {
            workspaceId: acme.workspaceId,
            endpointId,
            eventId,
            eventType: "conversation.created",
            status: "pending",
            attempts: [],
            nextAttemptAt: START + 3_600_000,
            lane: laneOf(acme.workspaceId),
            createdAt: START,
            updatedAt: START,
          })
        );
      }
      return ids;
    });
    vi.setSystemTime(START + 1000);

    // A failed attempt has the queue counted
    await attempt(firstId);
    const scheduled = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
    expect(scheduled.filter((job) => job.name.includes("checkBacklog"))).toHaveLength(1);
    await t.mutation(internal.webhooks.dispatcher.checkBacklog, { endpointId });
    expect((await t.run((ctx) => ctx.db.get(endpointId)))?.queueFullSince).toBe(START + 1000);

    // The next events are noted in the log, not queued; a test still goes out
    const dropped = await emit(acme.workspaceId);
    expect(await onlyDelivery(dropped)).toMatchObject({
      status: "canceled",
      canceledReason: "queue_full",
    });
    const testEvent = await as(acme.admin).mutation(api.webhooks.endpoints.sendTest, {
      workspaceId: acme.workspaceId,
      endpointId,
    });
    expect((await onlyDelivery(testEvent)).status).toBe("pending");

    // Counted again every minute while full; the queue empties
    await t.run(async (ctx) => {
      for (const id of backlog) {
        await ctx.db.patch(id, { status: "failed", nextAttemptAt: undefined });
      }
    });
    vi.setSystemTime(START + 1000 + BACKLOG_CHECK_INTERVAL_MS);
    await t.mutation(internal.webhooks.dispatcher.checkBacklog, { endpointId });
    expect((await t.run((ctx) => ctx.db.get(endpointId)))?.queueFullSince).toBeUndefined();
    expect((await onlyDelivery(await emit(acme.workspaceId))).status).toBe("pending");
  });
});

describe("read limits", () => {
  it("purges in lots small enough for one mutation, and goes on right after", async () => {
    const acme = await seedWorkspace(t);
    await t.run(async (ctx) => {
      for (let index = 0; index < 150; index += 1) {
        await ctx.db.insert("webhookEvents", {
          workspaceId: acme.workspaceId,
          type: "conversation.created",
          data: "{}",
          createdAt: START,
        });
      }
    });
    vi.setSystemTime(START + RETENTION_MS + 60_000);
    await t.mutation(internal.webhooks.delivery.purgeExpired, {});
    expect(await t.run((ctx) => ctx.db.query("webhookEvents").collect())).toHaveLength(50);
    const scheduled = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
    expect(scheduled.filter((job) => job.name.includes("purgeExpired"))).toHaveLength(1);
  });

  it("erases a contact's events 66 at most per mutation", async () => {
    const acme = await seedWorkspace(t);
    const contactId = await insertContact(t, acme.workspaceId, { email: "ada@example.com" });
    await t.run(async (ctx) => {
      for (let index = 0; index < 70; index += 1) {
        await ctx.db.insert("webhookEvents", {
          workspaceId: acme.workspaceId,
          type: "contact.identified",
          data: "{}",
          contactId,
          createdAt: START,
        });
      }
    });
    expect((await call(t, acme.writeKey, "DELETE", `/v1/contacts/${contactId}`)).status).toBe(202);
    const job = (await t.run((ctx) => ctx.db.query("dataDeletionJobs").first()))!;
    const left = async () =>
      (
        await t.run((ctx) =>
          ctx.db
            .query("webhookEvents")
            .withIndex("by_contact_id", (q) => q.eq("contactId", contactId))
            .collect()
        )
      ).length;
    await t.mutation(internal.dataDeletion.runJob, { jobId: job._id });
    expect(await left()).toBeGreaterThanOrEqual(4);
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await left()).toBe(0);
  });

  it("keeps an event to 64 KB: beyond, the ids of its object only", async () => {
    const acme = await seedWorkspace(t);
    const eventId = await t.run((ctx) =>
      emitWebhookEvent(ctx, {
        workspaceId: acme.workspaceId,
        type: "message.received",
        data: {
          object: { object: "message", id: "msg_1", content: "x".repeat(70 * 1024) },
          conversation: { object: "conversation", id: "conv_1" },
        },
      })
    );
    const event = (await t.run((ctx) => ctx.db.get(eventId!)))!;
    expect(JSON.parse(event.data)).toEqual({
      object: { object: "message", id: "msg_1" },
      truncated: true,
    });
  });
});
