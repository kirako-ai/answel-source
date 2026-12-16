import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  Client,
  StreamableHTTPClientTransport,
  auth,
  type OAuthClientMetadata,
  type OAuthClientProvider,
  type OAuthDiscoveryState,
  type StoredOAuthClientInformation,
  type StoredOAuthTokens,
} from "@modelcontextprotocol/client";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { mcpTools } from "../convex/mcp/tools";
import { clientAddressKey, knownClientOf, s256Challenge } from "../convex/lib/oauth";
import { setHostResolverForTests } from "../convex/lib/egressGuard";
import {
  addMember,
  call,
  insertContact,
  insertConversation,
  makeReadOnly,
  newTestConvex,
  seedWorkspace,
  type Member,
  type TestConvex,
} from "./helpers/publicApi";

/**
 * OAuth on the MCP server (#270): discovery, registration (dynamic and by metadata document),
 * authorization with PKCE and consent, token exchange, MCP calls, refresh with rotation and
 * revocation, driven by the official MCP client; and every refusal the authorization server
 * owes: PKCE missing or wrong, unregistered redirect, another workspace or resource, expired
 * or revoked tokens, write access from a member who cannot give it. Tokens are never stored.
 */

let t: TestConvex;
let previousSiteUrl: string | undefined;
let previousStripeKey: string | undefined;

beforeEach(() => {
  // Scheduled jobs (notifications) stay pending: nothing reaches a provider
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  previousSiteUrl = process.env.SITE_URL;
  previousStripeKey = process.env.STRIPE_SECRET_KEY;
  process.env.SITE_URL = "https://app.answel.test";
  delete process.env.STRIPE_SECRET_KEY;
  t = newTestConvex();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  for (const [name, value] of [
    ["SITE_URL", previousSiteUrl],
    ["STRIPE_SECRET_KEY", previousStripeKey],
  ] as const) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

// convex-test serves the HTTP routes on this origin: the issuer and the resource derive from it
const ORIGIN = "https://some.convex.site";
const MCP_URL = `${ORIGIN}/mcp`;
const REDIRECT_URI = "https://agent.example.com/oauth/callback";
const METADATA_URL = "https://agent.example.com/oauth/client.json";

const WRITE_TOOLS = mcpTools()
  .filter((candidate) => candidate.route.kind === "write")
  .map((candidate) => candidate.name);

/** The client's requests, sent to the test backend's HTTP routes. */
async function fetchFn(url: string | URL | Request, init?: RequestInit): Promise<Response> {
  const target = new URL(url instanceof Request ? url.url : String(url));
  expect(target.origin).toBe(ORIGIN);
  return await t.fetch(target.pathname + target.search, init);
}

/** An OAuth client as an agent would be: in memory, redirecting to a fixed callback. */
class TestProvider implements OAuthClientProvider {
  authorizationUrl: URL | null = null;
  private information: StoredOAuthClientInformation | undefined;
  private saved: StoredOAuthTokens | undefined;
  private verifier = "";
  private discovery: OAuthDiscoveryState | undefined;

  constructor(private readonly metadataUrl?: string) {}

  get redirectUrl(): string {
    return REDIRECT_URI;
  }

  get clientMetadataUrl(): string | undefined {
    return this.metadataUrl;
  }

  get clientMetadata(): OAuthClientMetadata {
    return {
      client_name: "Test agent",
      redirect_uris: [REDIRECT_URI],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    };
  }

  state(): string {
    return "state-of-the-client";
  }

  clientInformation(): StoredOAuthClientInformation | undefined {
    return this.information;
  }

  saveClientInformation(information: StoredOAuthClientInformation): void {
    this.information = information;
  }

  tokens(): StoredOAuthTokens | undefined {
    return this.saved;
  }

  saveTokens(tokens: StoredOAuthTokens): void {
    this.saved = tokens;
  }

  redirectToAuthorization(url: URL): void {
    this.authorizationUrl = url;
  }

  saveCodeVerifier(verifier: string): void {
    this.verifier = verifier;
  }

  codeVerifier(): string {
    return this.verifier;
  }

  // Lets the client check that the code comes back from the issuer it was sent to
  saveDiscoveryState(state: OAuthDiscoveryState): void {
    this.discovery = state;
  }

  discoveryState(): OAuthDiscoveryState | undefined {
    return this.discovery;
  }
}

function as(member: Member) {
  return t.withIdentity({ subject: `${member.userId}|${member.sessionId}` });
}

/** Follows the authorization endpoint to the consent page, and returns the request id. */
async function consentRequestId(authorizationUrl: URL | string): Promise<string> {
  const url = new URL(String(authorizationUrl), ORIGIN);
  const response = await t.fetch(url.pathname + url.search);
  expect(response.status, await response.clone().text()).toBe(302);
  const location = new URL(response.headers.get("Location")!);
  expect(location.origin + location.pathname).toBe("https://app.answel.test/oauth/consent");
  return location.searchParams.get("request")!;
}

/**
 * The whole flow with the official client: discovery, registration, authorization request,
 * consent by `member` in the web app, then the code exchanged for tokens.
 */
async function connectApp(
  provider: TestProvider,
  member: Member,
  workspaceId: Id<"workspaces">,
  scope: "read" | "read_write"
): Promise<{ code: string; grantId: Id<"apiKeys"> }> {
  expect(await auth(provider, { serverUrl: MCP_URL, fetchFn })).toBe("REDIRECT");
  const authorizationUrl = provider.authorizationUrl!;
  expect(authorizationUrl.searchParams.get("code_challenge_method")).toBe("S256");
  expect(authorizationUrl.searchParams.get("resource")).toBe(MCP_URL);
  const requestId = await consentRequestId(authorizationUrl);
  const { redirectUrl } = await as(member).action(api.oauth.approve, { requestId, workspaceId, scope });
  const redirect = new URL(redirectUrl);
  expect(redirect.origin + redirect.pathname).toBe(REDIRECT_URI);
  expect(redirect.searchParams.get("state")).toBe("state-of-the-client");
  expect(redirect.searchParams.get("iss")).toBe(ORIGIN);
  const code = redirect.searchParams.get("code")!;
  expect(
    await auth(provider, {
      serverUrl: MCP_URL,
      fetchFn,
      authorizationCode: code,
      iss: redirect.searchParams.get("iss")!,
    })
  ).toBe("AUTHORIZED");
  const grantId = await t.run(async (ctx) => {
    const codeRow = (await ctx.db.query("oauthAuthorizationCodes").collect()).find(
      (row) => row.workspaceId === workspaceId && row.grantId !== undefined && row.usedAt !== undefined
    );
    return codeRow!.grantId!;
  });
  return { code, grantId };
}

async function connectMcp(provider: TestProvider): Promise<Client> {
  const transport = new StreamableHTTPClientTransport(new URL(MCP_URL), {
    authProvider: provider,
    fetch: fetchFn,
  });
  const client = new Client(
    { name: "answel-oauth-tests", version: "1.0.0" },
    { versionNegotiation: { mode: "legacy" } }
  );
  await client.connect(transport);
  return client;
}

/** A raw JSON-RPC request to /mcp with a bearer token. */
async function rpc(token: string | null, method = "tools/list", params: unknown = {}) {
  const response = await t.fetch("/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const text = await response.text();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const body: any = text ? JSON.parse(text) : null;
  return { status: response.status, body, headers: response.headers };
}

async function postForm(path: string, fields: Record<string, string>) {
  const response = await t.fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields).toString(),
  });
  const text = await response.text();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const body: any = text ? JSON.parse(text) : null;
  return { status: response.status, body, headers: response.headers };
}

