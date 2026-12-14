// Tools of the MCP server (#35). Each tool is one operation of the public API (#33): it runs
// the same route, with the same input schemas, the same checks and the same limits. A tool
// only adds a name and a description written for an agent; its arguments are the route's
// path, query and body parameters in one object, plus `idempotencyKey` for the writes that
// accept one.

import { MAX_IDEMPOTENCY_KEY_LENGTH } from "../publicApi/idempotency";
import { inputSchema, type JsonSchema } from "../publicApi/openapi";
import type { ApiRoute } from "../publicApi/route";
import { getRoute } from "../publicApi/routes";

type ToolSpec = {
  name: string;
  operationId: string;
  title: string;
  description: string;
  // A POST that changes nothing when repeated (publishing, tagging)
  idempotent?: true;
  // Sends or publishes something the contact or the readers of the help center can see: the
  // tool is open-world, and its description ends with the route's own account of what is sent
  reachesContact?: true;
  // A message that cannot be taken back once sent (a reply to the contact)
  destructive?: true;
};

const IDS =
  "Ids come from the other tools (list, search, get); an id of another workspace answers not found.";

const SPECS: ToolSpec[] = [
  // ---- Workspace ----
  {
    name: "get_workspace",
    operationId: "getMe",
    title: "Get the workspace",
    description:
      "Call first. Returns the workspace this key opens (every tool acts on it and nothing else), whether the key can write (scope read or read_write), whether the workspace is read-only, the help center's default language, and the member who signs replies by default.",
  },
  {
    name: "list_members",
    operationId: "listMembers",
    title: "List team members",
    description:
      "The team members of the workspace, with their role. Use their ids to assign a conversation or a ticket, or to sign a reply (authorId).",
  },

  // ---- Conversations ----
  {
    name: "list_conversations",
    operationId: "listConversations",
    title: "List conversations",
    description: `Conversations of the inbox, most recently created first, with a summary of their contact. Filter by status (open, closed, snoozed), assignee (a member id, or "unassigned"), channel, tag or contact. A page can hold fewer items than limit when filters apply: only nextCursor null means the end. ${IDS}`,
  },
  {
    name: "search_conversations",
    operationId: "searchConversations",
    title: "Search conversations",
    description:
      "Full-text search of the inbox: message text, contact name and e-mail, with the same filters as list_conversations. Conversations whose contact matches come first. 100 results at most, no pagination. Limited to 60 searches a minute per workspace.",
  },
  {
    name: "get_conversation",
    operationId: "getConversation",
    title: "Get a conversation",
    description:
      "One conversation with its contact, status, assignee, tags, AI agent state and satisfaction rating. Use list_messages for what was said.",
  },
  {
    name: "list_messages",
    operationId: "listMessages",
    title: "Read the messages of a conversation",
    description:
      "Messages of a conversation, most recent first, from the contact, the team, the AI agent or the system. Each has its text as written and its automatic translation; attachments come as temporary links. Internal notes are not here: see list_notes.",
  },
  {
    name: "reply_to_conversation",
    operationId: "createMessage",
    title: "Reply to a conversation",
    description:
      "Sends a reply to the contact, written as the support team. Signed by the key's default member unless authorId names another one. For the team only, use add_note instead.",
    reachesContact: true,
    destructive: true,
  },
  {
    name: "list_notes",
    operationId: "listNotes",
    title: "Read the internal notes of a conversation",
    description:
      "Internal notes of a conversation, most recent first. Notes are for the team: the contact never sees them.",
  },
  {
    name: "add_note",
    operationId: "createNote",
    title: "Add an internal note",
    description:
      "Adds a note to a conversation for the team only (a summary, a lead, what you checked). The contact never sees it. Pass an idempotencyKey to retry safely.",
  },
  {
    name: "update_conversation",
    operationId: "updateConversation",
    title: "Change the status or assignee of a conversation",
    description:
      "Closes, reopens or snoozes a conversation, and assigns it to a member (assigneeId) or unassigns it (assigneeId null). The new assignee is notified; a viewer cannot be assigned.",
  },
  {
    name: "list_tags",
    operationId: "listTags",
    title: "List tags",
    description: "Tags of the workspace, to filter or tag conversations.",
  },
  {
    name: "add_conversation_tag",
    operationId: "addConversationTag",
    title: "Tag a conversation",
    description: "Adds a tag to a conversation. Does nothing if it already has it.",
    idempotent: true,
  },
  {
    name: "remove_conversation_tag",
    operationId: "removeConversationTag",
    title: "Remove a tag from a conversation",
    description: "Removes a tag from a conversation.",
  },

  // ---- Contacts ----
  {
    name: "search_contacts",
    operationId: "searchContacts",
    title: "Search contacts",
    description:
      "Finds contacts (the people who write to the team) by name or e-mail, best matches first, 40 at most. Limited to 60 searches a minute per workspace.",
  },
  {
    name: "list_contacts",
    operationId: "listContacts",
    title: "List contacts",
    description:
      "Contacts, most recently created first. Filter by exact e-mail, or by externalUserId (the id of the user in the customer's own product).",
  },
  {
    name: "get_contact",
    operationId: "getContact",
    title: "Get a contact",
    description:
      "One contact: name, e-mail, language, custom attributes (plan, company...), location, and when they were first and last seen.",
  },
  {
    name: "list_contact_events",
    operationId: "listContactEvents",
    title: "List the events of a contact",
    description:
      "What a contact did, most recent first: events sent by the customer's product and those the widget records (page views...). Useful to understand a support request.",
  },

  // ---- Tickets ----
  {
    name: "list_tickets",
    operationId: "listTickets",
    title: "List tickets",
    description: `Tickets, most recently created first. Filter by status (submitted, in_progress, waiting_on_customer, resolved), priority, assignee or contact. A page can hold fewer items than limit when filters apply: only nextCursor null means the end. ${IDS}`,
  },
  {
    name: "get_ticket",
    operationId: "getTicket",
    title: "Get a ticket",
    description: "One ticket with its contact, status, priority, assignee and form answers.",
  },
  {
    name: "create_ticket",
    operationId: "createTicket",
    title: "Create a ticket",
    description:
      "Creates a ticket for a contact (contactId and subject), or from a conversation (conversationId: its contact, and its subject when none is given). A conversation has one ticket at most. Use list_ticket_forms first when the workspace uses forms. Pass an idempotencyKey to retry safely.",
  },
  {
    name: "update_ticket",
    operationId: "updateTicket",
    title: "Update a ticket",
    description: "Updates a ticket.",
    reachesContact: true,
  },
  {
    name: "list_ticket_comments",
    operationId: "listTicketComments",
    title: "Read the comments of a ticket",
    description:
      "Comments of a ticket, most recent first: replies to the contact and internal notes (internal: true).",
  },
  {
    name: "add_ticket_comment",
    operationId: "createTicketComment",
    title: "Comment on a ticket",
    description:
      "Comments on a ticket, as a reply to the contact written as the support team, or as an internal note for the team.",
    reachesContact: true,
  },
  {
    name: "list_ticket_forms",
    operationId: "listTicketForms",
    title: "List ticket forms",
    description: "Ticket forms and their fields: what to fill in formData when creating a ticket.",
  },

  // ---- Help center ----
  {
    name: "search_articles",
    operationId: "searchArticles",
    title: "Search help center articles",
    description:
      "Articles whose title or body contains the text, most recently updated first, 20 at most, without their body (use get_article). Search here before answering a contact. Limited to 60 searches a minute per workspace.",
  },
  {
    name: "list_articles",
    operationId: "listArticles",
    title: "List help center articles",
    description:
      "Articles, most recently created first, without their body (use get_article). Filter by collection, status, visibility (public, or internal: the team and the AI agent only) or exact slug.",
  },
  {
    name: "get_article",
    operationId: "getArticle",
    title: "Get an article",
    description: "One article with its Markdown body, status, visibility and collection.",
  },
  {
    name: "create_article",
    operationId: "createArticle",
    title: "Create an article",
    description:
      "Creates a help center article as a draft, with a Markdown body. Nobody sees it until publish_article. Pass an idempotencyKey to retry safely.",
  },
  {
    name: "update_article",
    operationId: "updateArticle",
    title: "Update an article",
    description:
      "Changes the title, Markdown body, collection, visibility or tags of an article. Only the fields given change. A published article changes at once for readers and for the AI agent.",
    reachesContact: true,
  },
  {
    name: "publish_article",
    operationId: "publishArticle",
    title: "Publish an article",
    description: "Publishes an article.",
    idempotent: true,
    reachesContact: true,
  },
  {
    name: "unpublish_article",
    operationId: "unpublishArticle",
    title: "Unpublish an article",
    description: "Takes an article back to draft: readers and the AI agent no longer see it.",
    idempotent: true,
  },
  {
    name: "list_collections",
    operationId: "listCollections",
    title: "List help center collections",
    description: "Collections of the help center, oldest first; parentId gives the tree.",
  },
  {
    name: "get_article_translation",
    operationId: "getArticleTranslation",
    title: "Get the translation of an article",
    description: "The translation of an article in one language (en, fr, es or de), with its status.",
  },
  {
    name: "put_article_translation",
    operationId: "putArticleTranslation",
    title: "Write the translation of an article",
    description:
      "Creates or replaces the translation of an article in one language (en, fr, es or de), as a draft: publish it with publish_article_translation. Not for the help center's default language: update the article itself.",
  },
  {
    name: "publish_article_translation",
    operationId: "publishArticleTranslation",
    title: "Publish the translation of an article",
    description: "Publishes a translation of an article.",
    idempotent: true,
    reachesContact: true,
  },
  {
    name: "list_saved_replies",
    operationId: "listSnippets",
    title: "List saved replies",
    description:
      "Replies the team reuses, with their text: answer with them as the team does.",
  },
];

