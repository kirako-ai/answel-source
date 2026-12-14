"use client";
import { useState } from "react";
import Link from "next/link";

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);

  function handleCopy() {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard
        .writeText(text)
        .then(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1800);
        })
        .catch(() => {});
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={label}
      className="min-h-7 cursor-pointer rounded-[6px] border border-a-line px-2 py-0.5 font-mono text-[11px] text-a-muted transition-colors hover:border-a-strong hover:text-a-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent"
    >
      {copied ? "COPIED" : "COPY"}
    </button>
  );
}

/**
 * Interactive switcher between the Customer Support AI Agent and the
 * Pre-sales Visitor Agent.
 */
export function AiAgentShowcase() {
  const [mode, setMode] = useState<"support" | "visitor">("support");

  return (
    <div className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-a-line bg-a-surface">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-a-line px-4 py-3">
        <div role="tablist" aria-label="AI agent modes" className="flex flex-wrap gap-1.5">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "support"}
            onClick={() => setMode("support")}
            className={`min-h-8 cursor-pointer rounded-full border px-3 font-mono text-[11px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent ${
              mode === "support"
                ? "border-a-accent bg-a-bg text-a-accent"
                : "border-a-line text-a-muted hover:text-a-text"
            }`}
          >
            CUSTOMER AGENT
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "visitor"}
            onClick={() => setMode("visitor")}
            className={`min-h-8 cursor-pointer rounded-full border px-3 font-mono text-[11px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent ${
              mode === "visitor"
                ? "border-a-accent bg-a-bg text-a-accent"
                : "border-a-line text-a-muted hover:text-a-text"
            }`}
          >
            VISITOR AGENT
          </button>
        </div>
        <span className="font-mono text-[10px] text-a-muted">
          {mode === "support" ? "HELP CENTER + HANDOFF" : "PRE-SALES + CRM WEBHOOK"}
        </span>
      </div>

      {mode === "support" ? (
        <div role="tabpanel" className="flex flex-col gap-3 p-5 text-sm">
          <p className="max-w-[85%] self-end rounded-[14px] bg-a-surface-2 px-3.5 py-2.5">
            Do you have an API to export conversations?
          </p>

          <div className="flex max-w-[90%] flex-col gap-2 self-start rounded-[14px] border border-a-line bg-a-bg px-3.5 py-3">
            <span className="font-mono text-[11px] text-a-accent">● AI AGENT</span>
            <span>
              Yes. List conversations with{" "}
              <code className="font-mono text-xs">GET /v1/conversations</code>, or export a full
              workspace as JSON from Settings, Data &amp; privacy.
            </span>
            <span className="font-mono text-[11px] text-a-muted">
              SOURCE · Export your workspace data
            </span>
          </div>

          <div className="flex flex-wrap gap-2 self-start">
            <span className="rounded-full border border-a-line px-3 py-1 text-xs text-a-muted">
              That helps
            </span>
            <span className="rounded-full border border-a-strong bg-a-bg px-3 py-1 text-xs text-a-text">
              Talk to a human
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-dashed border-a-strong bg-a-bg px-3.5 py-2.5 font-mono text-[11px]">
            <span className="text-a-open">● HANDED OFF TO TEAM</span>
            <span className="text-a-muted">WEBHOOK: conversation.ai_handoff</span>
          </div>
        </div>
      ) : (
        <div role="tabpanel" className="flex flex-col gap-3 p-5 text-sm">
          <div className="flex flex-wrap gap-1.5">
            {["Pricing for 4 seats?", "Self-hosting & AGPL", "Book a demo"].map((q) => (
              <span
                key={q}
                className="rounded-full border border-a-line bg-a-bg px-3 py-1 text-xs text-a-muted"
              >
                {q}
              </span>
            ))}
          </div>

          <div className="flex max-w-[92%] flex-col gap-2 self-start rounded-[14px] border border-a-line bg-a-bg px-3.5 py-3">
            <span className="font-mono text-[11px] text-a-accent">● VISITOR AGENT</span>
            <span>
              One workspace is $29/month with 3 seats included, and a 4th seat is $9/month. All
              features are included on the same plan.
            </span>
            <span className="font-mono text-[11px] text-a-muted">
              SOURCE · acme.app/pricing
            </span>
          </div>

          <div className="flex flex-col gap-2 rounded-[12px] border border-a-strong bg-a-bg p-3.5 text-xs">
            <div className="flex items-center justify-between font-mono text-[10px] text-a-muted">
              <span>LEAD CAPTURED · SENT TO CRM</span>
              <span className="text-a-accent">lead.captured</span>
            </div>
            <div className="grid gap-1.5 sm:grid-cols-2">
              <div className="rounded-[8px] border border-a-line bg-a-surface px-2.5 py-1.5">
                <span className="font-mono text-[10px] text-a-muted">EMAIL</span>
                <p className="text-a-text">sam@northstar.dev</p>
              </div>
              <div className="rounded-[8px] border border-a-line bg-a-surface px-2.5 py-1.5">
                <span className="font-mono text-[10px] text-a-muted">BOOKING LINK</span>
                <p className="truncate text-a-accent">cal.com/acme/demo</p>
              </div>
            </div>
            <p className="text-a-muted">
              Need: &quot;Team of 4 developers replacing Intercom, interested in MCP.&quot;
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

const sdkSnippets = {
  ios: {
    label: "iOS · SWIFT",
    install: 'https://github.com/kirako-ai/answel-ios (Swift Package Manager)',
    docs: "/docs/sdks/ios",
    filename: "MyApp.swift",
    code: `import AnswelSDK

try await Answel.initialize(
  workspaceId: "ws_01j9x...",
  convexUrl: "https://your-backend.convex.cloud"
)

// Open chat, tickets and help center from anywhere
Answel.present()`,
  },
  android: {
    label: "ANDROID · KOTLIN",
    install: 'implementation("com.answel:answel-android:0.1.0")',
    docs: "/docs/sdks/android",
    filename: "MyApp.kt",
    code: `import com.answel.sdk.Answel
import com.answel.sdk.AnswelConfig

Answel.initialize(
  context = this,
  config = AnswelConfig(
    workspaceId = "ws_01j9x...",
    convexUrl = "https://your-backend.convex.cloud"
  )
)

// Jetpack Compose & Views + FCM push support
Answel.openMessenger(activity)`,
  },
  rn: {
    label: "REACT NATIVE",
    install: "npx expo install @answel/react-native-sdk",
    docs: "/docs/sdks/react-native",
    filename: "App.tsx",
    code: `import { Answel } from "@answel/react-native-sdk";

export default function App() {
  return (
    <Answel
      config={{
        workspaceId: "ws_01j9x...",
        convexUrl: "https://your-backend.convex.cloud",
      }}
      user={{ userId: "usr_123", email: "mia@acme.app" }}
    >
      <YourApp />
    </Answel>
  );
}`,
  },
} as const;

type SdkKey = keyof typeof sdkSnippets;

/**
 * Tabbed native mobile SDK code preview (Swift, Kotlin, React Native).
 */
export function MobileSdkTabs() {
  const [sdk, setSdk] = useState<SdkKey>("ios");
  const current = sdkSnippets[sdk];

  return (
    <div className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-a-line bg-a-surface">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-a-line px-4 py-3">
        <div role="tablist" aria-label="Mobile SDK platforms" className="flex flex-wrap gap-1.5">
          {(Object.keys(sdkSnippets) as SdkKey[]).map((key) => {
            const active = key === sdk;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSdk(key)}
                className={`min-h-8 cursor-pointer rounded-full border px-3 font-mono text-[11px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent ${
                  active
                    ? "border-a-text bg-a-text text-a-bg"
                    : "border-a-line text-a-muted hover:text-a-text"
                }`}
              >
                {sdkSnippets[key].label}
              </button>
            );
          })}
        </div>
        <CopyButton text={current.code} label={`Copy ${current.label} snippet`} />
      </div>

      <div className="border-b border-dashed border-a-strong bg-a-bg px-4 py-2.5 font-mono text-xs text-a-muted">
        <span className="text-a-text">{current.install}</span>
      </div>

      <pre className="site-code flex-1 bg-a-surface !text-xs text-a-text">{current.code}</pre>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-a-line px-4 py-3 font-mono text-xs">
        <span className="text-a-muted">{current.filename} · MESSENGER, TICKETS, HELP, PUSH</span>
        <Link href={current.docs} className="text-a-accent underline underline-offset-2">
          SDK DOCS →
        </Link>
      </div>
    </div>
  );
}

