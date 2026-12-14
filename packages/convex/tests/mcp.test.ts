import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  Client,
  StreamableHTTPClientTransport,
  type VersionNegotiationMode,
} from "@modelcontextprotocol/client";
import { api } from "../convex/_generated/api";
import { RATE_LIMITS, RATE_LIMIT_WINDOW_MS } from "../convex/publicApi/rateLimit";
import { responseSchema } from "../convex/publicApi/schemas";
import { findTool, mcpTools } from "../convex/mcp/tools";
import {
  call,
  insertContact,
  insertConversation,
  makeReadOnly,
  newTestConvex,
  seedWorkspace,
  type TestConvex,
} from "./helpers/publicApi";

/**
 * The MCP server (#35): the protocol, with the official TypeScript client and with raw
 * requests, and every tool on a test workspace, with the rights of the key, the workspace
 * boundary, the limits and the errors of the public API it runs on.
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
  if (previousStripeKey !== undefined) {
    process.env.STRIPE_SECRET_KEY = previousStripeKey;
  }
});

const MCP_URL = "https://answel.test/mcp";

/** The official MCP client, talking to the test backend's HTTP routes. */
async function connect(
  key: string,
  mode: VersionNegotiationMode = "legacy"
): Promise<Client> {
  const transport = new StreamableHTTPClientTransport(new URL(MCP_URL), {
    requestInit: { headers: { Authorization: `Bearer ${key}` } },
    fetch: async (url, init) => {
      const target = new URL(url instanceof Request ? url.url : String(url));
      return await t.fetch(target.pathname + target.search, init);
    },
  });
  const client = new Client(
    { name: "answel-tests", version: "1.0.0" },
    { versionNegotiation: { mode } }
  );
  await client.connect(transport);
  return client;
}

type ToolCall = {
  isError: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data: any;
  text: string;
};

const called = new Set<string>();

/**
 * Calls a tool. A success is checked against the response schema of the API route the tool
 * runs, as the REST tests do: the MCP server returns exactly what the API returns.
 */
async function tool(client: Client, name: string, args: Record<string, unknown> = {}): Promise<ToolCall> {
  called.add(name);
  const result = await client.callTool({ name, arguments: args });
  const content = result.content as Array<{ type: string; text: string }>;
  expect(content[0]?.type).toBe("text");
  const text = content[0].text;
  const isError = result.isError === true;
  const data = result.structuredContent ?? (text === "Done." ? null : JSON.parse(text));
  if (!isError) {
    const schema = responseSchema(findTool(name)!.route.response);
    const parsed = schema?.safeParse(data);
    expect(parsed?.success, `${name}: ${JSON.stringify(parsed?.error?.issues)}`).toBe(true);
    expect(JSON.parse(text)).toEqual(data);
  }
  return { isError, data, text };
}

function expectToolError(result: ToolCall, code: string) {
  expect(result.isError, result.text).toBe(true);
  expect(result.data.error.code).toBe(code);
  expect(result.text).toContain(`code: ${code}`);
}

/** A raw JSON-RPC request to /mcp. */
async function rpc(
  key: string | null,
  message: unknown,
  headers: Record<string, string> = {},
  method = "POST"
) {
  const response = await t.fetch("/mcp", {
    method,
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      ...(key ? { Authorization: `Bearer ${key}` } : {}),
      ...headers,
    },
    body: method === "POST" ? (typeof message === "string" ? message : JSON.stringify(message)) : undefined,
  });
  const text = await response.text();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const body: any = text ? JSON.parse(text) : null;
  return { status: response.status, body, headers: response.headers };
}

const MODERN = "2026-07-28";

function modernMeta() {
  return {
    "io.modelcontextprotocol/protocolVersion": MODERN,
    "io.modelcontextprotocol/clientInfo": { name: "raw", version: "1" },
    "io.modelcontextprotocol/clientCapabilities": {},
  };
}

function modernHeaders(method: string, name?: string): Record<string, string> {
  return {
    "MCP-Protocol-Version": MODERN,
    "Mcp-Method": method,
    ...(name ? { "Mcp-Name": name } : {}),
  };
}