async function register(metadata: Record<string, unknown>) {
  const response = await t.fetch("/oauth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(metadata),
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const body: any = await response.json();
  return { status: response.status, body };
}

const VERIFIER = "a-code-verifier-of-at-least-forty-three-characters-0123456789";

/** A client registered by hand, and the query of an authorization request for it. */
async function rawClient(scope = "read write") {
  const registered = await register({ client_name: "Raw client", redirect_uris: [REDIRECT_URI] });
  expect(registered.status).toBe(201);
  const clientId: string = registered.body.client_id;
  const challenge = await s256Challenge(VERIFIER);
  const authorizeUrl = (overrides: Record<string, string | null> = {}) => {
    const params: Record<string, string | null> = {
      response_type: "code",
      client_id: clientId,
      redirect_uri: REDIRECT_URI,
      code_challenge: challenge,
      code_challenge_method: "S256",
      state: "xyz",
      resource: MCP_URL,
      scope,
      ...overrides,
    };
    const query = new URLSearchParams();
    for (const [name, value] of Object.entries(params)) {
      if (value !== null) query.set(name, value);
    }
    return `/oauth/authorize?${query.toString()}`;
  };
  return { clientId, authorizeUrl };
}

async function approveCode(
  member: Member,
  workspaceId: Id<"workspaces">,
  authorizeUrl: string,
  scope: "read" | "read_write" = "read_write"
): Promise<string> {
  const requestId = await consentRequestId(authorizeUrl);
  const { redirectUrl } = await as(member).action(api.oauth.approve, { requestId, workspaceId, scope });
  return new URL(redirectUrl).searchParams.get("code")!;
}

async function exchange(clientId: string, code: string, verifier = VERIFIER) {
  return await postForm("/oauth/token", {
    grant_type: "authorization_code",
    code,
    redirect_uri: REDIRECT_URI,
    code_verifier: verifier,
    client_id: clientId,
    resource: MCP_URL,
  });
}

async function refresh(clientId: string, refreshToken: string) {
  return await postForm("/oauth/token", {
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    client_id: clientId,
    resource: MCP_URL,
  });
}

async function workspaceOf(token: string): Promise<string> {
  const response = await rpc(token, "tools/call", { name: "get_workspace", arguments: {} });
  expect(response.status).toBe(200);
  return response.body.result.structuredContent.workspace.name;
}

async function listedToolNames(token: string): Promise<string[]> {
  const response = await rpc(token);
  expect(response.status).toBe(200);
  return response.body.result.tools.map((listed: { name: string }) => listed.name);
}

async function expireAccessTokens() {
  await t.run(async (ctx) => {
    for (const token of await ctx.db.query("oauthTokens").collect()) {
      if (token.kind === "access") {
        await ctx.db.patch(token._id, { expiresAt: Date.now() - 1 });
      }
    }
  });
}

describe("discovery", () => {
  it("publishes the protected resource and authorization server metadata", async () => {
    // The resource is the identifier the document's address derives from (RFC 9728 §3.3)
    for (const [path, resource] of [
      ["/.well-known/oauth-protected-resource/mcp", MCP_URL],
      ["/.well-known/oauth-protected-resource", ORIGIN],
    ]) {
      const response = await t.fetch(path);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        resource,
        authorization_servers: [ORIGIN],
        scopes_supported: ["read", "write"],
        bearer_methods_supported: ["header"],
        resource_name: "answel",
      });
    }
    const response = await t.fetch("/.well-known/oauth-authorization-server");
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      issuer: ORIGIN,
      authorization_endpoint: `${ORIGIN}/oauth/authorize`,
      token_endpoint: `${ORIGIN}/oauth/token`,
      registration_endpoint: `${ORIGIN}/oauth/register`,
      revocation_endpoint: `${ORIGIN}/oauth/revoke`,
      scopes_supported: ["read", "write", "offline_access"],
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      token_endpoint_auth_methods_supported: ["none"],
      code_challenge_methods_supported: ["S256"],
      client_id_metadata_document_supported: true,
      authorization_response_iss_parameter_supported: true,
    });
  });

  it("announces the metadata in the 401 of the MCP server", async () => {
    const anonymous = await rpc(null);
    expect(anonymous.status).toBe(401);
    expect(anonymous.headers.get("WWW-Authenticate")).toBe(
      `Bearer realm="answel", resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/mcp", scope="read write"`
    );
    const invalid = await rpc(`ans_oat_${"A".repeat(40)}`);
    expect(invalid.status).toBe(401);
    expect(invalid.headers.get("WWW-Authenticate")).toContain('error="invalid_token"');
  });
});

