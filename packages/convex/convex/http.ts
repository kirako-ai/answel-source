import { httpRouter, makeFunctionReference, type FunctionReference } from "convex/server";
import { ConvexError } from "convex/values";
import { httpAction } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { auth } from "./authConvex";
import { withReplayableOAuthSignIn } from "./oauthSignInReplay";
import { API_PATH_PREFIX, handlePublicApiRequest } from "./publicApi/handler";
import { MCP_PATH, handleMcpRequest } from "./mcp/server";
import { OAUTH_GET_PATHS, OAUTH_POST_PATHS, handleOAuthRequest } from "./mcp/oauthServer";
import { readSvixHeaders, verifySvixSignature } from "./lib/resendWebhook";
import { extractEmailAddress } from "./emailChannel";
import { DEFAULT_WIDGET_LANGUAGE, toWidgetLanguage } from "@answel/types";
import { UNSUBSCRIBE_PATH, renderUnsubscribePage, workspaceIdFromTags } from "./lib/emailDelivery";

const CONVEX_URL = process.env.CONVEX_CLOUD_URL ?? process.env.VITE_CONVEX_URL ?? "";
// Webhook settings are read at call time, so a change in the Convex dashboard applies at once.
function readEnv(name: string): string {
  return process.env[name]?.trim() ?? "";
}
// Enforce signatures by default; set ENFORCE_WEBHOOK_SIGNATURES=false to opt out in local dev.
function webhookSignaturesEnforced(): boolean {
  return process.env.ENFORCE_WEBHOOK_SIGNATURES !== "false";
}
function webhookMaxAgeSeconds(): number {
  const parsed = Number.parseInt(process.env.WEBHOOK_MAX_AGE_SECONDS ?? "300", 10);
  return Number.isFinite(parsed) ? parsed : 300;
}
const PUBLIC_DISCOVERY_ALLOWED_ORIGINS = (process.env.ANSWEL_PUBLIC_CORS_ORIGINS ?? "")
  .split(",")
  .map((origin: string) => origin.trim())
  .filter((origin: string) => origin.length > 0);

function isLocalDevOrigin(origin: string): boolean {
  try {
    const parsed = new URL(origin);
    return (
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") &&
      (parsed.protocol === "http:" || parsed.protocol === "https:")
    );
  } catch {
    return false;
  }
}

function isPublicDiscoveryOriginAllowed(origin: string | null): boolean {
  if (!origin) {
    return false;
  }

  if (PUBLIC_DISCOVERY_ALLOWED_ORIGINS.length > 0) {
    return PUBLIC_DISCOVERY_ALLOWED_ORIGINS.includes(origin);
  }

  return isLocalDevOrigin(origin);
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

// Each Resend webhook has its own signing secret: `secretName` names the variable holding it.
async function ensureWebhookSignature(
  rawBody: string,
  request: Request,
  secretName: string,
  routePath: string
): Promise<Response | null> {
  const secret = readEnv(secretName);
  if (!secret) {
    if (webhookSignaturesEnforced()) {
      console.error(`Webhook signature enforcement enabled but ${secretName} is not configured`);
      return jsonResponse({ error: "Webhook configuration error" }, 401);
    }
    return null;
  }

  const headers = readSvixHeaders(request.headers);
  if (!headers.signature) {
    console.error(`Missing webhook signature for ${routePath}`);
    return jsonResponse({ error: "Missing signature" }, 401);
  }

  const isValid = await verifySvixSignature(rawBody, headers, secret, webhookMaxAgeSeconds());
  if (!isValid) {
    console.error(`Invalid webhook signature for ${routePath}`);
    return jsonResponse({ error: "Invalid signature" }, 401);
  }

  return null;
}

const http = httpRouter();

// Convex Auth HTTP routes. The OAuth sign-in start answers a repeated request for the same
// verifier with the first response, so a duplicate load cannot cause "Invalid state".
auth.addHttpRoutes(withReplayableOAuthSignIn(http));

function getCorsHeaders(
  origin: string | null,
  options?: {
    allowMethods?: string;
    allowHeaders?: string;
  }
): Record<string, string> {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Methods": options?.allowMethods ?? "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": options?.allowHeaders ?? "Content-Type, X-Workspace-Id",
    Vary: "Origin",
  };

  // Only set Access-Control-Allow-Origin if an origin is provided
  // Never fall back to wildcard "*"
  if (origin) {
    headers["Access-Control-Allow-Origin"] = origin;
  }

  return headers;
}