const READ_TOOLS = mcpTools()
  .filter((candidate) => candidate.route.kind === "read")
  .map((candidate) => candidate.name);
const ALL_TOOLS = mcpTools().map((candidate) => candidate.name);

describe("protocol", () => {
  it("connects with the 2025 handshake (initialize) of the official client", async () => {
    const acme = await seedWorkspace(t);
    const client = await connect(acme.writeKey);
    expect(client.getNegotiatedProtocolVersion()).toBe("2025-11-25");
    expect(client.getServerVersion()).toMatchObject({ name: "answel" });
    expect(client.getInstructions()).toContain("get_workspace");

    const { tools } = await client.listTools();
    expect(tools.map((listed) => listed.name).sort()).toEqual([...ALL_TOOLS].sort());
    for (const listed of tools) {
      expect(listed.description?.length, listed.name).toBeGreaterThan(20);
      expect(listed.inputSchema).toMatchObject({ type: "object", additionalProperties: false });
      expect(listed.annotations?.readOnlyHint).toBe(READ_TOOLS.includes(listed.name));
    }
    const reply = tools.find((listed) => listed.name === "reply_to_conversation")!;
    expect(reply.inputSchema.required).toEqual(["conversationId", "body"]);
    expect(Object.keys(reply.inputSchema.properties ?? {}).sort()).toEqual([
      "authorId",
      "body",
      "conversationId",
      "idempotencyKey",
    ]);
    const workspace = await tool(client, "get_workspace");
    expect(workspace.data).toMatchObject({ object: "me", workspace: { name: "Acme" } });
    await client.close();
  });

  it("speaks the 2026-07-28 revision, without handshake, when the client asks for it", async () => {
    const acme = await seedWorkspace(t);
    for (const mode of ["auto", { pin: MODERN }] as const) {
      const client = await connect(acme.writeKey, mode);
      expect(client.getNegotiatedProtocolVersion()).toBe(MODERN);
      expect((await client.listTools()).tools).toHaveLength(ALL_TOOLS.length);
      const workspace = await tool(client, "get_workspace");
      expect(workspace.data.apiKey.scope).toBe("read_write");
      await client.close();
    }

    const discover = await rpc(
      acme.readKey,
      { jsonrpc: "2.0", id: 1, method: "server/discover", params: { _meta: modernMeta() } },
      modernHeaders("server/discover")
    );
    expect(discover.status).toBe(200);
    expect(discover.body.result).toMatchObject({
      resultType: "complete",
      supportedVersions: [MODERN, "2025-11-25", "2025-06-18", "2025-03-26"],
      capabilities: { tools: { listChanged: false } },
      cacheScope: "private",
      _meta: { "io.modelcontextprotocol/serverInfo": { name: "answel" } },
    });
  });

  it("negotiates the version of a 2025 initialize", async () => {
    const acme = await seedWorkspace(t);
    const initialize = (protocolVersion: string) =>
      rpc(acme.readKey, {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion, capabilities: {}, clientInfo: { name: "raw", version: "1" } },
      });
    expect((await initialize("2025-06-18")).body.result.protocolVersion).toBe("2025-06-18");
    expect((await initialize("2025-03-26")).body.result.protocolVersion).toBe("2025-03-26");
    // Unknown: the latest version of that era, the client decides whether to go on
    expect((await initialize("2024-11-05")).body.result.protocolVersion).toBe("2025-11-25");

    // A legacy request without the header is a 2025-03-26 client; an unknown header is refused
    const list = { jsonrpc: "2.0", id: 2, method: "tools/list" };
    expect((await rpc(acme.readKey, list)).body.result.tools).toHaveLength(READ_TOOLS.length);
    const unknown = await rpc(acme.readKey, list, { "MCP-Protocol-Version": "1999-01-01" });
    expect(unknown.status).toBe(400);
    expect(unknown.body.error).toMatchObject({
      code: -32022,
      data: { requested: "1999-01-01", supported: expect.arrayContaining([MODERN, "2025-11-25"]) },
    });
    expect(unknown.headers.get("Request-Id")).toBeTruthy();
  });

  it("answers a version header that does not match _meta, and a legacy version in _meta", async () => {
    const acme = await seedWorkspace(t);
    // The 2026 header without the version in _meta: a header mismatch, not an unknown version
    const noMeta = await rpc(
      acme.readKey,
      { jsonrpc: "2.0", id: 1, method: "tools/list" },
      { "MCP-Protocol-Version": MODERN, "Mcp-Method": "tools/list" }
    );
    expect(noMeta.status).toBe(400);
    expect(noMeta.body.error.code).toBe(-32020);
    expect(noMeta.body.error.message).toContain("_meta");
    expect(noMeta.headers.get("Request-Id")).toBeTruthy();

    // A supported 2025 version named in _meta is served, never refused as unsupported
    const legacyMeta = await rpc(
      acme.readKey,
      {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/list",
        params: { _meta: { "io.modelcontextprotocol/protocolVersion": "2025-11-25" } },
      },
      { "MCP-Protocol-Version": "2025-11-25" }
    );
    expect(legacyMeta.status).toBe(200);
    expect(legacyMeta.body.result.tools).toHaveLength(READ_TOOLS.length);
    const legacyMismatch = await rpc(
      acme.readKey,
      {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/list",
        params: { _meta: { "io.modelcontextprotocol/protocolVersion": "2025-11-25" } },
      },
      { "MCP-Protocol-Version": "2025-06-18" }
    );
    expect(legacyMismatch.status).toBe(400);
    expect(legacyMismatch.body.error.code).toBe(-32020);
  });

  it("sends the Request-Id header on the protocol errors of a 2026-07-28 request", async () => {
    const acme = await seedWorkspace(t);
    const mismatch = await rpc(
      acme.readKey,
      { jsonrpc: "2.0", id: 1, method: "tools/list", params: { _meta: modernMeta() } },
      modernHeaders("tools/call")
    );
    expect(mismatch.body.error.code).toBe(-32020);
    expect(mismatch.headers.get("Request-Id")).toMatch(/\S/);
    const future = await rpc(
      acme.readKey,
      {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/list",
        params: { _meta: { ...modernMeta(), "io.modelcontextprotocol/protocolVersion": "2099-01-01" } },
      },
      { "MCP-Protocol-Version": "2099-01-01" }
    );
    expect(future.body.error.code).toBe(-32022);
    expect(future.headers.get("Request-Id")).toMatch(/\S/);
  });

  it("refuses a browser Origin that is not allowed, with a 403", async () => {
    const acme = await seedWorkspace(t);
    const list = { jsonrpc: "2.0", id: 1, method: "tools/list" };
    const previous = process.env.MCP_ALLOWED_ORIGINS;
    try {
      delete process.env.MCP_ALLOWED_ORIGINS;
      // No Origin (agents, desktop clients): served
      expect((await rpc(acme.readKey, list)).status).toBe(200);
      const refused = await rpc(acme.readKey, list, { Origin: "https://evil.example" });
      expect(refused.status).toBe(403);
      expect(refused.body).toMatchObject({ jsonrpc: "2.0", id: null, error: { code: -32600 } });
      expect(refused.headers.get("Request-Id")).toBeTruthy();
      // Before the method and the key are looked at
      expect((await rpc(null, list, { Origin: "https://evil.example" })).status).toBe(403);
      expect((await rpc(acme.readKey, null, { Origin: "https://evil.example" }, "GET")).status).toBe(403);

      process.env.MCP_ALLOWED_ORIGINS = "https://inspector.example, https://other.example";
      expect((await rpc(acme.readKey, list, { Origin: "https://inspector.example" })).status).toBe(200);
      expect((await rpc(acme.readKey, list, { Origin: "https://evil.example" })).status).toBe(403);
    } finally {
      if (previous === undefined) {
        delete process.env.MCP_ALLOWED_ORIGINS;
      } else {
        process.env.MCP_ALLOWED_ORIGINS = previous;
      }
    }
  });

  it("marks the tools that reach the contact, and says what the REST route says", () => {
    const reaching = [
      "reply_to_conversation",
      "add_ticket_comment",
      "update_ticket",
      "update_article",
      "publish_article",
      "publish_article_translation",
    ];
    for (const candidate of mcpTools()) {
      expect(candidate.annotations.openWorldHint, candidate.name).toBe(reaching.includes(candidate.name));
      if (reaching.includes(candidate.name)) {
        // The description of the route, as the tool's argument names the idempotency key
        const routeText = candidate.route.description!.replaceAll("Idempotency-Key", "idempotencyKey");
        expect(candidate.description, candidate.name).toContain(routeText);
      }
    }
    expect(findTool("reply_to_conversation")!.annotations.destructiveHint).toBe(true);
    expect(findTool("add_note")!.annotations.destructiveHint).toBe(false);
    // The articles accept the status archived: the tool does not list the statuses by hand
    expect(findTool("list_articles")!.description).not.toContain("(draft, published)");
    expect(JSON.stringify(findTool("list_articles")!.inputSchema)).toContain("archived");
  });

  it("refuses requests without a valid key", async () => {
    const acme = await seedWorkspace(t);
    const list = { jsonrpc: "2.0", id: 1, method: "tools/list" };
    for (const key of [null, "not-a-key", `ans_live_${"A".repeat(40)}`, `${acme.writeKey}x`]) {
      const response = await rpc(key, list);
      expect(response.status).toBe(401);
      // The challenge points OAuth clients to the metadata (#270, tested in mcpOAuth.test.ts)
      expect(response.headers.get("WWW-Authenticate")).toMatch(
        /^Bearer realm="answel", resource_metadata="https:\/\/[^"]+\/\.well-known\/oauth-protected-resource\/mcp", scope="read write"/
      );
      expect(response.body).toMatchObject({ jsonrpc: "2.0", id: 1, error: { code: -32001 } });
    }

    // Revoked: refused at once, also for an agent already connected
    const client = await connect(acme.writeKey);
    const as = t.withIdentity({ subject: `${acme.admin.userId}|${acme.admin.sessionId}` });
    await as.mutation(api.apiKeys.revoke, { workspaceId: acme.workspaceId, keyId: acme.writeKeyId });
    await expect(client.listTools()).rejects.toThrow();
    expect((await rpc(acme.writeKey, list)).status).toBe(401);
  });

  it("answers the HTTP and JSON-RPC errors of the transport", async () => {
    const acme = await seedWorkspace(t);
    for (const method of ["GET", "DELETE"]) {
      const response = await rpc(acme.readKey, null, {}, method);
      expect(response.status).toBe(405);
      expect(response.headers.get("Allow")).toBe("POST");
    }
    const notJson = await rpc(acme.readKey, "{not json");
    expect(notJson.status).toBe(400);
    expect(notJson.body.error.code).toBe(-32700);
    const batch = await rpc(acme.readKey, [{ jsonrpc: "2.0", id: 1, method: "ping" }]);
    expect(batch.status).toBe(400);
    expect(batch.body.error.code).toBe(-32600);
    // Also with the revision that allowed them
    const oldBatch = await rpc(acme.readKey, [{ jsonrpc: "2.0", id: 1, method: "ping" }], {
      "MCP-Protocol-Version": "2025-03-26",
    });
    expect(oldBatch.status).toBe(400);

    // Notifications are accepted without a body, even before the key is checked
    const notification = await rpc(null, { jsonrpc: "2.0", method: "notifications/initialized" });
    expect(notification.status).toBe(202);
    expect(notification.body).toBeNull();

    const ping = await rpc(acme.readKey, { jsonrpc: "2.0", id: "p", method: "ping" });
    expect(ping.body).toEqual({ jsonrpc: "2.0", id: "p", result: {} });

    const unknownMethod = await rpc(acme.readKey, { jsonrpc: "2.0", id: 3, method: "prompts/list" });
    expect(unknownMethod.status).toBe(200);
    expect(unknownMethod.body.error.code).toBe(-32601);
    const unknownModern = await rpc(
      acme.readKey,
      { jsonrpc: "2.0", id: 4, method: "prompts/list", params: { _meta: modernMeta() } },
      modernHeaders("prompts/list")
    );
    expect(unknownModern.status).toBe(404);
    expect(unknownModern.body.error.code).toBe(-32601);

    const unknownTool = await rpc(acme.readKey, {
      jsonrpc: "2.0",
      id: 5,
      method: "tools/call",
      params: { name: "drop_database", arguments: {} },
    });
    expect(unknownTool.body.error).toMatchObject({ code: -32602, message: "Unknown tool: drop_database." });
  });

  it("checks the headers of a 2026-07-28 request against its body", async () => {
    const acme = await seedWorkspace(t);
    const callMe = (headers: Record<string, string>, meta = modernMeta()) =>
      rpc(
        acme.readKey,
        {
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: "get_workspace", arguments: {}, _meta: meta },
        },
        headers
      );
    const ok = await callMe(modernHeaders("tools/call", "get_workspace"));
    expect(ok.status).toBe(200);
    expect(ok.body.result).toMatchObject({ resultType: "complete", isError: false });
    // A name sent in the base64 form of the spec
    const encoded = `=?base64?${btoa("get_workspace")}?=`;
    expect((await callMe(modernHeaders("tools/call", encoded))).status).toBe(200);

    for (const headers of [
      modernHeaders("tools/list", "get_workspace"),
      modernHeaders("tools/call", "list_members"),
      modernHeaders("tools/call"),
      { ...modernHeaders("tools/call", "get_workspace"), "MCP-Protocol-Version": "2025-11-25" },
      { "Mcp-Method": "tools/call", "Mcp-Name": "get_workspace" },
    ]) {
      const refused = await callMe(headers);
      expect(refused.status, JSON.stringify(headers)).toBe(400);
      expect(refused.body.error.code).toBe(-32020);
    }

    const future = await callMe(
      { ...modernHeaders("tools/call", "get_workspace"), "MCP-Protocol-Version": "2099-01-01" },
      { ...modernMeta(), "io.modelcontextprotocol/protocolVersion": "2099-01-01" }
    );
    expect(future.status).toBe(400);
    expect(future.body.error).toMatchObject({
      code: -32022,
      data: { requested: "2099-01-01", supported: expect.arrayContaining([MODERN, "2025-11-25"]) },
    });
  });
});