describe("full flow", () => {
  it("connects with dynamic registration, calls tools, refreshes with rotation and revokes", async () => {
    const acme = await seedWorkspace(t);
    const provider = new TestProvider();
    const { grantId } = await connectApp(provider, acme.owner, acme.workspaceId, "read_write");
    const tokens = provider.tokens()!;
    expect(tokens.token_type).toBe("Bearer");
    expect(tokens.expires_in).toBe(3600);
    // The client asks for refresh tokens with offline_access, listed by the metadata (as claude.ai)
    expect(tokens.scope).toBe("read write offline_access");
    expect(tokens.access_token).toMatch(/^ans_oat_[0-9A-Za-z]{40}$/);
    expect(tokens.refresh_token).toMatch(/^ans_ort_[0-9A-Za-z]{40}$/);

    // MCP calls with the token: every tool, the workspace consented to
    const client = await connectMcp(provider);
    const { tools } = await client.listTools();
    expect(tools.map((listed) => listed.name)).toEqual(expect.arrayContaining(WRITE_TOOLS));
    const workspace = await client.callTool({ name: "get_workspace", arguments: {} });
    expect(workspace.structuredContent).toMatchObject({
      workspace: { name: "Acme" },
      apiKey: { id: grantId, name: "Test agent", scope: "read_write" },
      defaultAuthor: { name: "Acme Owner" },
    });
    const contactId = await insertContact(t, acme.workspaceId, { name: "Ada" });
    const conversationId = await insertConversation(t, acme.workspaceId, contactId);
    const note = await client.callTool({
      name: "add_note",
      arguments: { conversationId, body: "Seen by the agent" },
    });
    expect(note.isError).toBe(false);
    // Recorded in the audit log like a key's write, with the app's name
    const audit = await t.run(async (ctx) =>
      (await ctx.db.query("auditLogs").collect()).filter((log) => log.action === "api.write")
    );
    expect(audit[0]).toMatchObject({
      actorType: "api",
      metadata: { keyId: grantId, keyName: "Test agent", operation: "createNote" },
    });

    // The access token expires: the client refreshes, the refresh token is rotated
    await expireAccessTokens();
    const before = provider.tokens()!;
    expect((await client.callTool({ name: "get_workspace", arguments: {} })).isError).toBe(false);
    const after = provider.tokens()!;
    expect(after.access_token).not.toBe(before.access_token);
    expect(after.refresh_token).not.toBe(before.refresh_token);
    expect(after.scope).toBe("read write offline_access");
    expect((await rpc(before.access_token)).status).toBe(401);

    // The connected app is listed in Settings, then revoked by the client itself
    const [listed] = await as(acme.admin).query(api.oauth.listGrants, { workspaceId: acme.workspaceId });
    expect(listed).toMatchObject({ _id: grantId, name: "Test agent", host: "agent.example.com", verified: false, scope: "read_write", revokedAt: null });
    const revoked = await postForm("/oauth/revoke", {
      token: after.refresh_token!,
      client_id: provider.clientInformation()!.client_id,
    });
    expect(revoked.status).toBe(200);
    expect((await rpc(after.access_token)).status).toBe(401);
    expect((await refresh(provider.clientInformation()!.client_id, after.refresh_token!)).body.error).toBe(
      "invalid_grant"
    );
    const [afterRevoke] = await as(acme.admin).query(api.oauth.listGrants, { workspaceId: acme.workspaceId });
    expect(afterRevoke.revokedAt).not.toBeNull();
    await client.close();
  });

  it("connects a client known by its metadata document", async () => {
    const acme = await seedWorkspace(t);
    const fetched: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request) => {
        const url = input instanceof Request ? input.url : String(input);
        fetched.push(url);
        if (url !== METADATA_URL) throw new Error(`Unexpected fetch ${url}`);
        return new Response(
          JSON.stringify({
            client_id: METADATA_URL,
            client_name: "Agent Example",
            redirect_uris: [REDIRECT_URI],
            token_endpoint_auth_method: "none",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      })
    );
    const provider = new TestProvider(METADATA_URL);
    expect(await auth(provider, { serverUrl: MCP_URL, fetchFn })).toBe("REDIRECT");
    expect(provider.authorizationUrl!.searchParams.get("client_id")).toBe(METADATA_URL);
    const requestId = await consentRequestId(provider.authorizationUrl!);
    expect(fetched).toEqual([METADATA_URL]);

    // Fetched again after 10 minutes only
    await consentRequestId(provider.authorizationUrl!);
    expect(fetched).toEqual([METADATA_URL]);

    const consent = await as(acme.owner).query(api.oauth.getConsentRequest, { requestId });
    expect(consent).toMatchObject({
      // Not one of the known clients: not verified, whatever its document says
      client: { name: "Agent Example", verified: false, clientIdHost: "agent.example.com" },
      redirectUri: REDIRECT_URI,
      redirectHost: "agent.example.com",
      hostMismatch: false,
      loopbackRedirect: false,
      requestedWrite: true,
      workspaces: [{ workspaceId: acme.workspaceId, name: "Acme", canGrantRead: true, canGrantWrite: true }],
    });
    const { redirectUrl } = await as(acme.owner).action(api.oauth.approve, {
      requestId,
      workspaceId: acme.workspaceId,
      scope: "read",
    });
    const redirect = new URL(redirectUrl);
    expect(
      await auth(provider, {
        serverUrl: MCP_URL,
        fetchFn,
        authorizationCode: redirect.searchParams.get("code")!,
        iss: ORIGIN,
      })
    ).toBe("AUTHORIZED");
    expect(provider.tokens()!.scope).toBe("read offline_access");
    const names = await listedToolNames(provider.tokens()!.access_token);
    expect(names).not.toContain("add_note");
    expect(names).toContain("get_workspace");
  });

  it("never stores a code or a token in clear", async () => {
    const acme = await seedWorkspace(t);
    const provider = new TestProvider();
    const { code } = await connectApp(provider, acme.owner, acme.workspaceId, "read_write");
    const first = provider.tokens()!;
    const renewed = await refresh(provider.clientInformation()!.client_id, first.refresh_token!);
    expect(renewed.status).toBe(200);
    const secrets = [code, first.access_token, first.refresh_token!, renewed.body.access_token, renewed.body.refresh_token];
    const dump = await t.run(async (ctx) => {
      const all: string[] = [];
      for (const table of Object.keys(schema.tables)) {
        all.push(JSON.stringify(await ctx.db.query(table as "apiKeys").collect()));
      }
      return all.join("\n");
    });
    for (const secret of secrets) {
      expect(secret).toMatch(/^ans_o(ac|at|rt)_/);
      expect(dump).not.toContain(secret);
      // The secret part alone either
      expect(dump).not.toContain(secret.slice(8));
    }
  });
});