const IDEMPOTENCY_KEY_ARGUMENT = "idempotencyKey";

const IDEMPOTENCY_KEY_SCHEMA: JsonSchema = {
  type: "string",
  minLength: 1,
  maxLength: MAX_IDEMPOTENCY_KEY_LENGTH,
  description:
    "Optional. A unique value of your choice (a UUID). If you retry this call after a timeout or an error, send the same value: the first result is returned instead of acting twice. Kept 24 hours.",
};

export type ToolAnnotations = {
  title: string;
  readOnlyHint: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  // true when the tool reaches someone outside the team: the contact, the readers of the help center
  openWorldHint: boolean;
};

export type McpTool = {
  name: string;
  title: string;
  description: string;
  inputSchema: JsonSchema;
  annotations: ToolAnnotations;
  route: ApiRoute;
  // Where each argument goes in the route's input
  pathKeys: Set<string>;
  queryKeys: Set<string>;
  bodyKeys: Set<string>;
  acceptsIdempotencyKey: boolean;
};

type Part = { properties: Record<string, JsonSchema>; required: string[]; defs: JsonSchema };

function part(schema: ApiRoute["input"]["path"]): Part {
  if (!schema) {
    return { properties: {}, required: [], defs: {} };
  }
  const json = inputSchema(schema);
  if (json.type !== "object") {
    throw new Error("A route input used by an MCP tool must be an object");
  }
  return {
    properties: (json.properties ?? {}) as Record<string, JsonSchema>,
    required: (json.required ?? []) as string[],
    defs: (json.$defs ?? {}) as JsonSchema,
  };
}