describe("tools", () => {
  it("covers every tool on a test workspace", async () => {
    called.clear();
    const acme = await seedWorkspace(t);
    const client = await connect(acme.writeKey);

    // ---- Workspace ----
    const me = await tool(client, "get_workspace");
    expect(me.data.defaultAuthor.id).toBe(acme.admin.userId);
    const members = await tool(client, "list_members");
    expect(members.data.data).toHaveLength(2);

    // ---- Contacts ----
    const ada = await insertContact(t, acme.workspaceId, {
      name: "Ada Lovelace",
      email: "ada@example.test",
    });
    const conversationId = await insertConversation(t, acme.workspaceId, ada);
    expect((await tool(client, "list_contacts", { email: "ada@example.test" })).data.data).toEqual([
      expect.objectContaining({ id: ada, name: "Ada Lovelace" }),
    ]);
    const found = await tool(client, "search_contacts", { q: "lovelace" });
    expect(found.data.data.map((contact: { id: string }) => contact.id)).toContain(ada);
    expect((await tool(client, "get_contact", { contactId: ada })).data.email).toBe("ada@example.test");
    await call(t, acme.writeKey, "POST", `/v1/contacts/${ada}/events`, { body: { name: "paid" } });
    const events = await tool(client, "list_contact_events", { contactId: ada });
    expect(events.data.data.map((event: { name: string }) => event.name)).toEqual(["paid"]);

    // ---- Conversations ----
    const open = await tool(client, "list_conversations", { status: "open", limit: 10 });
    expect(open.data.data.map((item: { id: string }) => item.id)).toEqual([conversationId]);
    const search = await tool(client, "search_conversations", { q: "invoice" });
    expect(
      search.data.data.map((item: { conversation: { id: string } }) => item.conversation.id)
    ).toEqual([conversationId]);
    expect((await tool(client, "get_conversation", { conversationId })).data.contact.id).toBe(ada);

    const replyArgs = { conversationId, body: "Sorry, I am fixing your invoice.", idempotencyKey: "reply-1" };
    const reply = await tool(client, "reply_to_conversation", replyArgs);
    expect(reply.data).toMatchObject({ object: "message", body: replyArgs.body });
    // A retry with the same idempotency key does not send the reply twice
    expect((await tool(client, "reply_to_conversation", replyArgs)).data.id).toBe(reply.data.id);
    const messages = await tool(client, "list_messages", { conversationId });
    expect(messages.data.data.map((message: { body: string }) => message.body)).toEqual([
      replyArgs.body,
      "Hello, my invoice is wrong",
    ]);

    const note = await tool(client, "add_note", { conversationId, body: "Refund of 12 EUR due" });
    expect(note.data.object).toBe("note");
    expect((await tool(client, "list_notes", { conversationId })).data.data).toHaveLength(1);

    const tag = await call(t, acme.writeKey, "POST", "/v1/tags", { body: { name: "billing" } });
    expect((await tool(client, "list_tags")).data.data.map((item: { id: string }) => item.id)).toEqual([
      tag.body.id,
    ]);
    const tagged = await tool(client, "add_conversation_tag", { conversationId, tagId: tag.body.id });
    expect(tagged.data.tags.map((item: { id: string }) => item.id)).toEqual([tag.body.id]);
    const untagged = await tool(client, "remove_conversation_tag", { conversationId, tagId: tag.body.id });
    expect(untagged.data.tags).toEqual([]);
    const closed = await tool(client, "update_conversation", { conversationId, status: "closed" });
    expect(closed.data.status).toBe("closed");

    // ---- Tickets ----
    expect((await tool(client, "list_ticket_forms")).data.data).toEqual([]);
    const ticket = await tool(client, "create_ticket", {
      contactId: ada,
      subject: "Wrong invoice",
      priority: "high",
      idempotencyKey: "ticket-1",
    });
    expect(ticket.data).toMatchObject({ object: "ticket", status: "submitted", priority: "high" });
    const ticketId = ticket.data.id;
    expect((await tool(client, "get_ticket", { ticketId })).data.subject).toBe("Wrong invoice");
    const progress = await tool(client, "update_ticket", { ticketId, status: "in_progress" });
    expect(progress.data.status).toBe("in_progress");
    await tool(client, "add_ticket_comment", { ticketId, body: "Checked with billing", internal: true });
    const comments = await tool(client, "list_ticket_comments", { ticketId });
    expect(comments.data.data).toEqual([expect.objectContaining({ internal: true })]);
    const tickets = await tool(client, "list_tickets", { status: "in_progress" });
    expect(tickets.data.data.map((item: { id: string }) => item.id)).toEqual([ticketId]);

    // ---- Help center ----
    const collection = await call(t, acme.writeKey, "POST", "/v1/collections", { body: { name: "Billing" } });
    expect((await tool(client, "list_collections")).data.data).toHaveLength(1);
    const article = await tool(client, "create_article", {
      title: "Refund policy",
      body: "Refunds within 30 days.",
      collectionId: collection.body.id,
    });
    expect(article.data).toMatchObject({ status: "draft", slug: "refund-policy" });
    const articleId = article.data.id;
    const updated = await tool(client, "update_article", { articleId, body: "Refunds within 60 days." });
    expect(updated.data.body).toBe("Refunds within 60 days.");
    expect((await tool(client, "publish_article", { articleId })).data.status).toBe("published");
    const articles = await tool(client, "search_articles", { q: "60 days" });
    expect(articles.data.data.map((item: { id: string }) => item.id)).toEqual([articleId]);
    expect((await tool(client, "list_articles", { slug: "refund-policy" })).data.data).toHaveLength(1);
    expect((await tool(client, "get_article", { articleId })).data.body).toBe("Refunds within 60 days.");
    const french = await tool(client, "put_article_translation", {
      articleId,
      language: "fr",
      title: "Remboursements",
      body: "Remboursement sous 60 jours.",
    });
    expect(french.data).toMatchObject({ language: "fr", status: "draft" });
    await tool(client, "publish_article_translation", { articleId, language: "fr" });
    const translation = await tool(client, "get_article_translation", { articleId, language: "fr" });
    expect(translation.data.status).toBe("published");
    expect((await tool(client, "unpublish_article", { articleId })).data.status).toBe("draft");

    await call(t, acme.writeKey, "POST", "/v1/snippets", { body: { name: "Thanks", body: "Thank you!" } });
    expect((await tool(client, "list_saved_replies")).data.data).toEqual([
      expect.objectContaining({ name: "Thanks", body: "Thank you!" }),
    ]);

    expect([...called].sort()).toEqual([...ALL_TOOLS].sort());

    // Every write went through the API's audit log, as done by the API
    const audit = await t.run((ctx) => ctx.db.query("auditLogs").collect());
    const operations = audit
      .filter((entry) => entry.action === "api.write")
      .map((entry) => (entry.metadata as { operation: string }).operation);
    expect(operations).toEqual(expect.arrayContaining(["createMessage", "createNote", "createTicket", "updateArticle"]));
    expect(operations.filter((operation) => operation === "createMessage")).toHaveLength(1);
    await client.close();
  });

  it("gives a read key the read tools only, and refuses its writes", async () => {
    const acme = await seedWorkspace(t);
    const ada = await insertContact(t, acme.workspaceId, { name: "Ada" });
    const conversationId = await insertConversation(t, acme.workspaceId, ada);
    const client = await connect(acme.readKey);
    const { tools } = await client.listTools();
    expect(tools.map((listed) => listed.name).sort()).toEqual([...READ_TOOLS].sort());
    expect(tools.every((listed) => listed.annotations?.readOnlyHint === true)).toBe(true);

    expect((await tool(client, "get_conversation", { conversationId })).isError).toBe(false);
    const refused = await tool(client, "reply_to_conversation", { conversationId, body: "Hi" });
    expectToolError(refused, "insufficient_scope");
    const messages = await t.run((ctx) =>
      ctx.db
        .query("messages")
        .withIndex("by_conversation", (q) => q.eq("conversationId", conversationId))
        .collect()
    );
    expect(messages).toHaveLength(1);
    await client.close();
  });

  it("sees nothing of another workspace", async () => {
    const acme = await seedWorkspace(t);
    const globex = await seedWorkspace(t, "Globex");
    const ada = await insertContact(t, acme.workspaceId, { name: "Ada", email: "ada@example.test" });
    const conversationId = await insertConversation(t, acme.workspaceId, ada);
    const article = await call(t, acme.writeKey, "POST", "/v1/articles", {
      body: { title: "Secret", body: "Internal" },
    });

    const client = await connect(globex.writeKey);
    expect((await tool(client, "list_conversations")).data.data).toEqual([]);
    expect((await tool(client, "search_conversations", { q: "invoice" })).data.data).toEqual([]);
    expect((await tool(client, "list_contacts", { email: "ada@example.test" })).data.data).toEqual([]);
    expectToolError(await tool(client, "get_conversation", { conversationId }), "resource_not_found");
    expectToolError(await tool(client, "get_contact", { contactId: ada }), "resource_not_found");
    expectToolError(
      await tool(client, "reply_to_conversation", { conversationId, body: "Hello from Globex" }),
      "resource_not_found"
    );
    expectToolError(
      await tool(client, "update_article", { articleId: article.body.id, title: "Hacked" }),
      "resource_not_found"
    );
    expectToolError(
      await tool(client, "create_ticket", { contactId: ada, subject: "Not mine" }),
      "resource_not_found"
    );

    const messages = await t.run((ctx) =>
      ctx.db
        .query("messages")
        .withIndex("by_conversation", (q) => q.eq("conversationId", conversationId))
        .collect()
    );
    expect(messages).toHaveLength(1);
    expect((await call(t, acme.readKey, "GET", `/v1/articles/${article.body.id}`)).body.title).toBe("Secret");
    await client.close();
  });
});