describe("refusals", () => {
  it("requires PKCE with S256, and the right verifier", async () => {
    const acme = await seedWorkspace(t);
    const { clientId, authorizeUrl } = await rawClient();
    for (const overrides of [
      { code_challenge: null },
      { code_challenge_method: null },
      { code_challenge_method: "plain" },
      { code_challenge: "too-short" },
    ]) {
      // An error page, never a redirect: nobody is signed in to vouch for the client yet
      const response = await t.fetch(authorizeUrl(overrides));
      expect(response.status).toBe(400);
      expect(response.headers.get("Location")).toBeNull();
      expect(await response.text()).toMatch(/PKCE|S256/);
    }

    // A wrong verifier burns the code: the right one comes too late
    const code = await approveCode(acme.owner, acme.workspaceId, authorizeUrl());
    const wrong = await exchange(clientId, code, `${VERIFIER}x`);
    expect(wrong.status).toBe(400);
    expect(wrong.body.error).toBe("invalid_grant");
    expect((await exchange(clientId, code)).body.error).toBe("invalid_grant");
    // No verifier at all
    const other = await approveCode(acme.owner, acme.workspaceId, authorizeUrl());
    const missing = await postForm("/oauth/token", {
      grant_type: "authorization_code",
      code: other,
      redirect_uri: REDIRECT_URI,
      client_id: clientId,
    });
    expect(missing.body.error).toBe("invalid_request");
  });

  it("never redirects to an address the client did not register", async () => {
    const { clientId, authorizeUrl } = await rawClient();
    for (const redirectUri of [
      "https://attacker.example/callback",
      `${REDIRECT_URI}/`,
      `${REDIRECT_URI}?x=1`,
      "https://agent.example.com/oauth/callback#frag",
    ]) {
      const response = await t.fetch(authorizeUrl({ redirect_uri: redirectUri }));
      expect(response.status).toBe(400);
      expect(response.headers.get("Location")).toBeNull();
      expect(await response.text()).toContain("redirect_uri is not registered");
    }
    const unknown = await t.fetch(authorizeUrl({ client_id: "ans_client_unknown" }));
    expect(unknown.status).toBe(400);
    expect(unknown.headers.get("Location")).toBeNull();
    expect(clientId).toMatch(/^ans_client_/);
    // Any other error of a known client and redirect is not sent back either, nor its state
    for (const overrides of [
      { response_type: "token" },
      { state: "s".repeat(5000) },
      { resource: "https://attacker.example/mcp" },
    ]) {
      const response = await t.fetch(authorizeUrl(overrides));
      expect(response.status).toBe(400);
      expect(response.headers.get("Location")).toBeNull();
      expect(await response.text()).not.toContain("sss");
    }

    // Registration: https, or http on the loopback interface only
    for (const redirectUri of [
      "http://attacker.example/callback",
      "myapp://callback",
      "https://agent.example.com/cb#fragment",
      "https://user:password@agent.example.com/cb",
    ]) {
      const refused = await register({ client_name: "x", redirect_uris: [redirectUri] });
      expect(refused.status, redirectUri).toBe(400);
      expect(refused.body.error).toBe("invalid_redirect_uri");
    }
    for (const redirectUri of ["http://localhost:8765/callback", "http://127.0.0.1:33418/cb"]) {
      const accepted = await register({ client_name: "Desktop", redirect_uris: [redirectUri] });
      expect(accepted.status).toBe(201);
      expect(accepted.body).toMatchObject({ redirect_uris: [redirectUri], token_endpoint_auth_method: "none" });
    }
    // The redirect_uri of the code must be the one of the request
    const acme = await seedWorkspace(t);
    const code = await approveCode(acme.owner, acme.workspaceId, authorizeUrl());
    const mismatch = await postForm("/oauth/token", {
      grant_type: "authorization_code",
      code,
      redirect_uri: "https://agent.example.com/other",
      code_verifier: VERIFIER,
      client_id: clientId,
    });
    expect(mismatch.body.error).toBe("invalid_grant");
  });

  it("refuses a client metadata document that does not describe itself, with one message", async () => {
    // Whatever the other server answered, the error says the same: no oracle on other servers
    const answers = [
      () =>
        new Response(
          JSON.stringify({ client_id: "https://other.example.com/client.json", client_name: "x", redirect_uris: [REDIRECT_URI] }),
          { status: 200 }
        ),
      () => new Response("not found", { status: 404 }),
      () => new Response("x".repeat(20_000), { status: 200 }),
      () => new Response("not json", { status: 200 }),
      () => {
        throw new Error("connection refused");
      },
    ];
    let answer = answers[0];
    vi.stubGlobal("fetch", vi.fn(async () => answer()));
    const query = (clientId: string) =>
      `/oauth/authorize?${new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: REDIRECT_URI, code_challenge: "x".repeat(43), code_challenge_method: "S256" })}`;
    const messages = new Set<string>();
    for (const next of answers) {
      answer = next;
      const refused = await t.fetch(query(METADATA_URL));
      expect(refused.status).toBe(400);
      messages.add(await refused.text());
    }
    expect([...messages]).toEqual([
      "answel could not start the authorization: the client metadata document could not be used.\n",
    ]);
    for (const clientId of ["https://127.0.0.1/client.json", "https://localhost/client.json", "https://agent.example.com"]) {
      const refused = await t.fetch(query(clientId));
      expect(refused.status, clientId).toBe(400);
    }
  });

  it("never fetches a client metadata document whose name points to a private address (#267)", async () => {
    setHostResolverForTests(async () => ["10.0.0.8"]);
    const fetched = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetched);
    const query = `/oauth/authorize?${new URLSearchParams({ response_type: "code", client_id: METADATA_URL, redirect_uri: REDIRECT_URI, code_challenge: "x".repeat(43), code_challenge_method: "S256" })}`;
    const refused = await t.fetch(query);
    expect(refused.status).toBe(400);
    expect(await refused.text()).toBe(
      "answel could not start the authorization: the client metadata document could not be used.\n"
    );
    expect(fetched).not.toHaveBeenCalled();
    for (const clientId of ["https://metadata.google.internal/client.json", "https://printer.local/client.json"]) {
      const local = await t.fetch(query.replace(encodeURIComponent(METADATA_URL), encodeURIComponent(clientId)));
      expect(local.status, clientId).toBe(400);
      expect(await local.text(), clientId).toContain("must be on a public host name");
    }
  });

  it("binds a token to its resource and its workspace", async () => {
    const acme = await seedWorkspace(t);
    const globex = await seedWorkspace(t, "Globex");
    const { clientId, authorizeUrl } = await rawClient();

    // Another resource in the authorization request
    const target = await t.fetch(authorizeUrl({ resource: "https://attacker.example/mcp" }));
    expect(target.status).toBe(400);
    expect(await target.text()).toContain(`resource must be ${MCP_URL}`);
    // The origin, the resource of the root metadata document, designates the MCP server too
    const byOrigin = await approveCode(acme.owner, acme.workspaceId, authorizeUrl({ resource: ORIGIN }));
    const originToken = await postForm("/oauth/token", {
      grant_type: "authorization_code",
      code: byOrigin,
      redirect_uri: REDIRECT_URI,
      code_verifier: VERIFIER,
      client_id: clientId,
      resource: `${ORIGIN}/`,
    });
    expect(originToken.status).toBe(200);
    expect((await rpc(originToken.body.access_token)).status).toBe(200);

    const code = await approveCode(acme.owner, acme.workspaceId, authorizeUrl());
    const issued = await exchange(clientId, code);
    expect(issued.status).toBe(200);
    expect(issued.headers.get("Cache-Control")).toBe("no-store");
    const token: string = issued.body.access_token;
    expect(await workspaceOf(token)).toBe("Acme");

    // A conversation of another workspace is out of reach
    const contactId = await insertContact(t, globex.workspaceId);
    const conversationId = await insertConversation(t, globex.workspaceId, contactId);
    const other = await rpc(token, "tools/call", { name: "get_conversation", arguments: { conversationId } });
    expect(other.body.result.isError).toBe(true);
    expect(other.body.result.structuredContent.error.code).toBe("resource_not_found");

    // The REST API does not take tokens issued for the MCP server
    expect((await call(t, token, "GET", "/v1/me")).status).toBe(401);

    // A token issued for another resource (address) is refused
    await t.run(async (ctx) => {
      for (const row of await ctx.db.query("oauthTokens").collect()) {
        await ctx.db.patch(row._id, { resource: "https://mcp.other.example/mcp" });
      }
    });
    expect((await rpc(token)).status).toBe(401);
  });

  it("refuses expired, revoked and reused credentials", async () => {
    const acme = await seedWorkspace(t);
    const { clientId, authorizeUrl } = await rawClient();

    // Expired access token
    const first = await exchange(clientId, await approveCode(acme.owner, acme.workspaceId, authorizeUrl()));
    expect((await rpc(first.body.access_token)).status).toBe(200);
    await expireAccessTokens();
    const expired = await rpc(first.body.access_token);
    expect(expired.status).toBe(401);
    expect(expired.headers.get("WWW-Authenticate")).toContain('error="invalid_token"');

    // A refresh token presented again within a minute is refused, the authorization kept: two
    // requests of the client crossed
    const renewed = await refresh(clientId, first.body.refresh_token);
    expect(renewed.status).toBe(200);
    expect((await rpc(renewed.body.access_token)).status).toBe(200);
    const crossed = await refresh(clientId, first.body.refresh_token);
    expect(crossed.body.error).toBe("invalid_grant");
    expect((await rpc(renewed.body.access_token)).status).toBe(200);
    // Later, it revokes the authorization
    await t.run(async (ctx) => {
      for (const row of await ctx.db.query("oauthTokens").collect()) {
        if (row.rotatedAt !== undefined) await ctx.db.patch(row._id, { rotatedAt: Date.now() - 61_000 });
      }
    });
    const reused = await refresh(clientId, first.body.refresh_token);
    expect(reused.body.error).toBe("invalid_grant");
    expect((await rpc(renewed.body.access_token)).status).toBe(401);
    expect((await refresh(clientId, renewed.body.refresh_token)).body.error).toBe("invalid_grant");

    // A code used twice revokes what its first use gave (a new code: the other was revoked)
    const code = await approveCode(acme.owner, acme.workspaceId, authorizeUrl());
    const once = await exchange(clientId, code);
    expect((await rpc(once.body.access_token)).status).toBe(200);
    expect((await exchange(clientId, code)).body.error).toBe("invalid_grant");
    expect((await rpc(once.body.access_token)).status).toBe(401);

    // Revoked in Settings
    const third = await exchange(clientId, await approveCode(acme.owner, acme.workspaceId, authorizeUrl()));
    const grants = await as(acme.owner).query(api.oauth.listGrants, { workspaceId: acme.workspaceId });
    const active = grants.find((grant) => grant.revokedAt === null)!;
    await as(acme.owner).mutation(api.oauth.revokeGrant, { workspaceId: acme.workspaceId, grantId: active._id });
    expect((await rpc(third.body.access_token)).status).toBe(401);
    expect((await refresh(clientId, third.body.refresh_token)).body.error).toBe("invalid_grant");

    // An expired code, and a refresh token of another client
    const late = await approveCode(acme.owner, acme.workspaceId, authorizeUrl());
    await t.run(async (ctx) => {
      for (const row of await ctx.db.query("oauthAuthorizationCodes").collect()) {
        if (row.usedAt === undefined) await ctx.db.patch(row._id, { expiresAt: Date.now() - 1 });
      }
    });
    expect((await exchange(clientId, late)).body.error).toBe("invalid_grant");
    const fourth = await exchange(clientId, await approveCode(acme.owner, acme.workspaceId, authorizeUrl()));
    const { clientId: otherClient } = await rawClient();
    expect((await refresh(otherClient, fourth.body.refresh_token)).body.error).toBe("invalid_grant");
    expect((await refresh("ans_client_unknown", fourth.body.refresh_token)).status).toBe(401);
    // Revoking another client's token is refused
    expect((await postForm("/oauth/revoke", { token: fourth.body.refresh_token, client_id: otherClient })).status).toBe(401);
    expect((await rpc(fourth.body.access_token)).status).toBe(200);
  });

  it("gives write access only from the owner and admins, and only while they can", async () => {
    const acme = await seedWorkspace(t);
    const agent = await addMember(t, acme.workspaceId, "agent", "Acme Agent");
    const { clientId, authorizeUrl } = await rawClient();

    const consent = await as(agent).query(api.oauth.getConsentRequest, {
      requestId: await consentRequestId(authorizeUrl()),
    });
    expect(consent!.workspaces).toEqual([
      expect.objectContaining({ workspaceId: acme.workspaceId, canGrantRead: true, canGrantWrite: false }),
    ]);
    await expect(
      as(agent).action(api.oauth.approve, {
        requestId: consent!.requestId,
        workspaceId: acme.workspaceId,
        scope: "read_write",
      })
    ).rejects.toThrow(/Permission denied/);
    // Read access is the agent's to give: no write tool, and a write tool call is refused
    const read = await exchange(clientId, await approveCode(agent, acme.workspaceId, authorizeUrl(), "read"));
    expect(read.body.scope).toBe("read");
    const names = await listedToolNames(read.body.access_token);
    expect(names.filter((name) => WRITE_TOOLS.includes(name))).toEqual([]);
    const contactId = await insertContact(t, acme.workspaceId);
    const conversationId = await insertConversation(t, acme.workspaceId, contactId);
    const write = await rpc(read.body.access_token, "tools/call", {
      name: "add_note",
      arguments: { conversationId, body: "x" },
    });
    expect(write.body.result.structuredContent.error.code).toBe("insufficient_scope");

    // Not a member of another workspace: nothing to consent to there
    const globex = await seedWorkspace(t, "Globex");
    await expect(
      as(agent).action(api.oauth.approve, {
        requestId: await consentRequestId(authorizeUrl()),
        workspaceId: globex.workspaceId,
        scope: "read",
      })
    ).rejects.toThrow();

    // An app that asked for read only cannot be given write
    const readOnlyApp = await rawClient("read");
    await expect(
      as(acme.owner).action(api.oauth.approve, {
        requestId: await consentRequestId(readOnlyApp.authorizeUrl()),
        workspaceId: acme.workspaceId,
        scope: "read_write",
      })
    ).rejects.toThrow(/read access only/);

    // An admin's write access falls back to read when demoted, and stops when removed
    const adminGrant = await exchange(clientId, await approveCode(acme.admin, acme.workspaceId, authorizeUrl()));
    expect(await listedToolNames(adminGrant.body.access_token)).toEqual(expect.arrayContaining(WRITE_TOOLS));
    const membership = await t.run(async (ctx) =>
      (await ctx.db.query("workspaceMembers").collect()).find((row) => row.userId === acme.admin.userId)!
    );
    await t.run(async (ctx) => ctx.db.patch(membership._id, { role: "agent" }));
    const demoted = await listedToolNames(adminGrant.body.access_token);
    expect(demoted.filter((name) => WRITE_TOOLS.includes(name))).toEqual([]);
    const me = await rpc(adminGrant.body.access_token, "tools/call", { name: "get_workspace", arguments: {} });
    expect(me.body.result.structuredContent.apiKey.scope).toBe("read");
    // Asking for write access again is not an error: the response says what is given
    const demotedRefresh = await postForm("/oauth/token", {
      grant_type: "refresh_token",
      refresh_token: adminGrant.body.refresh_token,
      client_id: clientId,
      scope: "read write",
    });
    expect(demotedRefresh.status).toBe(200);
    expect(demotedRefresh.body.scope).toBe("read");
    await t.run(async (ctx) => ctx.db.delete(membership._id));
    expect((await rpc(demotedRefresh.body.access_token)).status).toBe(401);
  });

  it("gives no write access on a read-only workspace", async () => {
    const acme = await seedWorkspace(t);
    const { authorizeUrl } = await rawClient();
    const restore = await makeReadOnly(t, acme.workspaceId);
    try {
      const requestId = await consentRequestId(authorizeUrl());
      const consent = await as(acme.owner).query(api.oauth.getConsentRequest, { requestId });
      expect(consent!.workspaces[0]).toMatchObject({ canGrantRead: true, canGrantWrite: false });
      await expect(
        as(acme.owner).action(api.oauth.approve, { requestId, workspaceId: acme.workspaceId, scope: "read_write" })
      ).rejects.toThrow();
      const { redirectUrl } = await as(acme.owner).action(api.oauth.approve, {
        requestId,
        workspaceId: acme.workspaceId,
        scope: "read",
      });
      expect(new URL(redirectUrl).searchParams.get("code")).toMatch(/^ans_oac_/);
    } finally {
      restore();
    }
  });
});

