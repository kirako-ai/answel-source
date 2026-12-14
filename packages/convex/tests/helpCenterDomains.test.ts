import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { nextPollDelay, POLL_WINDOW_MS } from "../convex/helpCenterDomains";
import { validateCustomHostname } from "../convex/lib/customHostname";
import { startDataDeletion } from "../convex/dataDeletion";

/** Custom domains of the public help center (#190), against a fake Cloudflare API. */

type FakeHostname = {
  id: string;
  hostname: string;
  status: string;
  sslStatus: string;
};

const cf = {
  hostnames: new Map<string, FakeHostname>(),
  requests: [] as Array<{ method: string; path: string; body: Record<string, any> | null }>,
  authorizations: [] as string[],
  // Status applied by the next GET requests
  nextStatus: null as { status: string; sslStatus: string } | null,
  failNextCreate: null as { status: number; code: number; message: string } | null,
  counter: 0,
};

function cfJson(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function cfResult(host: FakeHostname) {
  return {
    success: true,
    errors: [],
    result: {
      id: host.id,
      hostname: host.hostname,
      status: host.status,
      ssl: {
        status: host.sslStatus,
        method: "http",
        type: "dv",
        validation_records: [
          { txt_name: `_acme-challenge.${host.hostname}`, txt_value: `acme-${host.id}` },
        ],
      },
      ownership_verification: {
        type: "txt",
        name: `_cf-custom-hostname.${host.hostname}`,
        value: `owner-${host.id}`,
      },
      verification_errors: host.status === "active" ? [] : ["custom hostname does not CNAME to this zone."],
    },
  };
}

/** Fake of the Cloudflare API v4 custom hostnames endpoints, behind the global fetch. */
async function fakeCloudflare(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const request = input instanceof Request ? input : new Request(input, init);
  const url = new URL(request.url);
  if (url.hostname !== "api.cloudflare.com") {
    return new Response("unexpected request", { status: 500 });
  }
  cf.authorizations.push(request.headers.get("authorization") ?? "");
  const text = await request.text();
  const body = text ? JSON.parse(text) : null;
  cf.requests.push({ method: request.method, path: url.pathname, body });

  const base = "/client/v4/zones/zone-test/custom_hostnames";
  if (request.method === "POST" && url.pathname === base) {
    if (cf.failNextCreate) {
      const failure = cf.failNextCreate;
      cf.failNextCreate = null;
      return cfJson(
        { success: false, errors: [{ code: failure.code, message: failure.message }] },
        failure.status
      );
    }
    cf.counter += 1;
    const host: FakeHostname = {
      id: `cf_${cf.counter}`,
      hostname: body.hostname,
      status: "pending",
      sslStatus: "initializing",
    };
    cf.hostnames.set(host.id, host);
    return cfJson(cfResult(host));
  }
  const id = url.pathname.startsWith(`${base}/`) ? url.pathname.slice(base.length + 1) : null;
  const host = id ? cf.hostnames.get(id) : undefined;
  if (!host) {
    return cfJson({ success: false, errors: [{ code: 1436, message: "Not found" }] }, 404);
  }
  if (request.method === "GET") {
    if (cf.nextStatus) {
      host.status = cf.nextStatus.status;
      host.sslStatus = cf.nextStatus.sslStatus;
    }
    return cfJson(cfResult(host));
  }
  if (request.method === "DELETE") {
    cf.hostnames.delete(host.id);
    return cfJson({ success: true, errors: [], result: { id: host.id } });
  }
  return cfJson({ success: false, errors: [] }, 405);
}

const modules = import.meta.glob("../convex/**/*.ts");
const ENV_KEYS = ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ZONE_ID", "HELP_CENTER_CNAME_TARGET"] as const;
const previousEnv: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>> = {};

let t: ReturnType<typeof convexTest>;

beforeEach(() => {
  for (const key of ENV_KEYS) {
    previousEnv[key] = process.env[key];
  }
  process.env.CLOUDFLARE_API_TOKEN = "cf-test-token-dummy";
  process.env.CLOUDFLARE_ZONE_ID = "zone-test";
  process.env.HELP_CENTER_CNAME_TARGET = "customers.answel.com";
  cf.hostnames.clear();
  cf.requests.length = 0;
  cf.authorizations.length = 0;
  cf.nextStatus = null;
  cf.failNextCreate = null;
  cf.counter = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(fakeCloudflare);
  vi.useFakeTimers();
  t = convexTest(schema, modules);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  for (const key of ENV_KEYS) {
    if (previousEnv[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = previousEnv[key];
    }
  }
});

type Seed = {
  workspaceId: Id<"workspaces">;
  userId: Id<"users">;
  sessionId: Id<"authSessions">;
};

async function seed(
  options: { slug?: string; role?: "admin" | "agent" } = {}
): Promise<Seed> {
  const { slug = "acme", role = "admin" } = options;
  return await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", {
      name: "Acme",
      createdAt: now,
      helpCenterSlug: slug,
    });
    const userId = await ctx.db.insert("users", {
      email: `${role}@${slug}.test`,
      workspaceId,
      role,
      createdAt: now,
    });
    await ctx.db.insert("workspaceMembers", { userId, workspaceId, role, createdAt: now });
    const sessionId = await ctx.db.insert("authSessions", {
      userId,
      expirationTime: now + 365 * 24 * 3_600_000,
    });
    return { workspaceId, userId, sessionId };
  });
}

