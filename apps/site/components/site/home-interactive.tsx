"use client";
import { useState } from "react";
import Link from "next/link";

export function CopyButton({ text, label }: { text: string; label: string }) {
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


const widgetSnippet = `<script
  src="https://cdn.answel.com/widget.js"
  data-answel-convex-url="YOUR_BACKEND_URL"
  data-answel-workspace-id="YOUR_WORKSPACE_ID"
></script>`;

/** The one-line install shown under the hero buttons. Copies the full quickstart snippet. */
export function InstallSnippet() {
  return (
    <div className="flex max-w-full items-center gap-3 rounded-full border border-a-line bg-white/[0.03] py-1.5 pr-1.5 pl-4 font-mono text-[12px] text-a-muted sm:text-[13px]">
      <code className="truncate">
        <span className="text-a-accent">&lt;script</span> src=&quot;https://cdn.answel.com/widget.js&quot;
        <span className="text-a-accent">&gt;</span>
      </code>
      <CopyButton text={widgetSnippet} label="Copy the widget install snippet" />
    </div>
  );
}

const devTabs = [
  {
    key: "mcp",
    label: "MCP",
    file: "mcp.json · Claude Code, Cursor, VS Code",
    docs: "/docs/mcp",
    copy: `{
  "mcpServers": {
    "answel": {
      "type": "http",
      "url": "https://mcp.answel.com/mcp",
      "headers": { "Authorization": "Bearer \${ANSWEL_API_KEY}" }
    }
  }
}`,
    body: (
      <>
        {"{\n  "}
        <s>&quot;mcpServers&quot;</s>
        {": {\n    "}
        <s>&quot;answel&quot;</s>
        {": {\n      "}
        <s>&quot;type&quot;</s>
        {": "}
        <s>&quot;http&quot;</s>
        {",\n      "}
        <s>&quot;url&quot;</s>
        {": "}
        <b>&quot;https://mcp.answel.com/mcp&quot;</b>
        {",\n      "}
        <s>&quot;headers&quot;</s>
        {': { "Authorization": "Bearer $KEY" }\n    }\n  }\n}\n\n'}
        <em>{"> Answer the open conversations our docs cover."}</em>
      </>
    ),
  },
  {
    key: "rest",
    label: "REST",
    file: "REST API v1 · OpenAPI 3.1",
    docs: "/docs/api",
    copy: `curl https://api.answel.com/v1/conversations?status=open \\
  -H "Authorization: Bearer $ANSWEL_API_KEY"`,
    body: (
      <>
        {"curl "}
        <b>https://api.answel.com/v1/conversations</b>
        <s>?status=open</s>
        {" \\\n  -H "}
        <s>&quot;Authorization: Bearer $ANSWEL_API_KEY&quot;</s>
        {"\n\n"}
        <em># OpenAPI 3.1 schema, no key needed</em>
        {"\ncurl "}
        <b>https://api.answel.com/v1/openapi.json</b>
      </>
    ),
  },
  {
    key: "webhook",
    label: "Webhooks",
    file: "Standard Webhooks · signed, retried",
    docs: "/docs/webhooks",
    copy: `{
  "type": "conversation.created",
  "apiVersion": "v1",
  "data": {
    "object": { "object": "conversation", "channel": "chat", "status": "open" }
  }
}`,
    body: (
      <>
        <em>POST https://yourapp.com/webhooks/answel</em>
        {"\nwebhook-signature: "}
        <s>v1,K5oZfzN95Z9U…</s>
        {"\n\n{\n  "}
        <s>&quot;type&quot;</s>
        {": "}
        <b>&quot;conversation.created&quot;</b>
        {",\n  "}
        <s>&quot;apiVersion&quot;</s>
        {': "v1",\n  '}
        <s>&quot;data&quot;</s>
        {': { "object": { "channel": "chat", "status": "open" } }\n}'}
      </>
    ),
  },
] as const;

/** One terminal with MCP, REST and webhook tabs, for the developers and agents panel. */
export function DevCodeTabs() {
  const [active, setActive] = useState(0);
  const tab = devTabs[active];
  return (
    <div className="home-terminal flex min-w-0 flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] px-3 py-2.5">
        <div role="tablist" aria-label="Developer interfaces" className="flex gap-1">
          {devTabs.map((t, i) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              id={`dev-tab-${t.key}`}
              aria-selected={i === active}
              aria-controls="dev-tab-panel"
              onClick={() => setActive(i)}
              className={`min-h-8 cursor-pointer rounded-md px-3 font-mono text-[12px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent ${
                i === active ? "bg-white/[0.08] text-a-text" : "text-a-muted hover:text-a-text"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <CopyButton text={tab.copy} label={`Copy the ${tab.label} example`} />
      </div>
      <pre
        id="dev-tab-panel"
        role="tabpanel"
        aria-labelledby={`dev-tab-${tab.key}`}
        className="home-code min-h-[248px] flex-1 overflow-x-auto"
      >
        {tab.body}
      </pre>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] px-4 py-3 font-mono text-[11px] text-a-muted">
        <span>{tab.file}</span>
        <Link href={tab.docs} className="text-a-accent hover:underline">
          Docs →
        </Link>
      </div>
    </div>
  );
}