describe("consent and settings", () => {
  it("sends a refusal back to the client, and forgets unknown or used requests", async () => {
    const acme = await seedWorkspace(t);
    const { authorizeUrl } = await rawClient();
    const requestId = await consentRequestId(authorizeUrl());
    const denied = await as(acme.owner).mutation(api.oauth.deny, { requestId });
    const location = new URL(denied!.redirectUrl);
    expect(location.searchParams.get("error")).toBe("access_denied");
    expect(location.searchParams.get("state")).toBe("xyz");
    expect(location.searchParams.get("iss")).toBe(ORIGIN);
    expect(await as(acme.owner).query(api.oauth.getConsentRequest, { requestId })).toBeNull();
    expect(await as(acme.owner).query(api.oauth.getConsentRequest, { requestId: "x".repeat(32) })).toBeNull();
    expect(await as(acme.owner).query(api.oauth.getConsentRequest, { requestId: "not an id" })).toBeNull();
    await expect(
      as(acme.owner).action(api.oauth.approve, { requestId, workspaceId: acme.workspaceId, scope: "read" })
    ).rejects.toThrow();

    // A request expires after 15 minutes
    const stale = await consentRequestId(authorizeUrl());
    await t.run(async (ctx) => {
      for (const row of await ctx.db.query("oauthAuthorizationRequests").collect()) {
        await ctx.db.patch(row._id, { expiresAt: Date.now() - 1 });
      }
    });
    expect(await as(acme.owner).query(api.oauth.getConsentRequest, { requestId: stale })).toBeNull();
  });

  it("lists connected apps apart from the keys, and lets the right people revoke them", async () => {
    const acme = await seedWorkspace(t);
    const agent = await addMember(t, acme.workspaceId, "agent", "Acme Agent");
    const { clientId, authorizeUrl } = await rawClient();
    await exchange(clientId, await approveCode(acme.owner, acme.workspaceId, authorizeUrl()));
    await exchange(clientId, await approveCode(agent, acme.workspaceId, authorizeUrl(), "read"));

    const keys = await as(acme.admin).query(api.apiKeys.list, { workspaceId: acme.workspaceId });
    expect(keys!.map((key) => key.name).sort()).toEqual(["Reader", "Support agent"]);
    const all = await as(acme.admin).query(api.oauth.listGrants, { workspaceId: acme.workspaceId });
    expect(all.map((grant) => grant.createdByName).sort()).toEqual(["Acme Agent", "Acme Owner"]);
    const own = await as(agent).query(api.oauth.listGrants, { workspaceId: acme.workspaceId });
    expect(own).toHaveLength(1);
    expect(own[0]).toMatchObject({ createdByName: "Acme Agent", mine: true, scope: "read" });

    const ownerGrant = all.find((grant) => grant.createdByName === "Acme Owner")!;
    await expect(
      as(agent).mutation(api.oauth.revokeGrant, { workspaceId: acme.workspaceId, grantId: ownerGrant._id })
    ).rejects.toThrow(/Permission denied/);
    await expect(
      as(acme.admin).mutation(api.apiKeys.revoke, { workspaceId: acme.workspaceId, keyId: ownerGrant._id })
    ).rejects.toThrow();
    await as(agent).mutation(api.oauth.revokeGrant, { workspaceId: acme.workspaceId, grantId: own[0]._id });
    await as(acme.admin).mutation(api.oauth.revokeGrant, { workspaceId: acme.workspaceId, grantId: ownerGrant._id });
    const after = await as(acme.admin).query(api.oauth.listGrants, { workspaceId: acme.workspaceId });
    expect(after.every((grant) => grant.revokedAt !== null)).toBe(true);
    const revocations = await t.run(async (ctx) =>
      (await ctx.db.query("auditLogs").collect()).filter(
        (log) => log.action === "integration.revoked" && log.resourceType === "oauth_grant"
      )
    );
    expect(revocations).toHaveLength(2);

    // A non-member sees nothing
    const globex = await seedWorkspace(t, "Globex");
    await expect(as(globex.owner).query(api.oauth.listGrants, { workspaceId: acme.workspaceId })).rejects.toThrow();
  });

  it("replaces the previous authorization of the same person, app and workspace", async () => {
    const acme = await seedWorkspace(t);
    const { clientId, authorizeUrl } = await rawClient();
    const first = await exchange(clientId, await approveCode(acme.owner, acme.workspaceId, authorizeUrl()));
    const second = await exchange(clientId, await approveCode(acme.owner, acme.workspaceId, authorizeUrl()));
    expect((await rpc(first.body.access_token)).status).toBe(401);
    expect((await rpc(second.body.access_token)).status).toBe(200);
    const grants = await as(acme.owner).query(api.oauth.listGrants, { workspaceId: acme.workspaceId });
    expect(grants.filter((grant) => grant.revokedAt === null)).toHaveLength(1);
  });

  it("purges expired tokens, codes and requests", async () => {
    const acme = await seedWorkspace(t);
    const { clientId, authorizeUrl } = await rawClient();
    await exchange(clientId, await approveCode(acme.owner, acme.workspaceId, authorizeUrl()));
    await consentRequestId(authorizeUrl());
    await t.run(async (ctx) => {
      for (const table of ["oauthTokens", "oauthAuthorizationCodes", "oauthAuthorizationRequests"] as const) {
        for (const row of await ctx.db.query(table).collect()) {
          await ctx.db.patch(row._id, { expiresAt: Date.now() - 1 });
        }
      }
    });
    await t.mutation(internal.oauth.purgeExpired, {});
    const counts = await t.run(async (ctx) => [
      (await ctx.db.query("oauthTokens").collect()).length,
      (await ctx.db.query("oauthAuthorizationCodes").collect()).length,
      (await ctx.db.query("oauthAuthorizationRequests").collect()).length,
      (await ctx.db.query("oauthClients").collect()).length,
    ]);
    expect(counts).toEqual([0, 0, 0, 1]);
  });
});