function as(s: Seed) {
  return t.withIdentity({ subject: `${s.userId}|${s.sessionId}` });
}

async function settings(s: Seed) {
  return await as(s).query(api.helpCenterDomains.getSettings, { workspaceId: s.workspaceId });
}

describe("validateCustomHostname", () => {
  it("accepts subdomains, lowercased, and tolerates a pasted URL", () => {
    expect(validateCustomHostname("Help.Client.com")).toEqual({
      valid: true,
      hostname: "help.client.com",
    });
    expect(validateCustomHostname(" https://docs.client.co.uk/ ")).toEqual({
      valid: true,
      hostname: "docs.client.co.uk",
    });
    expect(validateCustomHostname("help.xn--bcher-kva.de")).toMatchObject({ valid: true });
  });

  it("refuses apex domains, answel domains and invalid names", () => {
    const reasons = (input: string) => {
      const result = validateCustomHostname(input, { cnameTarget: "customers.answel.com" });
      return result.valid ? null : result.reason;
    };
    expect(reasons("client.com")).toContain("subdomain");
    expect(reasons("client.co.uk")).toContain("subdomain");
    expect(reasons("help.answel.com")).toContain("your own");
    expect(reasons("answel.com")).toContain("your own");
    expect(reasons("customers.answel.com")).toContain("your own");
    expect(reasons("help.bücher.de")).toContain("punycode");
    expect(reasons("help_desk.client.com")).toContain("valid domain");
    expect(reasons("-help.client.com")).toContain("valid domain");
    expect(reasons("*.client.com")).toContain("valid domain");
    expect(reasons("10.0.0.1")).toContain("valid domain");
    expect(reasons("")).toContain("Enter a domain");
  });
});