type DiscoveryMetadata = {
  version: string;
  name: string;
  features: unknown;
  signupMode?: "invite-only" | "domain-allowlist";
};

type PublicQueryRef<Args extends Record<string, unknown>, Return> = FunctionReference<
  "query",
  "public",
  Args,
  Return
>;

type MutationRef<
  Visibility extends "public" | "internal",
  Args extends Record<string, unknown>,
  Return = unknown,
> = FunctionReference<"mutation", Visibility, Args, Return>;

type GetEmailConfigByForwardingAddressArgs = {
  forwardingAddress: string;
};

type IsInboundEmailAlreadyProcessedArgs = {
  workspaceId: Id<"workspaces">;
  messageId: string;
};

type InboundAttachment = {
  filename: string;
  contentType: string;
  size: number;
  storageId?: Id<"_storage">;
};

type ProcessForwardedEmailArgs = {
  workspaceId: Id<"workspaces">;
  forwarderEmail: string;
  originalFrom: string;
  to: string[];
  subject: string;
  textBody?: string;
  htmlBody?: string;
  messageId: string;
  attachments?: InboundAttachment[];
};

type ProcessInboundEmailArgs = {
  workspaceId: Id<"workspaces">;
  from: string;
  to: string[];
  cc?: string[];
  subject: string;
  textBody?: string;
  htmlBody?: string;
  messageId: string;
  inReplyTo?: string;
  references?: string[];
  attachments?: InboundAttachment[];
};

type UpdateDeliveryStatusByExternalIdArgs = {
  externalEmailId: string;
  status: "delivered" | "bounced";
};

const GET_METADATA_REF = makeFunctionReference<"query", Record<string, never>, DiscoveryMetadata>(
  "discovery:getMetadata"
) as PublicQueryRef<Record<string, never>, DiscoveryMetadata>;

type InternalQueryRef<Args extends Record<string, unknown>, Return> = FunctionReference<
  "query",
  "internal",
  Args,
  Return
>;

const GET_EMAIL_CONFIG_BY_FORWARDING_ADDRESS_REF = makeFunctionReference<
  "query",
  GetEmailConfigByForwardingAddressArgs,
  Doc<"emailConfigs"> | null
>("emailChannel:getEmailConfigByForwardingAddress") as unknown as InternalQueryRef<
  GetEmailConfigByForwardingAddressArgs,
  Doc<"emailConfigs"> | null
>;

const IS_INBOUND_EMAIL_ALREADY_PROCESSED_REF = makeFunctionReference<
  "query",
  IsInboundEmailAlreadyProcessedArgs,
  boolean
>("emailChannel:isInboundEmailAlreadyProcessed") as unknown as InternalQueryRef<
  IsInboundEmailAlreadyProcessedArgs,
  boolean
>;

const PROCESS_FORWARDED_EMAIL_REF = makeFunctionReference<
  "mutation",
  ProcessForwardedEmailArgs,
  Record<string, unknown>
>("emailChannel:processForwardedEmail") as unknown as MutationRef<
  "internal",
  ProcessForwardedEmailArgs,
  Record<string, unknown>
>;

const PROCESS_INBOUND_EMAIL_REF = makeFunctionReference<
  "mutation",
  ProcessInboundEmailArgs,
  Record<string, unknown>
>("emailChannel:processInboundEmail") as unknown as MutationRef<
  "internal",
  ProcessInboundEmailArgs,
  Record<string, unknown>
>;

const UPDATE_DELIVERY_STATUS_BY_EXTERNAL_ID_REF = makeFunctionReference<
  "mutation",
  UpdateDeliveryStatusByExternalIdArgs,
  unknown