describe("known clients", () => {
  it("calls verified only the claude.ai and ChatGPT connectors, by their callbacks", async () => {
    const acme = await seedWorkspace(t);
    const consentFor = async (redirectUri: string, name: string) => {
      const registered = await register({ client_name: name, redirect_uris: [redirectUri] });
      const query = new URLSearchParams({
        response_type: "code",
        client_id: registered.body.client_id,
        redirect_uri: redirectUri,
        code_challenge: await s256Challenge(VERIFIER),
        code_challenge_method: "S256",
      });
      const requestId = await consentRequestId(`/oauth/authorize?${query}`);
      return (await as(acme.owner).query(api.oauth.getConsentRequest, { requestId }))!;
    };
    const chatgpt = await consentFor("https://chatgpt.com/connector_platform_oauth_redirect", "Anything");
    expect(chatgpt.client).toEqual({ name: "ChatGPT", verified: true, clientIdHost: null });
    expect(chatgpt.redirectHost).toBe("chatgpt.com");
    // A name is only what a client says about itself
    const impostor = await consentFor("https://claude.ai.evil.example/api/mcp/auth_callback", "Claude");
    expect(impostor.client).toEqual({ name: "Claude", verified: false, clientIdHost: null });
    expect(impostor.redirectHost).toBe("claude.ai.evil.example");
    const desktop = await consentFor("http://127.0.0.1:33418/cb", "Desktop");
    expect(desktop).toMatchObject({ loopbackRedirect: true, client: { verified: false } });

    // By metadata document: the vendor's document only
    const claude = { kind: "metadata_document" as const, clientId: "https://claude.ai/oauth/mcp-oauth-client-metadata" };
    expect(knownClientOf({ ...claude, redirectUris: ["https://claude.ai/api/mcp/auth_callback"] })).toEqual({ name: "Claude" });
    expect(
      knownClientOf({ ...claude, clientId: "https://apps.example/claude.json", redirectUris: ["https://claude.ai/api/mcp/auth_callback"] })
    ).toBeNull();
    // Claude Code redirects to the person's machine: never verified
    expect(
      knownClientOf({
        kind: "metadata_document",
        clientId: "https://claude.ai/oauth/claude-code-client-metadata",
        redirectUris: ["http://localhost/callback"],
      })
    ).toBeNull();
  });

  it("flags a metadata document on another host than its callback", async () => {
    const acme = await seedWorkspace(t);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({ client_id: METADATA_URL, client_name: "Agent", redirect_uris: ["https://elsewhere.example/cb"] }),
          { status: 200 }
        )
      )
    );
    const query = new URLSearchParams({
      response_type: "code",
      client_id: METADATA_URL,
      redirect_uri: "https://elsewhere.example/cb",
      code_challenge: await s256Challenge(VERIFIER),
      code_challenge_method: "S256",
    });
    const requestId = await consentRequestId(`/oauth/authorize?${query}`);
    const consent = await as(acme.owner).query(api.oauth.getConsentRequest, { requestId });
    expect(consent).toMatchObject({
      client: { verified: false, clientIdHost: "agent.example.com" },
      redirectHost: "elsewhere.example",
      hostMismatch: true,
    });
  });
});

