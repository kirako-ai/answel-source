// Contacts (#33): the `visitors` table, called "contacts" in the API as in the interface
// (decision of 2026-12-13). A contact created by a key, or found by the upsert through its
// externalUserId, is considered verified: the request comes from the customer's own server,
// which knows its users. A contact found by e-mail, or updated by id, keeps its state: it may
// be a widget visitor who typed an address nobody checked.
//
// E-mails are stored and looked up lowercase (`normalizeEmail`), as the e-mail channel does.

import { z } from "zod";
import { toWidgetLanguage } from "@answel/types";
import type { Doc, Id } from "../../_generated/dataModel";
import type { MutationCtx } from "../../_generated/server";
import { startDataDeletion } from "../../dataDeletion";
import { recordVisitorEvent } from "../../events";
import { buildVisitorExport } from "../../privacy";
import { normalizeEmail } from "../../utils/strings";
import {
  collectCustomAttributeChanges,
  collectStateChanges,
  formatReadableVisitorId,
  generateServerVisitorSessionId,
  hasTrustedEmail,
  mergeCustomAttributes,
  scheduleSeriesTriggerChanges,
} from "../../visitors/helpers";
import { emitContactIdentifiedIfNew, isIdentifiedContact } from "../../webhooks/emit";
import { apiError } from "../errors";
import {
  attributeKey,
  idParam,
  listOf,
  loadOwned,
  paginate,
  paginationQuery,
  readRoute,
  respond,
  writeRoute,
  type ApiCallContext,
} from "../route";
import { serializeContact, serializeContactEvent, withIsoDates } from "../serializers";

const SEARCH_HITS = 20;
const MAX_ATTRIBUTES = 100;

const contactIdPath = z.object({ contactId: idParam("Id of the contact.") });

const primitive = z.union([z.string().max(10_000), z.number(), z.boolean(), z.null()]);
const attributeValue = z.union([
  primitive,
  z.array(primitive).max(100),
  z.record(
    attributeKey,
    z.union([primitive, z.array(primitive).max(100), z.record(attributeKey, primitive)])
  ),
]);
const customAttributes = z
  .record(attributeKey, attributeValue)
  .refine((value) => Object.keys(value).length <= MAX_ATTRIBUTES, {
    message: `At most ${MAX_ATTRIBUTES} attributes per request`,
  })
  .describe(
    "Merged into the contact's attributes: keys not given are kept. A key set to null is removed."
  );

const email = z.email().max(320).transform(normalizeEmail);
const language = z
  .string()
  .refine((value) => toWidgetLanguage(value) !== null, "One of en, fr, es, de")
  .describe("Language of the widget for this contact: en, fr, es or de.");

const contactFields = {
  name: z.string().trim().min(1).max(200).nullable().optional(),
  email: email.nullable().optional(),
  externalUserId: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .optional()
    .describe("Id of the user in your own system."),
  language: language.optional(),
  customAttributes: customAttributes.optional(),
};

type ContactChanges = {
  name?: string | null;
  email?: string | null;
  externalUserId?: string;
  language?: string;
  customAttributes?: Record<string, unknown>;
};

/**
 * The oldest contact whose e-mail is trusted (set by the e-mail channel or the API, #276). An
 * address only typed in a widget by an anonymous visitor does not count: it neither blocks the
 * creation of a contact with that address nor is it updated or reused by the API. The team sees
 * both contacts.
 */
async function findByEmail(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  value: string
): Promise<Doc<"visitors"> | null> {
  const normalized = normalizeEmail(value);
  for await (const candidate of ctx.db
    .query("visitors")
    .withIndex("by_email", (q) => q.eq("workspaceId", workspaceId).eq("email", normalized))) {
    if (hasTrustedEmail(candidate)) {
      return candidate;
    }
  }
  return null;
}

async function findByExternalUserId(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  value: string
): Promise<Doc<"visitors"> | null> {
  return await ctx.db
    .query("visitors")
    .withIndex("by_external_user_id", (q) =>
      q.eq("workspaceId", workspaceId).eq("externalUserId", value)
    )
    .first();
}

/**
 * No merge through the API: a trusted e-mail or an external id held by another contact is
 * refused. An e-mail only typed in a widget is not held (#276).
 */
async function assertIdentityFree(
  ctx: MutationCtx,
  api: ApiCallContext,
  contactId: Id<"visitors"> | null,
  changes: ContactChanges
): Promise<void> {
  if (changes.email) {
    const holder = await findByEmail(ctx, api.workspaceId, changes.email);
    if (holder && holder._id !== contactId) {
      throw apiError(409, "contact_email_taken", "Another contact has this e-mail.", "email");
    }
  }
  if (changes.externalUserId) {
    const holder = await findByExternalUserId(ctx, api.workspaceId, changes.externalUserId);
    if (holder && holder._id !== contactId) {
      throw apiError(
        409,
        "contact_external_user_id_taken",
        "Another contact has this externalUserId.",
        "externalUserId"
      );
    }
  }
}