>("emailChannel:updateDeliveryStatusByExternalId") as unknown as MutationRef<
  "internal",
  UpdateDeliveryStatusByExternalIdArgs
>;

type ApplyDeliveryEventArgs = {
  type: string;
  messageId?: string;
  to: string[];
  workspaceId?: string;
  bounceType?: string;
};

const APPLY_DELIVERY_EVENT_REF = makeFunctionReference<"mutation", ApplyDeliveryEventArgs, unknown>(
  "emailDelivery:applyDeliveryEvent"
) as unknown as MutationRef<"internal", ApplyDeliveryEventArgs>;

/** Constant-time comparison of two secrets. */
function secretsMatch(given: string, expected: string): boolean {
  const a = new TextEncoder().encode(given);
  const b = new TextEncoder().encode(expected);
  let difference = a.length ^ b.length;
  for (let index = 0; index < b.length; index += 1) {
    difference |= (a[index] ?? 0) ^ b[index];
  }
  return difference === 0;
}

function recipientAddresses(entries: unknown): string[] {
  if (!Array.isArray(entries)) {
    return [];
  }
  return entries
    .map((entry) =>
      typeof entry === "string"
        ? entry
        : entry && typeof entry === "object"
          ? (entry as { emailAddress?: unknown }).emailAddress
          : undefined
    )
    .filter((value): value is string => typeof value === "string");
}

type UnsubscribePageResult = { workspaceName: string; unsubscribed: boolean } | null;

const GET_UNSUBSCRIBE_PAGE_REF = makeFunctionReference<
  "query",
  { token: string },
  UnsubscribePageResult
>("emailDelivery:getUnsubscribePage") as unknown as InternalQueryRef<
  { token: string },
  UnsubscribePageResult
>;

const UNSUBSCRIBE_BY_TOKEN_REF = makeFunctionReference<
  "mutation",
  { token: string; recipientId?: string },
  { workspaceName: string } | null
>("emailDelivery:unsubscribeByToken") as unknown as MutationRef<
  "internal",
  { token: string; recipientId?: string },
  { workspaceName: string } | null
>;

function htmlResponse(html: string, status = 200): Response {
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}

function getShallowRunQuery(ctx: { runQuery: unknown }) {
  return ctx.runQuery as <Args extends Record<string, unknown>, Return>(
    query: PublicQueryRef<Args, Return> | InternalQueryRef<Args, Return>,
    args: Args
  ) => Promise<Return>;
}

function getShallowRunMutation(ctx: { runMutation: unknown }) {
  return ctx.runMutation as <
    Visibility extends "public" | "internal",
    Args extends Record<string, unknown>,
    Return,
  >(
    mutation: MutationRef<Visibility, Args, Return>,
    args: Args
  ) => Promise<Return>;
}