describe("custom domain lifecycle", () => {
  it("adds a domain, shows its DNS records and sends the token only to Cloudflare", async () => {
    const s = await seed();
    const id = await as(s).action(api.helpCenterDomains.addDomain, {
      workspaceId: s.workspaceId,
      hostname: "Help.Client.com",
    });

    expect(cf.requests[0]).toMatchObject({
      method: "POST",
      path: "/client/v4/zones/zone-test/custom_hostnames",
      body: { hostname: "help.client.com", ssl: { method: "http", type: "dv" } },
    });
    expect(cf.authorizations).toEqual(["Bearer cf-test-token-dummy"]);

    const current = await settings(s);
    expect(current.configured).toBe(true);
    expect(current.cnameTarget).toBe("customers.answel.com");
    expect(current.domain).toMatchObject({
      _id: id,
      hostname: "help.client.com",
      state: "pending",
      status: "pending",
      sslStatus: "initializing",
    });
    expect(current.domain!.records).toEqual([
      { purpose: "routing", type: "CNAME", name: "help.client.com", value: "customers.answel.com" },
      {
        purpose: "ownership",
        type: "TXT",
        name: "_cf-custom-hostname.help.client.com",
        value: "owner-cf_1",
      },
      {
        purpose: "certificate",
        type: "TXT",
        name: "_acme-challenge.help.client.com",
        value: "acme-cf_1",
      },
    ]);
    expect(JSON.stringify(current)).not.toContain("cf-test-token-dummy");

    // Not served before Cloudflare reports it active
    expect(await t.query(api.helpCenterDomains.resolveHostname, { hostname: "help.client.com" })).toBeNull();
    expect(await t.query(api.helpCenterDomains.getActiveDomain, { helpCenterSlug: "acme" })).toBeNull();
  });

  it("checks the status on demand and serves the domain once active", async () => {
    const s = await seed();
    const domainId = await as(s).action(api.helpCenterDomains.addDomain, {
      workspaceId: s.workspaceId,
      hostname: "help.client.com",
    });

    cf.nextStatus = { status: "active", sslStatus: "pending_validation" };
    expect(
      await as(s).action(api.helpCenterDomains.checkDomain, { workspaceId: s.workspaceId, domainId })
    ).toBe("pending");

    cf.nextStatus = { status: "active", sslStatus: "active" };
    expect(
      await as(s).action(api.helpCenterDomains.checkDomain, { workspaceId: s.workspaceId, domainId })
    ).toBe("active");

    const current = await settings(s);
    expect(current.domain).toMatchObject({ state: "active", verificationErrors: [] });
    expect(
      await t.query(api.helpCenterDomains.resolveHostname, { hostname: "HELP.client.com" })
    ).toEqual({ helpCenterSlug: "acme" });
    expect(
      await t.query(api.helpCenterDomains.getActiveDomain, { helpCenterSlug: "Acme" })
    ).toEqual({ hostname: "help.client.com" });
    expect(await t.query(api.helpCenterDomains.resolveHostname, { hostname: "other.client.com" })).toBeNull();
  });

  it("polls a pending domain with a growing delay until it is active", async () => {
    const s = await seed();
    await as(s).action(api.helpCenterDomains.addDomain, {
      workspaceId: s.workspaceId,
      hostname: "help.client.com",
    });
    const gets = () => cf.requests.filter((request) => request.method === "GET").length;

    // First automatic check after one minute, still pending
    await vi.advanceTimersByTimeAsync(60_000);
    await t.finishInProgressScheduledFunctions();
    expect(gets()).toBe(1);
    expect((await settings(s)).domain!.state).toBe("pending");

    // Next one two minutes later: Cloudflare now reports it active, polling stops
    cf.nextStatus = { status: "active", sslStatus: "active" };
    await vi.advanceTimersByTimeAsync(2 * 60_000);
    await t.finishInProgressScheduledFunctions();
    expect(gets()).toBe(2);
    expect((await settings(s)).domain!.state).toBe("active");

    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(gets()).toBe(2);
  });

  it("stops polling after 48 hours and marks failed certificates", async () => {
    expect(nextPollDelay(0)).toBe(60_000);
    expect(nextPollDelay(3)).toBe(8 * 60_000);
    expect(nextPollDelay(20)).toBe(60 * 60_000);

    const s = await seed();
    await as(s).action(api.helpCenterDomains.addDomain, {
      workspaceId: s.workspaceId,
      hostname: "help.client.com",
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const gets = cf.requests.filter((request) => request.method === "GET").length;
    // 1+2+4+8+16+32 minutes, then hourly checks until 48 h after the domain was added
    expect(gets).toBeGreaterThan(40);
    expect(gets).toBeLessThan(55);
    const current = await settings(s);
    expect(current.domain!.checksUntil - current.domain!.createdAt).toBe(POLL_WINDOW_MS);

    cf.nextStatus = { status: "pending", sslStatus: "validation_timed_out" };
    expect(
      await as(s).action(api.helpCenterDomains.checkDomain, {
        workspaceId: s.workspaceId,
        domainId: current.domain!._id,
      })
    ).toBe("failed");
  });

  it("removes the domain from Cloudflare and stops serving it", async () => {
    const s = await seed();
    const domainId = await as(s).action(api.helpCenterDomains.addDomain, {
      workspaceId: s.workspaceId,
      hostname: "help.client.com",
    });
    await as(s).action(api.helpCenterDomains.removeDomain, { workspaceId: s.workspaceId, domainId });

    expect(cf.requests.at(-1)).toMatchObject({
      method: "DELETE",
      path: "/client/v4/zones/zone-test/custom_hostnames/cf_1",
    });
    expect(cf.hostnames.size).toBe(0);
    expect((await settings(s)).domain).toBeNull();

    // The pending automatic check finds nothing and stops
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(cf.requests.filter((request) => request.method === "GET")).toEqual([]);

    // The hostname can be added again
    await as(s).action(api.helpCenterDomains.addDomain, {
      workspaceId: s.workspaceId,
      hostname: "help.client.com",
    });
    expect(cf.hostnames.size).toBe(1);
  });
});

describe("refusals", () => {
  it("refuses a hostname used by another workspace and a second domain", async () => {
    const first = await seed({ slug: "acme" });
    const second = await seed({ slug: "globex" });
    await as(first).action(api.helpCenterDomains.addDomain, {
      workspaceId: first.workspaceId,
      hostname: "help.client.com",
    });
    await expect(
      as(second).action(api.helpCenterDomains.addDomain, {
        workspaceId: second.workspaceId,
        hostname: "help.client.com",
      })
    ).rejects.toThrow("already used by another workspace");
    await expect(
      as(first).action(api.helpCenterDomains.addDomain, {
        workspaceId: first.workspaceId,
        hostname: "docs.client.com",
      })
    ).rejects.toThrow("Remove it first");
    expect(cf.requests.filter((request) => request.method === "POST")).toHaveLength(1);
  });

  it("refuses invalid hostnames before calling Cloudflare", async () => {
    const s = await seed();
    for (const hostname of ["client.com", "help.answel.com", "not a domain"]) {
      await expect(
        as(s).action(api.helpCenterDomains.addDomain, { workspaceId: s.workspaceId, hostname })
      ).rejects.toThrow();
    }
    expect(cf.requests).toEqual([]);
  });

  it("frees the hostname when Cloudflare refuses it", async () => {
    const s = await seed();
    cf.failNextCreate = { status: 409, code: 1406, message: "Duplicate custom hostname found." };
    await expect(
      as(s).action(api.helpCenterDomains.addDomain, {
        workspaceId: s.workspaceId,
        hostname: "help.client.com",
      })
    ).rejects.toThrow("Duplicate custom hostname found.");
    expect((await settings(s)).domain).toBeNull();
  });

  it("degrades cleanly when Cloudflare is not configured", async () => {
    delete process.env.CLOUDFLARE_API_TOKEN;
    const s = await seed();
    expect(await settings(s)).toEqual({ configured: false, cnameTarget: null, domain: null });
    await expect(
      as(s).action(api.helpCenterDomains.addDomain, {
        workspaceId: s.workspaceId,
        hostname: "help.client.com",
      })
    ).rejects.toThrow("Custom domains are not configured on this deployment.");
    expect(cf.requests).toEqual([]);
  });

  it("requires the workspace settings permission", async () => {
    const admin = await seed();
    const agent = await t.run(async (ctx) => {
      const now = Date.now();
      const userId = await ctx.db.insert("users", {
        email: "agent@acme.test",
        workspaceId: admin.workspaceId,
        role: "agent",
        createdAt: now,
      });
      await ctx.db.insert("workspaceMembers", {
        userId,
        workspaceId: admin.workspaceId,
        role: "agent",
        createdAt: now,
      });
      const sessionId = await ctx.db.insert("authSessions", {
        userId,
        expirationTime: now + 3_600_000,
      });
      return { workspaceId: admin.workspaceId, userId, sessionId };
    });
    await expect(
      as(agent).action(api.helpCenterDomains.addDomain, {
        workspaceId: agent.workspaceId,
        hostname: "help.client.com",
      })
    ).rejects.toThrow();
    await expect(settings(agent)).rejects.toThrow();
    expect(cf.requests).toEqual([]);
  });
});

describe("workspace deletion", () => {
  it("deletes the Cloudflare custom hostname of a deleted workspace", async () => {
    const s = await seed();
    await as(s).action(api.helpCenterDomains.addDomain, {
      workspaceId: s.workspaceId,
      hostname: "help.client.com",
    });
    await t.run(async (ctx) => {
      await startDataDeletion(ctx, {
        scope: "workspace",
        workspaceId: s.workspaceId,
        reason: "workspace_request",
      });
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(cf.hostnames.size).toBe(0);
    expect(
      await t.run(async (ctx) => await ctx.db.query("helpCenterCustomDomains").collect())
    ).toEqual([]);
  });
});