/**
 * Applies changes to a contact as `visitors:identify` does: attributes merged, and the series
 * that start on a changed attribute or e-mail are triggered. `verify` marks the identity as
 * verified (contact found by its externalUserId).
 */
async function applyContactChanges(
  ctx: MutationCtx,
  visitor: Doc<"visitors">,
  changes: ContactChanges,
  verify: boolean
): Promise<void> {
  const next = {
    email: changes.email === undefined ? visitor.email : (changes.email ?? undefined),
    name: changes.name === undefined ? visitor.name : (changes.name ?? undefined),
    externalUserId: changes.externalUserId ?? visitor.externalUserId,
  };
  const stateChanges = collectStateChanges(
    { email: visitor.email, name: visitor.name, externalUserId: visitor.externalUserId },
    next
  );
  const attributeChanges = collectCustomAttributeChanges(
    visitor.customAttributes as Record<string, unknown> | undefined,
    changes.customAttributes
  );
  const now = Date.now();
  // An e-mail the API sets is trusted for inbound e-mail (#269). One it only repeats keeps its
  // provenance: a contact found by an address typed in a widget does not become trusted.
  const setsNewEmail = typeof changes.email === "string" && changes.email !== visitor.email;
  await ctx.db.patch(visitor._id, {
    ...next,
    ...(setsNewEmail ? { emailProvenance: { email: changes.email!, source: "api" as const } } : {}),
    ...(changes.language ? { language: toWidgetLanguage(changes.language) ?? undefined } : {}),
    customAttributes: mergeCustomAttributes(visitor.customAttributes, changes.customAttributes),
    ...(verify
      ? { identityVerified: true, identityVerifiedAt: visitor.identityVerifiedAt ?? now }
      : {}),
  });
  await scheduleSeriesTriggerChanges(ctx, {
    workspaceId: visitor.workspaceId,
    visitorId: visitor._id,
    source: "visitor_state_changed",
    changes: stateChanges,
  });
  await scheduleSeriesTriggerChanges(ctx, {
    workspaceId: visitor.workspaceId,
    visitorId: visitor._id,
    source: "visitor_attribute_changed",
    changes: attributeChanges,
  });
  await emitContactIdentifiedIfNew(ctx, isIdentifiedContact(visitor), visitor._id);
}

async function createContact(
  ctx: MutationCtx,
  api: ApiCallContext,
  changes: ContactChanges
): Promise<Doc<"visitors">> {
  const now = Date.now();
  const visitorId = await ctx.db.insert("visitors", {
    // A contact created by the API has no widget session yet. Random, so that it cannot be guessed
    sessionId: generateServerVisitorSessionId("api"),
    workspaceId: api.workspaceId,
    ...(changes.email
      ? { email: changes.email, emailProvenance: { email: changes.email, source: "api" as const } }
      : {}),
    ...(changes.name ? { name: changes.name } : {}),
    ...(changes.externalUserId ? { externalUserId: changes.externalUserId } : {}),
    ...(changes.language ? { language: toWidgetLanguage(changes.language) ?? undefined } : {}),
    customAttributes: mergeCustomAttributes(undefined, changes.customAttributes),
    identityVerified: true,
    identityVerifiedAt: now,
    createdAt: now,
  });
  await ctx.db.patch(visitorId, { readableId: formatReadableVisitorId(visitorId) });
  const visitor = (await ctx.db.get(visitorId))!;
  const stateChanges = collectStateChanges(
    {},
    { email: visitor.email, name: visitor.name, externalUserId: visitor.externalUserId }
  );
  await scheduleSeriesTriggerChanges(ctx, {
    workspaceId: api.workspaceId,
    visitorId,
    source: "visitor_state_changed",
    changes: stateChanges,
  });
  await scheduleSeriesTriggerChanges(ctx, {
    workspaceId: api.workspaceId,
    visitorId,
    source: "visitor_attribute_changed",
    changes: collectCustomAttributeChanges(undefined, changes.customAttributes),
  });
  await emitContactIdentifiedIfNew(ctx, false, visitorId);
  return visitor;
}