http.route({
  path: "/.well-known/answel.json",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const origin = request.headers.get("origin");
    const allowOrigin = origin && isPublicDiscoveryOriginAllowed(origin) ? origin : null;
    const corsHeaders = getCorsHeaders(allowOrigin, {
      allowMethods: "GET, OPTIONS",
      allowHeaders: "Content-Type",
    });

    if (origin && !allowOrigin) {
      return new Response(JSON.stringify({ error: "Origin not allowed" }), {
        status: 403,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    try {
      const runQuery = getShallowRunQuery(ctx);
      const metadata = await runQuery(GET_METADATA_REF, {});
      const settings = metadata as {
        signupMode?: "invite-only" | "domain-allowlist";
      };

      return new Response(
        JSON.stringify({
          version: metadata.version,
          name: metadata.name,
          convexUrl: CONVEX_URL,
          features: metadata.features,
          signupMode: settings.signupMode,
        }),
        {
          headers: { "Content-Type": "application/json", ...corsHeaders },
        }
      );
    } catch (error) {
      console.error("Discovery endpoint error:", error);
      return new Response(JSON.stringify({ error: "Failed to retrieve instance metadata" }), {
        status: 500,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }
  }),
});

http.route({
  path: "/.well-known/answel.json",
  method: "OPTIONS",
  handler: httpAction(async (_, request) => {
    const origin = request.headers.get("origin");
    if (origin && !isPublicDiscoveryOriginAllowed(origin)) {
      return new Response(JSON.stringify({ error: "Origin not allowed" }), {
        status: 403,
        headers: { "Content-Type": "application/json" },
      });
    }

    return new Response(null, {
      headers: getCorsHeaders(origin && isPublicDiscoveryOriginAllowed(origin) ? origin : null, {
        allowMethods: "GET, OPTIONS",
        allowHeaders: "Content-Type",
      }),
    });
  }),
});

// Inbound e-mail (Resend receiving).
// The `email.received` webhook only carries metadata: the body, the headers and the
// attachments are fetched from the Resend API with RESEND_INBOUND_API_KEY, a key with full
// access (a sending-only key cannot read received e-mails).
// See: https://resend.com/docs/webhooks/emails/received
// and https://resend.com/docs/api-reference/emails/retrieve-received-email
const RESEND_API_BASE_URL = "https://api.resend.com";
// Larger attachments keep their name, type and size, without the file.
const MAX_INBOUND_ATTACHMENT_BYTES = 10 * 1024 * 1024;
// Above this, the HTML body is replaced by the text body to stay well under Convex's 1 MiB
// document limit.
const MAX_INBOUND_HTML_CHARS = 500_000;

type ResendReceivedEvent = {
  type?: string;
  data?: {
    email_id?: string;
    from?: string;
    to?: string[] | string;
    cc?: string[] | string;
    received_for?: string[] | string;
    message_id?: string;
    subject?: string;
  };
};

type ResendReceivedEmail = {
  id: string;
  from?: string;
  to?: string[];
  cc?: string[] | null;
  subject?: string | null;
  html?: string | null;
  text?: string | null;
  headers?: Record<string, string | string[]> | null;
  message_id?: string | null;
};

type ResendReceivedAttachment = {
  id: string;
  filename?: string | null;
  content_type?: string | null;
  size?: number | null;
  download_url?: string | null;
};

class ResendApiError extends Error {}

function toAddressList(value: string[] | string | null | undefined): string[] {
  if (!value) {
    return [];
  }
  return (Array.isArray(value) ? value : [value]).filter(
    (item): item is string => typeof item === "string" && item.trim().length > 0
  );
}

function readHeader(
  headers: Record<string, string | string[]> | null | undefined,
  name: string
): string | undefined {
  if (!headers) {
    return undefined;
  }
  const wanted = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === wanted) {
      return Array.isArray(value) ? value.join(" ") : value;
    }
  }
  return undefined;
}

async function resendGet<T>(apiKey: string, path: string): Promise<T> {
  const response = await fetch(`${RESEND_API_BASE_URL}${path}`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!response.ok) {
    throw new ResendApiError(`Resend API ${path} answered ${response.status}`);
  }
  return (await response.json()) as T;
}

async function storeInboundAttachments(
  ctx: { storage: { store: (blob: Blob) => Promise<Id<"_storage">> } },
  attachments: ResendReceivedAttachment[]
): Promise<InboundAttachment[]> {
  const stored: InboundAttachment[] = [];
  for (const attachment of attachments) {
    const item: InboundAttachment = {
      filename: attachment.filename || "attachment",
      contentType: attachment.content_type || "application/octet-stream",
      size: attachment.size ?? 0,
    };
    if (attachment.download_url && item.size <= MAX_INBOUND_ATTACHMENT_BYTES) {
      try {
        const file = await fetch(attachment.download_url);
        if (file.ok) {
          const blob = await file.blob();
          if (blob.size <= MAX_INBOUND_ATTACHMENT_BYTES) {
            item.storageId = await ctx.storage.store(blob);
            item.size = blob.size;
          }
        } else {
          console.error(`Inbound attachment download answered ${file.status}`);
        }
      } catch (error) {
        console.error("Inbound attachment download failed:", error);
      }
    }
    stored.push(item);
  }
  return stored;
}

http.route({
  path: "/api/email/inbound",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    try {
      const rawBody = await request.text();
      const signatureError = await ensureWebhookSignature(
        rawBody,
        request,
        "RESEND_INBOUND_WEBHOOK_SECRET",
        "/api/email/inbound"
      );
      if (signatureError) {
        return signatureError;
      }

      const event = JSON.parse(rawBody) as ResendReceivedEvent;
      if (event.type !== "email.received" || !event.data?.email_id) {
        return jsonResponse({ received: true, ignored: "unsupported_event" });
      }
      const data = event.data;
      const emailId = data.email_id as string;

      // Find the workspace from the recipient: envelope recipients first, then To and Cc.
      const recipients = [
        ...toAddressList(data.received_for),
        ...toAddressList(data.to),
        ...toAddressList(data.cc),
      ].map((address) => extractEmailAddress(address));
      const runQuery = getShallowRunQuery(ctx);
      let emailConfig: Doc<"emailConfigs"> | null = null;
      for (const address of new Set(recipients)) {
        emailConfig = await runQuery(GET_EMAIL_CONFIG_BY_FORWARDING_ADDRESS_REF, {
          forwardingAddress: address,
        });
        if (emailConfig) break;
      }

      // Unknown recipient or disabled channel: answer 200 so that Resend does not retry an
      // e-mail that will never be accepted.
      if (!emailConfig) {
        console.error(`Inbound e-mail ${emailId}: no workspace for its recipients`);
        return jsonResponse({ received: true, ignored: "unknown_recipient" });
      }
      if (!emailConfig.enabled) {
        return jsonResponse({ received: true, ignored: "email_channel_disabled" });
      }

      // Hook for #112: decide here what happens to an inbound e-mail sent to a read-only
      // workspace (subscription ended or unpaid), before anything is fetched or stored.

      const apiKey = readEnv("RESEND_INBOUND_API_KEY") || readEnv("RESEND_API_KEY");
      if (!apiKey) {
        console.error("Inbound e-mail: RESEND_INBOUND_API_KEY is not configured");
        return jsonResponse({ error: "Inbound e-mail is not configured" }, 500);
      }

      const email = await resendGet<ResendReceivedEmail>(
        apiKey,
        `/emails/receiving/${encodeURIComponent(emailId)}?html_format=cid`
      );

      const messageId =
        email.message_id ||
        data.message_id ||
        readHeader(email.headers, "message-id") ||
        `<${emailId}@inbound.resend>`;
      const runMutation = getShallowRunMutation(ctx);

      const alreadyProcessed = await runQuery(IS_INBOUND_EMAIL_ALREADY_PROCESSED_REF, {
        workspaceId: emailConfig.workspaceId,
        messageId,
      });
      if (alreadyProcessed) {
        return jsonResponse({ success: true, duplicate: true });
      }

      const attachmentList = await resendGet<{ data?: ResendReceivedAttachment[] }>(
        apiKey,
        `/emails/receiving/${encodeURIComponent(emailId)}/attachments?limit=100`
      );
      const attachments = await storeInboundAttachments(ctx, attachmentList.data ?? []);

      const from = email.from || data.from || "";
      const subject = email.subject ?? data.subject ?? "";
      const text = email.text ?? undefined;
      const html =
        email.html && (email.html.length <= MAX_INBOUND_HTML_CHARS || !text)
          ? email.html
          : undefined;
      const toAddresses = toAddressList(email.to ?? data.to);
      const ccAddresses = toAddressList(email.cc ?? data.cc);
      const inReplyTo = readHeader(email.headers, "in-reply-to")?.trim() || undefined;
      const referencesHeader = readHeader(email.headers, "references");
      const references = referencesHeader
        ? referencesHeader.split(/\s+/).filter(Boolean)
        : undefined;

      // Forwarded e-mail: the conversation belongs to the original sender.
      const isForwarded = /^fwd?:/i.test(subject) || /^------\s*forwarded/im.test(text || "");

      let result: Record<string, unknown>;
      if (isForwarded) {
        const originalFromMatch = (text || html || "").match(/from:\s*([^\n\r]+)/i);
        const originalFrom = originalFromMatch ? originalFromMatch[1].trim() : from;
        result = await runMutation(PROCESS_FORWARDED_EMAIL_REF, {
          workspaceId: emailConfig.workspaceId,
          forwarderEmail: from,
          originalFrom,
          to: toAddresses,
          subject,
          textBody: text,
          htmlBody: html,
          messageId,
          attachments,
        });
      } else {
        result = await runMutation(PROCESS_INBOUND_EMAIL_REF, {
          workspaceId: emailConfig.workspaceId,
          from,
          to: toAddresses,
          cc: ccAddresses.length > 0 ? ccAddresses : undefined,
          subject,
          textBody: text,
          htmlBody: html,
          messageId,
          inReplyTo,
          references,
          attachments,
        });
      }

      return jsonResponse({ success: true, ...result });
    } catch (error) {
      console.error("Email inbound webhook error:", error);
      // A Resend API failure is answered 502 so that Resend retries the webhook later.
      const status = error instanceof ResendApiError ? 502 : 500;
      return jsonResponse({ error: "Inbound e-mail processing failed" }, status);
    }
  }),
});

