"use client";

import { useState } from "react";
import { ArrowUpRight, Check, Copy, ShieldCheck } from "lucide-react";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Snippet,
  cn,
  toast,
  useCopyToClipboard,
} from "@answel/ui";
import type { Id } from "@answel/convex/dataModel";
import { WebhooksSection } from "@/app/settings/WebhooksSection";
import { CodeTabs, type CodeTab } from "./code-tabs";

// Signature scheme: Standard Webhooks (packages/convex/convex/webhooks/signature.ts).
// webhook-signature: "v1,<base64>" entries separated by spaces, HMAC-SHA256 of
// "<webhook-id>.<webhook-timestamp>.<raw body>" keyed with the base64 secret after "whsec_".

const VERIFY_TABS: readonly CodeTab[] = [
  {
    id: "node",
    label: "Node / TypeScript",
    code: `import crypto from "node:crypto";

/** Pass the raw request body, before any JSON parsing. */
export function verifyAnswelWebhook(rawBody: string, headers: Headers, secret: string): boolean {
  const id = headers.get("webhook-id");
  const timestamp = headers.get("webhook-timestamp");
  const signatures = headers.get("webhook-signature");
  if (!id || !timestamp || !signatures) return false;

  // Refuse deliveries older than 5 minutes (replay protection)
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;

  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const expected = crypto
    .createHmac("sha256", key)
    .update(\`\${id}.\${timestamp}.\${rawBody}\`)
    .digest();

  // After a secret rotation, the header carries one signature per valid secret
  return signatures.split(" ").some((entry) => {
    const [version, value] = entry.split(",");
    if (version !== "v1" || !value) return false;
    const received = Buffer.from(value, "base64");
    return received.length === expected.length && crypto.timingSafeEqual(received, expected);
  });
}`,
  },
  {
    id: "python",
    label: "Python",
    code: `import base64
import hashlib
import hmac
import time


def verify_answel_webhook(raw_body: bytes, headers, secret: str) -> bool:
    """Pass the raw request body, before any JSON parsing."""
    msg_id = headers.get("webhook-id")
    timestamp = headers.get("webhook-timestamp")
    signatures = headers.get("webhook-signature")
    if not msg_id or not timestamp or not signatures:
        return False

    # Refuse deliveries older than 5 minutes (replay protection)
    if abs(time.time() - int(timestamp)) > 300:
        return False

    key = base64.b64decode(secret.removeprefix("whsec_"))
    signed = f"{msg_id}.{timestamp}.".encode() + raw_body
    expected = base64.b64encode(hmac.new(key, signed, hashlib.sha256).digest()).decode()

    # After a secret rotation, the header carries one signature per valid secret
    for entry in signatures.split(" "):
        version, _, value = entry.partition(",")
        if version == "v1" and hmac.compare_digest(value, expected):
            return True
    return False`,
  },
  {
    id: "go",
    label: "Go",
    code: `package webhooks

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"
)

// VerifyAnswelWebhook checks a delivery. Pass the raw request body, before any JSON parsing.
func VerifyAnswelWebhook(rawBody []byte, header http.Header, secret string) bool {
	id := header.Get("webhook-id")
	timestamp := header.Get("webhook-timestamp")
	signatures := header.Get("webhook-signature")
	if id == "" || timestamp == "" || signatures == "" {
		return false
	}

	// Refuse deliveries older than 5 minutes (replay protection)
	ts, err := strconv.ParseInt(timestamp, 10, 64)
	if err != nil || math.Abs(float64(time.Now().Unix()-ts)) > 300 {
		return false
	}

	key, err := base64.StdEncoding.DecodeString(strings.TrimPrefix(secret, "whsec_"))
	if err != nil {
		return false
	}
	mac := hmac.New(sha256.New, key)
	mac.Write([]byte(id + "." + timestamp + "."))
	mac.Write(rawBody)
	expected := mac.Sum(nil)

	// After a secret rotation, the header carries one signature per valid secret
	for _, entry := range strings.Split(signatures, " ") {
		version, value, ok := strings.Cut(entry, ",")
		if !ok || version != "v1" {
			continue
		}
		received, err := base64.StdEncoding.DecodeString(value)
		if err == nil && hmac.Equal(received, expected) {
			return true
		}
	}
	return false
}`,
  },
];