const restCurl = `curl https://api.answel.com/v1/conversations \\
  -H "Authorization: Bearer $ANSWEL_API_KEY"`;

const mcpConfig = `{
  "mcpServers": {
    "answel": {
      "type": "http",
      "url": "https://mcp.answel.com/mcp",
      "headers": {
        "Authorization": "Bearer \${ANSWEL_API_KEY}"
      }
    }
  }
}`;

const webhookPayload = `POST https://yourapp.com/webhooks/answel
webhook-signature: v1,K5oZfzN95Z9UVu1EsfQmfVN...

{
  "type": "conversation.created",
  "apiVersion": "v1",
  "data": {
    "object": {
      "object": "conversation",
      "id": "js8d2f5g7h1j4k6l9z3x5c8v",
      "channel": "chat",
      "status": "open"
    }
  }
}`;

/**
 * Developer & AI Agents code cards (REST API v1, MCP Server, Standard Webhooks)
 * with copy actions.
 */
export function DeveloperCodeCards() {
  return (
    <div className="grid min-w-0 gap-5 lg:grid-cols-3">
      {/* REST API v1 */}
      <div className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-a-line bg-a-surface">
        <div className="flex items-center justify-between gap-2 border-b border-a-line px-4 py-3 font-mono text-xs text-a-muted">
          <span>REST API · v1</span>
          <CopyButton text={restCurl} label="Copy REST API curl command" />
        </div>
        <pre className="site-code flex-1 overflow-x-auto !whitespace-pre !text-xs">
          {"curl https://api.answel.com/v1/conversations \\\n  -H \"Authorization: Bearer "}
          <b>$ANSWEL_API_KEY</b>
          {"\""}
          {"\n\n"}
          {"# OpenAPI 3.1 schema (no key)\n"}
          {"GET https://api.answel.com/v1/openapi.json"}
        </pre>
        <div className="flex items-center justify-between gap-2 border-t border-a-line px-4 py-3 font-mono text-[11px] text-a-muted">
          <span>SCOPED KEYS (read / read_write)</span>
          <Link href="/docs/api" className="text-a-accent underline underline-offset-2">
            DOCS →
          </Link>
        </div>
      </div>

      {/* MCP Server */}
      <div className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-a-accent bg-a-surface">
        <div className="flex items-center justify-between gap-2 border-b border-a-line px-4 py-3 font-mono text-xs text-a-accent">
          <span>MCP · CLAUDE, CHATGPT, CURSOR</span>
          <CopyButton text={mcpConfig} label="Copy MCP server config" />
        </div>
        <pre className="site-code flex-1 overflow-x-auto !whitespace-pre !text-xs">
          {'{\n  "mcpServers": {\n    "answel": {\n      "type": "http",\n      "url": "'}
          <b>https://mcp.answel.com/mcp</b>
          {'",\n      "headers": {\n        "Authorization": "Bearer $KEY"\n      }\n    }\n  }\n}'}
        </pre>
        <div className="flex items-center justify-between gap-2 border-t border-a-line px-4 py-3 font-mono text-[11px] text-a-muted">
          <span>API KEY OR OAUTH (CLAUDE.AI / CHATGPT)</span>
          <Link href="/docs/mcp" className="text-a-accent underline underline-offset-2">
            DOCS →
          </Link>
        </div>
      </div>

      {/* Webhooks */}
      <div className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-a-line bg-a-surface">
        <div className="flex items-center justify-between gap-2 border-b border-a-line px-4 py-3 font-mono text-xs text-a-muted">
          <span>STANDARD WEBHOOKS</span>
          <CopyButton text={webhookPayload} label="Copy webhook payload example" />
        </div>
        <pre className="site-code flex-1 overflow-x-auto !whitespace-pre !text-xs">
          {"webhook-signature: "}
          <b>v1,K5oZfzN95Z9U...</b>
          {"\n\n{\n  \"type\": \""}
          <b>conversation.created</b>
          {"\",\n  \"apiVersion\": \"v1\",\n  \"data\": {\n    \"object\": {\n      \"id\": \""}
          <b>js8d2f5g...</b>
          {"\",\n      \"status\": \"open\"\n    }\n  }\n}"}
        </pre>
        <div className="flex items-center justify-between gap-2 border-t border-a-line px-4 py-3 font-mono text-[11px] text-a-muted">
          <span>HMAC SIGNED · 8 RETRIES · EVENT LOG</span>
          <Link href="/docs/webhooks" className="text-a-accent underline underline-offset-2">
            DOCS →
          </Link>
        </div>
      </div>
    </div>
  );
}