export const contactRoutes = [
  readRoute({
    operationId: "listContacts",
    method: "GET",
    path: "/v1/contacts",
    tag: "Contacts",
    summary: "List contacts",
    description:
      "Most recently created first. Filter by e-mail or by your own user id. The e-mail filter is a read: it also returns contacts whose address was only typed in the widget and never checked, next to the one created by your server, so that you see every contact with this address.",
    input: {
      query: z
        .object({
          ...paginationQuery,
          email: z.string().min(1).max(320).optional(),
          externalUserId: z.string().min(1).max(255).optional(),
        })
        .strict(),
    },
    response: "ContactList",
    handler: async (ctx, api, input) => {
      const { externalUserId } = input.query;
      const byEmail = input.query.email ? normalizeEmail(input.query.email) : undefined;
      const query = externalUserId
        ? ctx.db
            .query("visitors")
            .withIndex("by_external_user_id", (q) =>
              q.eq("workspaceId", api.workspaceId).eq("externalUserId", externalUserId)
            )
        : byEmail
          ? ctx.db
              .query("visitors")
              .withIndex("by_email", (q) =>
                q.eq("workspaceId", api.workspaceId).eq("email", byEmail)
              )
          : ctx.db
              .query("visitors")
              .withIndex("by_workspace", (q) => q.eq("workspaceId", api.workspaceId));
      const { page, nextCursor } = await paginate(query.order("desc"), input.query);
      const contacts = page.filter(
        (visitor) =>
          visitor.workspaceId === api.workspaceId && (!byEmail || visitor.email === byEmail)
      );
      return listOf(contacts.map(serializeContact), nextCursor);
    },
  }),

  readRoute({
    operationId: "searchContacts",
    method: "GET",
    path: "/v1/contacts/search",
    tag: "Contacts",
    summary: "Search contacts by name or e-mail",
    description: `Full-text search, ${SEARCH_HITS * 2} results at most, best matches first. Counts against the search rate limit.`,
    input: { query: z.object({ q: z.string().trim().min(1).max(200) }).strict() },
    response: "ContactList",
    rateLimit: "search",
    handler: async (ctx, api, input) => {
      const [byName, byEmail] = await Promise.all([
        ctx.db
          .query("visitors")
          .withSearchIndex("search_visitors", (q) =>
            q.search("name", input.query.q).eq("workspaceId", api.workspaceId)
          )
          .take(SEARCH_HITS),
        ctx.db
          .query("visitors")
          .withSearchIndex("search_visitors_email", (q) =>
            q.search("email", input.query.q).eq("workspaceId", api.workspaceId)
          )
          .take(SEARCH_HITS),
      ]);
      const seen = new Set<string>();
      const contacts = [];
      for (const visitor of [...byName, ...byEmail]) {
        if (visitor.workspaceId === api.workspaceId && !seen.has(visitor._id)) {
          seen.add(visitor._id);
          contacts.push(serializeContact(visitor));
        }
      }
      return listOf(contacts);
    },
  }),

  readRoute({
    operationId: "getContact",
    method: "GET",
    path: "/v1/contacts/{contactId}",
    tag: "Contacts",
    summary: "Get a contact",
    input: { path: contactIdPath },
    response: "Contact",
    handler: async (ctx, api, input) =>
      serializeContact(await loadOwned(ctx, api, "visitors", input.path.contactId, "Contact")),
  }),

  writeRoute({
    operationId: "upsertContact",
    method: "POST",
    path: "/v1/contacts",
    tag: "Contacts",
    summary: "Create or update a contact",
    description:
      "Finds the contact by externalUserId, else by e-mail, and updates it (200); creates it otherwise (201). To sync your users from your own backend. A contact created, or found by externalUserId, is marked identityVerified; one found by e-mail keeps its state. Only a contact whose e-mail is trusted (set by your server through this API, or by the e-mail channel) is found by e-mail: an address only typed in the widget by a visitor is ignored, and a new contact is created, so that nobody can block or take over a contact by typing its address. Two contacts are never merged: a trusted e-mail held by another contact, including a contact found by e-mail that already has another externalUserId, is refused (409 contact_email_taken). E-mails are compared lowercase.",
    input: {
      body: z
        .object(contactFields)
        .strict()
        .refine((body) => Boolean(body.externalUserId || body.email), {
          message: "Give externalUserId or email",
          path: ["externalUserId"],
        }),
    },
    response: "Contact",
    successStatus: 201,
    otherStatuses: [200],
    idempotent: true,
    handler: async (ctx, api, input) => {
      const body = input.body;
      const byExternalUserId = body.externalUserId
        ? await findByExternalUserId(ctx, api.workspaceId, body.externalUserId)
        : null;
      const byEmail =
        !byExternalUserId && body.email
          ? await findByEmail(ctx, api.workspaceId, body.email)
          : null;
      // Found by e-mail, but already another user of the customer's system: not the same person
      if (
        byEmail &&
        body.externalUserId &&
        byEmail.externalUserId !== undefined &&
        byEmail.externalUserId !== body.externalUserId
      ) {
        throw apiError(
          409,
          "contact_email_taken",
          "Another contact, with another externalUserId, has this e-mail.",
          "email"
        );
      }
      const existing = byExternalUserId ?? byEmail;
      await assertIdentityFree(ctx, api, existing?._id ?? null, body);
      if (existing) {
        await applyContactChanges(ctx, existing, body, existing === byExternalUserId);
        return respond(200, serializeContact((await ctx.db.get(existing._id))!));
      }
      return respond(201, serializeContact(await createContact(ctx, api, body)));
    },
  }),

  writeRoute({
    operationId: "updateContact",
    method: "PATCH",
    path: "/v1/contacts/{contactId}",
    tag: "Contacts",
    summary: "Update a contact",
    description:
      "Only the fields given change. Custom attributes are merged. Does not change identityVerified.",
    input: { path: contactIdPath, body: z.object(contactFields).strict() },
    response: "Contact",
    handler: async (ctx, api, input) => {
      const visitor = await loadOwned(ctx, api, "visitors", input.path.contactId, "Contact");
      await assertIdentityFree(ctx, api, visitor._id, input.body);
      await applyContactChanges(ctx, visitor, input.body, false);
      return serializeContact((await ctx.db.get(visitor._id))!);
    },
  }),

  writeRoute({
    operationId: "deleteContact",
    method: "DELETE",
    path: "/v1/contacts/{contactId}",
    tag: "Contacts",
    summary: "Delete a contact and all their data",
    description:
      "For a GDPR erasure request. The contact is gone at once; conversations, tickets, events and files are erased in the background, as from the app. Allowed while the workspace is read-only.",
    input: { path: contactIdPath },
    response: "ContactDeletion",
    successStatus: 202,
    allowReadOnlyWorkspace: true,
    handler: async (ctx, api, input) => {
      const visitor = await loadOwned(ctx, api, "visitors", input.path.contactId, "Contact");
      const jobId = await startDataDeletion(ctx, {
        scope: "visitor",
        workspaceId: api.workspaceId,
        visitorId: visitor._id,
        reason: "visitor_request",
        requestedBy: api.actorId,
      });
      return { object: "contact", id: visitor._id, deleted: true, deletionJobId: jobId };
    },
  }),

  readRoute({
    operationId: "exportContact",
    method: "GET",
    path: "/v1/contacts/{contactId}/export",
    tag: "Contacts",
    summary: "Export all the data of a contact",
    description: "For a GDPR access request: the same document as the export from the app.",
    input: { path: contactIdPath },
    response: "ContactExport",
    handler: async (ctx, api, input) => {
      const visitor = await loadOwned(ctx, api, "visitors", input.path.contactId, "Contact");
      const document = withIsoDates(await buildVisitorExport(ctx, visitor)) as Record<
        string,
        unknown
      >;
      return { object: "contact_export", ...document };
    },
  }),

  writeRoute({
    operationId: "createContactEvent",
    method: "POST",
    path: "/v1/contacts/{contactId}/events",
    tag: "Contacts",
    summary: "Send an event for a contact",
    description:
      "An event from your server (payment, cancellation...). Like an event from the widget, it can complete checklist tasks and start or resume series.",
    input: {
      path: contactIdPath,
      body: z
        .object({
          name: z.string().trim().min(1).max(200),
          properties: z
            .record(
              attributeKey,
              z.union([primitive, z.array(z.union([z.string(), z.number()])).max(100)])
            )
            .optional(),
          url: z.url().max(2000).optional(),
        })
        .strict(),
    },
    response: "ContactEvent",
    successStatus: 201,
    idempotent: true,
    handler: async (ctx, api, input) => {
      const visitor = await loadOwned(ctx, api, "visitors", input.path.contactId, "Contact");
      const eventId = await recordVisitorEvent(ctx, {
        workspaceId: api.workspaceId,
        visitorId: visitor._id,
        name: input.body.name,
        properties: input.body.properties,
        url: input.body.url,
      });
      return serializeContactEvent((await ctx.db.get(eventId))!);
    },
  }),

  readRoute({
    operationId: "listContactEvents",
    method: "GET",
    path: "/v1/contacts/{contactId}/events",
    tag: "Contacts",
    summary: "List the events of a contact",
    description: "Most recent first: events you sent and those the widget records (page views...).",
    input: { path: contactIdPath, query: z.object(paginationQuery).strict() },
    response: "ContactEventList",
    handler: async (ctx, api, input) => {
      const visitor = await loadOwned(ctx, api, "visitors", input.path.contactId, "Contact");
      const { page, nextCursor } = await paginate(
        ctx.db
          .query("events")
          .withIndex("by_visitor", (q) => q.eq("visitorId", visitor._id))
          .order("desc"),
        input.query
      );
      return listOf(page.map(serializeContactEvent), nextCursor);
    },
  }),
];