// ---- Sample payloads (shape of GET /v1/events and of each delivery) ----------------------------

const CREATED_AT = "2026-12-14T09:41:07.000Z";

const SAMPLE_CONTACT = {
  object: "contact",
  id: "jx7c2m9k4f1v8w3n6b5h0q2t1r",
  name: "Alex Johnson",
  email: "alex@example.com",
  externalUserId: "user_123",
};

function sampleConversation(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    object: "conversation",
    id: "kd5f8n2p7q1x4z9c3v6b0m8w2s",
    status: "open",
    channel: "chat",
    subject: null,
    contact: SAMPLE_CONTACT,
    assigneeId: null,
    tags: [],
    ai: { state: "none", handoffReason: null, confidence: null, lastResponseAt: null },
    satisfaction: null,
    unreadByTeam: 1,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    lastMessageAt: CREATED_AT,
    firstResponseAt: null,
    resolvedAt: null,
    ...overrides,
  };
}

function envelope(id: string, type: string, data: Record<string, unknown>): string {
  return JSON.stringify(
    {
      object: "webhook_event",
      id,
      type,
      createdAt: CREATED_AT,
      workspaceId: "js4h7k2m9p5q8w1x3z6c0v2b4n",
      apiVersion: "v1",
      data,
    },
    null,
    2
  );
}

const SAMPLE_EVENTS = [
  {
    type: "conversation.created",
    description: "A conversation starts: widget, inbound e-mail, app or API.",
    payload: envelope("ev_1a2b3c4d", "conversation.created", { object: sampleConversation() }),
  },
  {
    type: "message.received",
    description: "A contact writes in a conversation (chat or e-mail).",
    payload: envelope("ev_5e6f7a8b", "message.received", {
      object: {
        object: "message",
        id: "mq3w8e1r6t9y2u5i7o4p0a3s1d",
        conversationId: "kd5f8n2p7q1x4z9c3v6b0m8w2s",
        authorType: "contact",
        authorId: "jx7c2m9k4f1v8w3n6b5h0q2t1r",
        body: "Hi! How do I export my invoices?",
        translation: null,
        translationStatus: null,
        channel: "chat",
        attachments: [],
        createdAt: CREATED_AT,
      },
      conversation: sampleConversation(),
    }),
  },
  {
    type: "conversation.ai_handoff",
    description: "The AI agent hands a conversation over to the team.",
    payload: envelope("ev_9c0d1e2f", "conversation.ai_handoff", {
      object: sampleConversation({
        ai: {
          state: "handoff",
          handoffReason: "The contact asked for a refund.",
          confidence: 0.42,
          lastResponseAt: CREATED_AT,
        },
      }),
    }),
  },
  {
    type: "ticket.created",
    description: "A ticket is created.",
    payload: envelope("ev_3a4b5c6d", "ticket.created", {
      object: {
        object: "ticket",
        id: "tf2g7h1j5k8l3z6x9c4v0b2n7m",
        subject: "Invoice export fails on Safari",
        description: "The CSV download never starts.",
        status: "submitted",
        priority: "normal",
        contact: SAMPLE_CONTACT,
        conversationId: "kd5f8n2p7q1x4z9c3v6b0m8w2s",
        assigneeId: null,
        formId: null,
        formData: null,
        resolutionSummary: null,
        attachments: [],
        createdAt: CREATED_AT,
        updatedAt: CREATED_AT,
        resolvedAt: null,
      },
    }),
  },
  {
    type: "conversation.rated",
    description: "A contact rates a conversation (CSAT).",
    payload: envelope("ev_7e8f9a0b", "conversation.rated", {
      object: sampleConversation({
        status: "closed",
        satisfaction: { rating: 5, comment: "Fast and clear, thanks!", createdAt: CREATED_AT },
        resolvedAt: CREATED_AT,
      }),
    }),
  },
] as const;