// Campaign and series e-mails (#25): SES delivery events, forwarded by an EventBridge API
// destination that sends the shared secret SES_EVENTS_SECRET in the x-answel-ses-secret header.
http.route({
  path: "/api/email/ses-events",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const secret = readEnv("SES_EVENTS_SECRET");
    if (!secret) {
      console.error("SES events: SES_EVENTS_SECRET is not configured");
      return jsonResponse({ error: "Not configured" }, 503);
    }
    if (!secretsMatch(request.headers.get("x-answel-ses-secret") ?? "", secret)) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }
    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return jsonResponse({ error: "Invalid JSON" }, 400);
    }
    // EventBridge wraps the SES event in `detail`
    const event = (body.detail ?? body) as {
      eventType?: unknown;
      mail?: { messageId?: unknown; tags?: unknown; destination?: unknown };
      bounce?: { bounceType?: unknown; bouncedRecipients?: unknown };
      complaint?: { complainedRecipients?: unknown };
      delivery?: { recipients?: unknown };
    };
    const type = typeof event.eventType === "string" ? event.eventType : "";
    if (type !== "Delivery" && type !== "Bounce" && type !== "Complaint") {
      return jsonResponse({ received: true });
    }
    const to =
      type === "Bounce"
        ? recipientAddresses(event.bounce?.bouncedRecipients)
        : type === "Complaint"
          ? recipientAddresses(event.complaint?.complainedRecipients)
          : recipientAddresses(event.delivery?.recipients);
    await getShallowRunMutation(ctx)(APPLY_DELIVERY_EVENT_REF, {
      type,
      messageId: typeof event.mail?.messageId === "string" ? event.mail.messageId : undefined,
      to,
      workspaceId: workspaceIdFromTags(event.mail?.tags) ?? undefined,
      bounceType: typeof event.bounce?.bounceType === "string" ? event.bounce.bounceType : undefined,
    });
    return jsonResponse({ received: true });
  }),
});