/**
 * What a tool tells the agent. A tool that reaches the contact ends with the description of
 * the route it runs, so what is said about what is sent is the API's own and cannot drift from
 * it. The route speaks of the `Idempotency-Key` header: the tool's argument is `idempotencyKey`.
 */
function describe(spec: ToolSpec, route: ApiRoute): string {
  if (!spec.reachesContact || !route.description) {
    return spec.description;
  }
  return `${spec.description} ${route.description.replaceAll("Idempotency-Key", IDEMPOTENCY_KEY_ARGUMENT)}`;
}

function buildTool(spec: ToolSpec): McpTool {
  const route = getRoute(spec.operationId);
  if (!route) {
    throw new Error(`MCP tool ${spec.name}: no API route ${spec.operationId}`);
  }
  const path = part(route.input.path);
  const query = part(route.input.query);
  const body = part(route.input.body);
  const acceptsIdempotencyKey = route.kind === "write" && route.idempotent === true;

  const properties: Record<string, JsonSchema> = {};
  const names = [path, query, body].flatMap((p) => Object.keys(p.properties));
  if (acceptsIdempotencyKey) {
    names.push(IDEMPOTENCY_KEY_ARGUMENT);
  }
  if (new Set(names).size !== names.length) {
    throw new Error(`MCP tool ${spec.name}: two parameters of ${spec.operationId} share a name`);
  }
  for (const p of [path, query, body]) {
    Object.assign(properties, p.properties);
  }
  if (acceptsIdempotencyKey) {
    properties[IDEMPOTENCY_KEY_ARGUMENT] = IDEMPOTENCY_KEY_SCHEMA;
  }
  const defs = { ...path.defs, ...query.defs, ...body.defs };
  const required = [
    ...Object.keys(path.properties),
    ...query.required,
    ...body.required,
  ];

  const changes = route.method !== "POST" || spec.idempotent === true;
  const openWorldHint = spec.reachesContact === true;
  const annotations: ToolAnnotations =
    route.kind === "read"
      ? { title: spec.title, readOnlyHint: true, openWorldHint }
      : {
          title: spec.title,
          readOnlyHint: false,
          // Replaces or removes something: an update, a removal, an unpublication
          destructiveHint:
            route.method !== "POST" ||
            spec.operationId.startsWith("unpublish") ||
            spec.destructive === true,
          idempotentHint: changes,
          openWorldHint,
        };

  return {
    name: spec.name,
    title: spec.title,
    description: describe(spec, route),
    inputSchema: {
      type: "object",
      properties,
      ...(required.length > 0 ? { required } : {}),
      additionalProperties: false,
      ...(Object.keys(defs).length > 0 ? { $defs: defs } : {}),
    },
    annotations,
    route,
    pathKeys: new Set(Object.keys(path.properties)),
    queryKeys: new Set(Object.keys(query.properties)),
    bodyKeys: new Set(Object.keys(body.properties)),
    acceptsIdempotencyKey,
  };
}

let built: McpTool[] | null = null;

/** Every tool, built once per runtime instance. */
export function mcpTools(): McpTool[] {
  built ??= SPECS.map(buildTool);
  return built;
}

export function findTool(name: string): McpTool | undefined {
  return mcpTools().find((tool) => tool.name === name);
}

export { IDEMPOTENCY_KEY_ARGUMENT };