type SampleEventType = (typeof SAMPLE_EVENTS)[number]["type"];

function SamplePayloads(): React.JSX.Element {
  const [selected, setSelected] = useState<SampleEventType>(SAMPLE_EVENTS[0].type);
  const { copied, copy } = useCopyToClipboard();
  const event = SAMPLE_EVENTS.find((item) => item.type === selected) ?? SAMPLE_EVENTS[0];

  const handleCopy = async () => {
    if (await copy(event.payload)) toast.success("Payload copied");
  };

  return (
    <div className="space-y-3">
      <div role="radiogroup" aria-label="Event type" className="flex flex-wrap gap-2">
        {SAMPLE_EVENTS.map((item) => {
          const active = item.type === selected;
          return (
            <button
              key={item.type}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setSelected(item.type)}
              className={cn(
                "rounded-full border px-3 py-1.5 font-mono text-xs transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                active
                  ? "border-primary/70 bg-primary/10 text-foreground shadow-[0_0_18px_-8px_rgb(var(--primary)/0.7)]"
                  : "border-border bg-surface/70 text-muted-foreground hover:border-border-strong hover:bg-surface-2 hover:text-foreground"
              )}
            >
              {item.type}
            </button>
          );
        })}
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-surface">
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-2">
          <p className="min-w-0 truncate text-xs text-muted-foreground">{event.description}</p>
          <Button variant="outline" size="sm" onClick={() => void handleCopy()}>
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copied" : "Copy"}
          </Button>
        </div>
        <pre className="max-h-96 overflow-auto px-4 py-3 font-mono text-[12px] leading-5 text-foreground">
          <code>{event.payload}</code>
        </pre>
      </div>
    </div>
  );
}

interface WebhooksTabProps {
  workspaceId: Id<"workspaces">;
  isAdmin: boolean;
}

export function WebhooksTab({ workspaceId, isAdmin }: WebhooksTabProps): React.JSX.Element {
  if (!isAdmin) {
    return (
      <Alert>
        <AlertTitle>Owner or admin</AlertTitle>
        <AlertDescription>
          Only the workspace owner and admins can manage webhook endpoints.
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <div className="space-y-6">
      <p className="max-w-2xl text-sm text-muted-foreground">
        Endpoints receive workspace events as they happen. Each one has a signing secret. Verify
        the <code className="font-mono text-xs">webhook-signature</code> header before you trust a
        delivery.
      </p>
      <WebhooksSection workspaceId={workspaceId} />

      <Card className="terminal-card" data-testid="webhooks-verification">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            Signature verification &amp; event payloads
          </CardTitle>
          <CardDescription>
            Deliveries follow the Standard Webhooks specification: an HMAC-SHA256 of{" "}
            <code className="font-mono text-xs">webhook-id.webhook-timestamp.body</code>, keyed
            with your endpoint&apos;s <code className="font-mono text-xs">whsec_</code> secret.
            Compare in constant time and answer with a 2xx within 10 seconds.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-2.5">
            <p className="label-mono text-muted-foreground">Verify the HMAC signature</p>
            <CodeTabs tabs={VERIFY_TABS} />
            <p className="text-xs text-muted-foreground">
              Headers sent with each delivery:
            </p>
            <Snippet
              prompt={false}
              text={[
                "webhook-id: <event id>",
                "webhook-timestamp: <unix seconds>",
                "webhook-signature: v1,<base64 signature>",
              ]}
              onCopy={() => toast.success("Copied to clipboard")}
            />
          </div>

          <div className="space-y-2.5">
            <p className="label-mono text-muted-foreground">Sample event payloads</p>
            <SamplePayloads />
          </div>

          <a
            href="https://docs.answel.com/docs/api"
            target="_blank"
            rel="noreferrer"
            className="group inline-flex items-center gap-1 text-sm text-primary hover:underline"
          >
            All event types in the API reference
            <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
          </a>
        </CardContent>
      </Card>
    </div>
  );
}