// Email Webhook Status (for delivery notifications from Resend)
http.route({
  path: "/api/email/webhook",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    try {
      // Verify webhook signature
      const rawBody = await request.text();
      const signatureError = await ensureWebhookSignature(
        rawBody,
        request,
        "RESEND_WEBHOOK_SECRET",
        "/api/email/webhook"
      );
      if (signatureError) {
        return signatureError;
      }

      const body = JSON.parse(rawBody);
      const { type, data } = body;

      // Handle delivery status events
      // See: https://resend.com/docs/webhooks/introduction
      if (type === "email.delivered" || type === "email.bounced" || type === "email.opened") {
        const externalEmailId = data?.email_id;
        if (externalEmailId) {
          // Map Resend event types to our delivery status
          const statusMap: Record<string, "delivered" | "bounced"> = {
            "email.delivered": "delivered",
            "email.bounced": "bounced",
          };

          const newStatus = statusMap[type];
          if (newStatus) {
            const runMutation = getShallowRunMutation(ctx);
            await runMutation(UPDATE_DELIVERY_STATUS_BY_EXTERNAL_ID_REF, {
              externalEmailId,
              status: newStatus,
            });
          }
        }
      }

      return new Response(JSON.stringify({ received: true }), {
        headers: { "Content-Type": "application/json" },
      });
    } catch (error) {
      console.error("Email webhook error:", error);
      return new Response(JSON.stringify({ error: "Internal server error" }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }
  }),
});