describe("errors", () => {
  it("reports invalid arguments to the agent as tool errors", async () => {
    const acme = await seedWorkspace(t);
    const client = await connect(acme.writeKey);

    const missing = await tool(client, "reply_to_conversation", { body: "Hi" });
    expectToolError(missing, "invalid_parameter");
    expect(missing.data.error.param).toBe("conversationId");
    const unknown = await tool(client, "list_conversations", { sort: "asc" });
    expectToolError(unknown, "invalid_parameter");
    expect(unknown.text).toContain("Unknown argument: sort.");
    const tooMany = await tool(client, "list_conversations", { limit: 1000 });
    expectToolError(tooMany, "invalid_parameter");
    expect(tooMany.data.error.param).toBe("limit");
    expectToolError(await tool(client, "list_conversations", { status: "deleted" }), "invalid_parameter");
    expectToolError(await tool(client, "get_conversation", { conversationId: "nope" }), "resource_not_found");
    // An unknown tool is a protocol error, not a tool error
    await expect(client.callTool({ name: "create_note", arguments: {} })).rejects.toThrow(
      /Unknown tool: create_note/
    );
    const notMember = await tool(client, "list_conversations", { assigneeId: "someone" });
    expectToolError(notMember, "not_workspace_member");
    const badKey = await tool(client, "add_note", { conversationId: "x", body: "y", idempotencyKey: "" });
    expectToolError(badKey, "invalid_idempotency_key");
    const longKey = await tool(client, "add_note", {
      conversationId: "x",
      body: "y",
      idempotencyKey: "k".repeat(256),
    });
    expectToolError(longKey, "invalid_idempotency_key");
    expect(longKey.data.error.param).toBe("idempotencyKey");
    expect(longKey.text).toContain("idempotencyKey is limited to 255 characters");
    await client.close();
  });

  it("refuses writes in a read-only workspace", async () => {
    const acme = await seedWorkspace(t);
    const ada = await insertContact(t, acme.workspaceId, { name: "Ada" });
    const conversationId = await insertConversation(t, acme.workspaceId, ada);
    const client = await connect(acme.writeKey);
    const restore = await makeReadOnly(t, acme.workspaceId);
    try {
      expectToolError(
        await tool(client, "reply_to_conversation", { conversationId, body: "Hi" }),
        "workspace_read_only"
      );
      expect((await tool(client, "get_conversation", { conversationId })).isError).toBe(false);
    } finally {
      restore();
    }
    await client.close();
  });

  it("counts tool calls against the workspace's API rate limits", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-13T10:00:10Z"));
    const acme = await seedWorkspace(t);
    const client = await connect(acme.readKey);
    await tool(client, "get_workspace");
    const counted = await t.run((ctx) => ctx.db.query("apiRateLimits").collect());
    expect(counted.reduce((sum, row) => sum + row.count, 0)).toBe(1);

    // The search limit is reached: searches are refused, other tools still run
    const { limit, shards } = RATE_LIMITS.search;
    const windowStart = Math.floor(Date.now() / RATE_LIMIT_WINDOW_MS) * RATE_LIMIT_WINDOW_MS;
    await t.run(async (ctx) => {
      for (let shard = 0; shard < shards; shard += 1) {
        await ctx.db.insert("apiRateLimits", {
          workspaceId: acme.workspaceId,
          bucket: "search",
          windowStart,
          shard,
          count: Math.ceil(limit / shards),
        });
      }
    });
    const limited = await tool(client, "search_articles", { q: "refund" });
    expectToolError(limited, "rate_limited");
    expect(limited.text).toContain("60 searches a minute");
    expect((await tool(client, "list_articles")).isError).toBe(false);
    await client.close();
  });
});