describe("abuse of the anonymous endpoints", () => {
  it("limits authorization requests and registrations per client address", async () => {
    const hash = "a".repeat(32);
    for (let index = 0; index < 60; index += 1) {
      expect(await t.mutation(internal.oauth.consumeAuthorizeLimit, { addressHash: hash })).toBe(true);
    }
    expect(await t.mutation(internal.oauth.consumeAuthorizeLimit, { addressHash: hash })).toBe(false);
    // Another address is not blocked
    expect(await t.mutation(internal.oauth.consumeAuthorizeLimit, { addressHash: "b".repeat(32) })).toBe(true);

    const registration = (index: number, addressHash: string | null) =>
      t.mutation(internal.oauth.registerDynamicClient, {
        clientId: `ans_client_test${index}`,
        name: "x",
        redirectUris: [REDIRECT_URI],
        addressHash,
      });
    for (let index = 0; index < 20; index += 1) {
      expect((await registration(index, hash)).ok).toBe(true);
    }
    expect((await registration(20, hash)).ok).toBe(false);
    expect((await registration(21, "b".repeat(32))).ok).toBe(true);
    // Without an address, the shared limit is far higher
    for (let index = 0; index < 30; index += 1) {
      expect((await registration(100 + index, null)).ok).toBe(true);
    }
  });

  it("keys IPv6 addresses by their /64 network and stores no address", async () => {
    expect(clientAddressKey("203.0.113.7")).toBe("203.0.113.7");
    expect(clientAddressKey("::ffff:203.0.113.7")).toBe("203.0.113.7");
    expect(clientAddressKey("2001:db8:1:2:aaaa::1")).toBe("2001:db8:1:2::/64");
    expect(clientAddressKey("2001:0db8:0001:0002:ffff:ffff:ffff:ffff")).toBe("2001:db8:1:2::/64");
    expect(clientAddressKey("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(clientAddressKey(null)).toBeNull();
    expect(clientAddressKey("")).toBeNull();

    const { authorizeUrl } = await rawClient();
    await consentRequestId(authorizeUrl());
    const buckets = await t.run(async (ctx) => (await ctx.db.query("apiRateLimits").collect()).map((row) => row.bucket));
    expect(buckets).toContain("oauth:authorize:all");
    expect(buckets.every((bucket) => !/\d+\.\d+\.\d+\.\d+/.test(bucket))).toBe(true);
  });

  it("caps the authorization requests waiting for one client", async () => {
    const { authorizeUrl } = await rawClient();
    await consentRequestId(authorizeUrl());
    await t.run(async (ctx) => {
      const [request] = await ctx.db.query("oauthAuthorizationRequests").collect();
      for (let index = 1; index < 100; index += 1) {
        await ctx.db.insert("oauthAuthorizationRequests", {
          requestId: `${index}`.padStart(32, "x"),
          clientId: request.clientId,
          redirectUri: request.redirectUri,
          codeChallenge: request.codeChallenge,
          requestedWrite: request.requestedWrite,
          offlineAccess: request.offlineAccess,
          resource: request.resource,
          issuer: request.issuer,
          createdAt: request.createdAt,
          expiresAt: request.expiresAt,
        });
      }
    });
    const refused = await t.fetch(authorizeUrl());
    expect(refused.status).toBe(429);
    expect(refused.headers.get("Location")).toBeNull();
    // Another client is not blocked
    const other = await rawClient();
    await consentRequestId(other.authorizeUrl());
  });

  it("purges a client that never exchanged a code after a day", async () => {
    const acme = await seedWorkspace(t);
    const used = await rawClient();
    await exchange(used.clientId, await approveCode(acme.owner, acme.workspaceId, used.authorizeUrl()));
    const unused = await rawClient();
    await t.run(async (ctx) => {
      for (const row of await ctx.db.query("oauthClients").collect()) {
        await ctx.db.patch(row._id, { updatedAt: Date.now() - 25 * 3_600_000 });
      }
    });
    await t.mutation(internal.oauth.purgeExpired, {});
    const remaining = await t.run(async (ctx) => (await ctx.db.query("oauthClients").collect()).map((row) => row.clientId));
    expect(remaining).toEqual([used.clientId]);
    expect(remaining).not.toContain(unused.clientId);
  });
});

describe("members who leave", () => {
  it("revokes the authorizations of a removed member, and never carries them over to a new membership", async () => {
    const acme = await seedWorkspace(t);
    const agent = await addMember(t, acme.workspaceId, "agent", "Acme Agent");
    const { clientId, authorizeUrl } = await rawClient();
    const agentGrant = await exchange(clientId, await approveCode(agent, acme.workspaceId, authorizeUrl(), "read"));
    const ownerGrant = await exchange(clientId, await approveCode(acme.owner, acme.workspaceId, authorizeUrl()));
    expect((await rpc(agentGrant.body.access_token)).status).toBe(200);

    const membership = await t.run(async (ctx) =>
      (await ctx.db.query("workspaceMembers").collect()).find((row) => row.userId === agent.userId)!
    );
    await as(acme.owner).mutation(api.workspaceMembers.remove, { membershipId: membership._id });
    expect((await rpc(agentGrant.body.access_token)).status).toBe(401);
    expect((await refresh(clientId, agentGrant.body.refresh_token)).body.error).toBe("invalid_grant");
    const grants = await as(acme.owner).query(api.oauth.listGrants, { workspaceId: acme.workspaceId });
    expect(grants.find((grant) => grant.createdByName === "Acme Agent")?.revokedAt).not.toBeNull();
    // The others' stay
    expect((await rpc(ownerGrant.body.access_token)).status).toBe(200);

    // Removed without the mutation, then added again: the old authorization does not come back
    const second = await exchange(clientId, await approveCode(acme.admin, acme.workspaceId, authorizeUrl(), "read"));
    await t.run(async (ctx) => {
      const row = (await ctx.db.query("workspaceMembers").collect()).find((member) => member.userId === acme.admin.userId)!;
      await ctx.db.delete(row._id);
      await ctx.db.insert("workspaceMembers", {
        userId: acme.admin.userId,
        workspaceId: acme.workspaceId,
        role: "admin",
        createdAt: Date.now(),
      });
    });
    expect((await rpc(second.body.access_token)).status).toBe(401);
  });
});