// Unsubscribe link of campaign and series e-mails (#25). GET shows a confirm button, so that link
// scanners do not unsubscribe anyone; POST unsubscribes, and also serves one-click unsubscribe
// (RFC 8058) from the List-Unsubscribe-Post header.
http.route({
  path: UNSUBSCRIBE_PATH,
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const url = new URL(request.url);
    const token = url.searchParams.get("token") ?? "";
    const language = toWidgetLanguage(url.searchParams.get("lang")) ?? DEFAULT_WIDGET_LANGUAGE;
    const page = await getShallowRunQuery(ctx)(GET_UNSUBSCRIBE_PAGE_REF, { token });
    if (!page) {
      return htmlResponse(renderUnsubscribePage({ kind: "invalid" }, language), 404);
    }
    if (page.unsubscribed) {
      return htmlResponse(
        renderUnsubscribePage({ kind: "done", workspaceName: page.workspaceName }, language)
      );
    }
    return htmlResponse(
      renderUnsubscribePage(
        {
          kind: "confirm",
          workspaceName: page.workspaceName,
          actionUrl: `${url.pathname}${url.search}`,
        },
        language
      )
    );
  }),
});

http.route({
  path: UNSUBSCRIBE_PATH,
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const url = new URL(request.url);
    const token = url.searchParams.get("token") ?? "";
    const recipientId = url.searchParams.get("r") ?? undefined;
    const language = toWidgetLanguage(url.searchParams.get("lang")) ?? DEFAULT_WIDGET_LANGUAGE;
    const result = await getShallowRunMutation(ctx)(UNSUBSCRIBE_BY_TOKEN_REF, {
      token,
      recipientId,
    });
    if (!result) {
      return htmlResponse(renderUnsubscribePage({ kind: "invalid" }, language), 404);
    }
    return htmlResponse(
      renderUnsubscribePage({ kind: "done", workspaceName: result.workspaceName }, language)
    );
  }),
});

type StripeWebhookArgs = { payload: string; signature: string };
type StripeWebhookResult = {
  status: "processed" | "ignored" | "invalid_signature" | "not_configured";
};

const HANDLE_STRIPE_WEBHOOK_REF = makeFunctionReference<
  "action",
  StripeWebhookArgs,
  StripeWebhookResult
>("billing/stripe:handleStripeWebhook") as unknown as FunctionReference<
  "action",
  "internal",
  StripeWebhookArgs,
  StripeWebhookResult
>;

// Stripe Billing webhook. The signature is checked in `billing/stripe:handleStripeWebhook`
// against STRIPE_WEBHOOK_SECRET, on the raw body.
http.route({
  path: "/api/stripe/webhook",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const signature = request.headers.get("stripe-signature");
    if (!signature) {
      return new Response(JSON.stringify({ error: "Missing Stripe signature" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }
    const payload = await request.text();
    const result = await ctx.runAction(HANDLE_STRIPE_WEBHOOK_REF, { payload, signature });
    if (result.status === "invalid_signature") {
      return new Response(JSON.stringify({ error: "Invalid Stripe signature" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (result.status === "not_configured") {
      return new Response(JSON.stringify({ error: "Billing is not configured" }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ received: true }), {
      headers: { "Content-Type": "application/json" },
    });
  }),
});

// Widget event batches (#148). navigator.sendBeacon and fetch(..., { mode: "no-cors" })
// post a text/plain JSON body, which needs no CORS preflight; the widget does not read
// the answer. The session token in the body is checked like on every widget mutation.
type TrackEventBatchArgs = {
  workspaceId: Id<"workspaces">;
  sessionToken: string;
  sessionId?: string;
  items: Array<Record<string, unknown>>;
};

const TRACK_EVENT_BATCH_FROM_HTTP_REF = makeFunctionReference<
  "mutation",
  TrackEventBatchArgs,
  { accepted: number }
>("events:trackBatchFromHttp") as unknown as MutationRef<
  "internal",
  TrackEventBatchArgs,
  { accepted: number }
>;

const MAX_WIDGET_EVENT_BODY_BYTES = 64 * 1024;

// A ConvexError thrown by runMutation keeps its data, as an object or as its JSON text.
function readErrorCode(error: unknown): string | undefined {
  if (!(error instanceof ConvexError) && !(error instanceof Error && "data" in error)) {
    return undefined;
  }
  let data: unknown = (error as { data?: unknown }).data;
  if (typeof data === "string") {
    try {
      data = JSON.parse(data);
    } catch {
      return undefined;
    }
  }
  return data && typeof data === "object" && "code" in data
    ? String((data as { code: unknown }).code)
    : undefined;
}

http.route({
  path: "/api/widget/events",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const rawBody = await request.text();
    if (rawBody.length > MAX_WIDGET_EVENT_BODY_BYTES) {
      return jsonResponse({ error: "Payload too large" }, 413);
    }
    let payload: unknown;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return jsonResponse({ error: "Invalid JSON" }, 400);
    }
    if (
      !payload ||
      typeof payload !== "object" ||
      typeof (payload as { workspaceId?: unknown }).workspaceId !== "string" ||
      typeof (payload as { sessionToken?: unknown }).sessionToken !== "string" ||
      !Array.isArray((payload as { items?: unknown }).items)
    ) {
      return jsonResponse({ error: "Invalid event batch" }, 400);
    }
    const { workspaceId, sessionToken, sessionId, items } = payload as TrackEventBatchArgs;
    try {
      const runMutation = getShallowRunMutation(ctx);
      const result = await runMutation(TRACK_EVENT_BATCH_FROM_HTTP_REF, {
        workspaceId,
        sessionToken,
        ...(typeof sessionId === "string" ? { sessionId } : {}),
        items,
      });
      return jsonResponse(result);
    } catch (error) {
      const code = readErrorCode(error);
      const status =
        code === "NOT_AUTHENTICATED" || code === "SESSION_EXPIRED" || code === "PERMISSION_DENIED"
          ? 401
          : 400;
      return jsonResponse({ error: code ?? "Invalid event batch" }, status);
    }
  }),
});

// Public API v1 (#33): https://api.answel.com/v1/..., authenticated by a workspace API key
// (`Authorization: Bearer <key>`). One handler finds the route (publicApi/routes). Server to
// server only: no CORS headers, a browser page must not hold a secret key.
const publicApi = httpAction(async (ctx, request) => await handlePublicApiRequest(ctx, request));
for (const method of ["GET", "POST", "PATCH", "PUT", "DELETE"] as const) {
  http.route({ pathPrefix: API_PATH_PREFIX, method, handler: publicApi });
}

// MCP server (#35): Streamable HTTP at /mcp, with the same workspace API keys. Its tools run the
// routes of the public API. GET and DELETE answer 405: no stream, no session.
const mcp = httpAction(async (ctx, request) => await handleMcpRequest(ctx, request));
for (const method of ["POST", "GET", "DELETE"] as const) {
  http.route({ path: MCP_PATH, method, handler: mcp });
}

// OAuth 2.1 of the MCP server (#270), for clients that cannot send a key (claude.ai, ChatGPT):
// metadata documents, authorization (consent in the web app), token, registration, revocation
const oauth = httpAction(async (ctx, request) => await handleOAuthRequest(ctx, request));
for (const path of OAUTH_GET_PATHS) {
  http.route({ path, method: "GET", handler: oauth });
}
for (const path of OAUTH_POST_PATHS) {
  http.route({ path, method: "POST", handler: oauth });
}

export default http;
