"use client";

import { useState } from "react";
import { ArrowUpRight, Check, Copy, Terminal } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Snippet,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  toast,
  useCopyToClipboard,
} from "@answel/ui";
import type { Id } from "@answel/convex/dataModel";
import { ConnectedAppsSection } from "@/app/settings/ConnectedAppsSection";

const MCP_URL = "https://mcp.answel.com/mcp";

// Official Cursor 1-click install deeplink (Base64-encoded JSON config)
const CURSOR_CONFIG_BASE64 =
  typeof btoa === "function"
    ? btoa(JSON.stringify({ url: MCP_URL }))
    : "eyJ1cmwiOiJodHRwczovL21jcC5hbnN3ZWwuY29tL21jcCJ9";
const CURSOR_DEEPLINK = `cursor://anysphere.cursor-deeplink/mcp/install?name=answel&config=${encodeURIComponent(
  CURSOR_CONFIG_BASE64
)}`;

// Official VS Code 1-click install deeplink (URL-encoded JSON payload)
const VSCODE_DEEPLINK = `vscode:mcp/install?${encodeURIComponent(
  JSON.stringify({ name: "answel", type: "http", url: MCP_URL })
)}`;

const CLAUDE_CODE_CMD = `claude mcp add --transport http answel ${MCP_URL}`;
const CLAUDE_CODE_API_KEY_JSON = `{
  "mcpServers": {
    "answel": {
      "type": "http",
      "url": "${MCP_URL}",
      "headers": { "Authorization": "Bearer \${ANSWEL_API_KEY}" }
    }
  }
}`;

const CODEX_CLI_CMD = `codex mcp add answel --url ${MCP_URL}`;
const CODEX_CONFIG_TOML = `[mcp_servers.answel]
url = "${MCP_URL}"
bearer_token_env_var = "ANSWEL_API_KEY"`;

const OPENCLAW_JSON = `{
  "mcp": {
    "servers": {
      "answel": {
        "transport": "streamable-http",
        "url": "${MCP_URL}",
        "headers": {
          "Authorization": "Bearer \${ANSWEL_API_KEY}"
        }
      }
    }
  }
}`;
const OPENCLAW_PROBE_CMD = "openclaw mcp probe answel --json";

const HERMES_CLI_CMD = `hermes mcp add answel --url "${MCP_URL}" --auth oauth`;
const HERMES_YAML = `mcp_servers:
  answel:
    url: "${MCP_URL}"
    auth: "oauth"
    # Or use an API key for headless / VPS setups:
    # headers:
    #   Authorization: "Bearer \${ANSWEL_API_KEY}"`;

const MANUAL_JSON = `{
  "mcpServers": {
    "answel": {
      "type": "http",
      "url": "${MCP_URL}",
      "headers": { "Authorization": "Bearer ans_live_..." }
    }
  }
}`;

type CliTab = "claude-code" | "codex" | "openclaw" | "hermes" | "manual";

interface EcosystemClient {
  name: string;
  src: string;
  lightSrc?: string;
  hint: string;
}

const MORE_MCP_CLIENTS: readonly EcosystemClient[] = [
  { name: "DeepSeek", src: "/logos/deepseek.svg", hint: "Add to your DeepSeek MCP client config." },
  { name: "Kimi", src: "/logos/kimi.svg", hint: "Connect via remote Streamable HTTP MCP." },
  { name: "Mistral", src: "/logos/mistral.svg", hint: "Add as a custom MCP connector in Le Chat." },
  { name: "Gemini", src: "/logos/gemini.svg", hint: "Add in Gemini CLI or MCP settings." },
  { name: "Perplexity", src: "/logos/perplexity.svg", hint: "Connect via remote MCP server URL." },
  {
    name: "Windsurf",
    src: "/logos/windsurf-on-dark.svg",
    lightSrc: "/logos/windsurf-on-light.svg",
    hint: "Paste into ~/.codeium/windsurf/mcp_config.json.",
  },
  {
    name: "Cline",
    src: "/logos/cline-on-dark.svg",
    lightSrc: "/logos/cline-on-light.svg",
    hint: "Add in Cline → MCP Servers → Remote Servers.",
  },
  {
    name: "Zed",
    src: "/logos/zed-on-dark.svg",
    lightSrc: "/logos/zed-on-light.svg",
    hint: "Add as a context server in Zed settings.json.",
  },
  {
    name: "GitHub Copilot",
    src: "/logos/githubcopilot-on-dark.svg",
    lightSrc: "/logos/githubcopilot-on-light.svg",
    hint: "Use the VS Code 1-Click install or .vscode/mcp.json.",
  },
  {
    name: "Raycast",
    src: "/logos/raycast-on-dark.svg",
    lightSrc: "/logos/raycast-on-light.svg",
    hint: "Add in Raycast → Install MCP Server (HTTP).",
  },
  {
    name: "LibreChat",
    src: "/logos/librechat.svg",
    hint: "Add under mcpServers in librechat.yaml.",
  },
  { name: "n8n", src: "/logos/n8n.svg", hint: "Use the MCP Client Tool node with Streamable HTTP." },
  { name: "Zapier", src: "/logos/zapier.svg", hint: "Connect via Zapier MCP remote server URL." },
  {
    name: "Make",
    src: "/logos/make-on-dark.svg",
    lightSrc: "/logos/make-on-light.svg",
    hint: "Connect via Make MCP Client module.",
  },
  {
    name: "LangChain",
    src: "/logos/langchain-on-dark.svg",
    lightSrc: "/logos/langchain-on-light.svg",
    hint: "Pass URL to MultiServerMCPClient (streamable_http).",
  },
];

interface McpTabProps {
  workspaceId: Id<"workspaces">;
}

function ClientLogo({
  src,
  lightSrc,
  alt,
  rounded = false,
}: {
  src: string;
  lightSrc?: string;
  alt: string;
  rounded?: boolean;
}): React.JSX.Element {
  const imgClass = rounded ? "h-5 w-5 rounded-[4px] object-cover" : "h-5 w-5 object-contain";
  if (!lightSrc) {
    return (
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-2 p-2 shadow-[inset_0_1px_0_var(--card-highlight)]">
        <img src={src} alt={alt} className={imgClass} />
      </span>
    );
  }
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-2 p-2 shadow-[inset_0_1px_0_var(--card-highlight)]">
      <img src={src} alt={alt} className={`${imgClass} [html[data-theme=light]_&]:hidden`} />
      <img
        src={lightSrc}
        alt={alt}
        className={`hidden ${imgClass} [html[data-theme=light]_&]:block`}
      />
    </span>
  );
}

export function McpTab({ workspaceId }: McpTabProps): React.JSX.Element {
  const [cliTab, setCliTab] = useState<CliTab>("claude-code");
  const { copied, copy } = useCopyToClipboard();

  const handleCopyUrl = () => {
    void copy(MCP_URL);
    toast.success("MCP server URL copied");
  };

  const handleWebConnectorClick = (name: string, instruction: string, targetUrl?: string) => {
    void copy(MCP_URL);
    toast.success(`MCP URL copied for ${name}`, instruction);
    if (targetUrl) {
      window.open(targetUrl, "_blank", "noopener,noreferrer");
    }
  };

  const handleJumpToCli = (tab: CliTab, name: string) => {
    void copy(MCP_URL);
    setCliTab(tab);
    toast.info(`${name} config selected`, "MCP URL copied to clipboard.");
    document.getElementById("mcp-cli-setup")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="space-y-6">
      <Card className="terminal-card">
        <CardHeader>
          <CardTitle>Connect your AI assistant or agent</CardTitle>
          <CardDescription>
            One Streamable HTTP endpoint works everywhere — OAuth for web apps &amp; gateways, or
            API keys for CLI and autonomous agents.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {/* Claude.ai */}
            <button
              type="button"
              onClick={() =>
                handleWebConnectorClick(
                  "Claude.ai",
                  "Paste in Settings → Connectors → Add custom connector (OAuth, no client secret).",
                  "https://claude.ai/settings/connectors"
                )
              }
              className="terminal-card terminal-card-interactive group flex items-start gap-3.5 rounded-xl p-4 text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              data-testid="mcp-connect-claude-web"
            >
              <ClientLogo src="/logos/claude.svg" alt="Claude" />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-foreground">Claude.ai</span>
                  <div className="flex items-center gap-1.5">
                    <Badge variant="ai">OAUTH</Badge>
                    <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-foreground" />
                  </div>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Copies URL &amp; opens Claude Connectors — paste &amp; authorize.
                </p>
              </div>
            </button>

            {/* Claude Duet */}
            <button
              type="button"
              onClick={() =>
                handleWebConnectorClick(
                  "Claude Duet",
                  "Open Claude Duet → Connectors → Add custom MCP server (OAuth, no client secret).",
                  "https://claude.ai/settings/connectors"
                )
              }
              className="terminal-card terminal-card-interactive group flex items-start gap-3.5 rounded-xl p-4 text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              data-testid="mcp-connect-claude-duet"
            >
              <ClientLogo src="/logos/claude.svg" alt="Claude Duet" />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-foreground">Claude Duet</span>
                  <div className="flex items-center gap-1.5">
                    <Badge variant="ai">OAUTH</Badge>
                    <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-foreground" />
                  </div>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Copies URL &amp; opens Claude Connectors — authorize via OAuth.
                </p>
              </div>
            </button>

            {/* ChatGPT */}
            <button
              type="button"
              onClick={() =>
                handleWebConnectorClick(
                  "ChatGPT",
                  "Paste in Settings → Connectors → Add custom MCP server (OAuth, no client secret).",
                  "https://chatgpt.com/#settings/Connectors"
                )
              }
              className="terminal-card terminal-card-interactive group flex items-start gap-3.5 rounded-xl p-4 text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              data-testid="mcp-connect-chatgpt"
            >
              <ClientLogo
                src="/logos/openai-on-dark.svg"
                lightSrc="/logos/openai-on-light.svg"
                alt="ChatGPT"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-foreground">ChatGPT</span>
                  <div className="flex items-center gap-1.5">
                    <Badge variant="ai">OAUTH</Badge>
                    <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-foreground" />
                  </div>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Copies URL &amp; opens ChatGPT Connectors — paste &amp; authorize.
                </p>
              </div>
            </button>

            {/* Cursor */}
            <a
              href={CURSOR_DEEPLINK}
              className="terminal-card terminal-card-interactive group flex items-start gap-3.5 rounded-xl p-4 text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              data-testid="mcp-connect-cursor"
            >
              <ClientLogo
                src="/logos/cursor-on-dark.svg"
                lightSrc="/logos/cursor-on-light.svg"
                alt="Cursor"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-foreground">Cursor</span>
                  <div className="flex items-center gap-1.5">
                    <Badge variant="status" dotColor="open">
                      1-CLICK
                    </Badge>
                    <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-foreground" />
                  </div>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Opens Cursor and installs answel MCP automatically.
                </p>
              </div>
            </a>

            {/* VS Code */}
            <a
              href={VSCODE_DEEPLINK}
              className="terminal-card terminal-card-interactive group flex items-start gap-3.5 rounded-xl p-4 text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              data-testid="mcp-connect-vscode"
            >
              <ClientLogo src="/logos/vscode.svg" alt="VS Code" />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-foreground">VS Code</span>
                  <div className="flex items-center gap-1.5">
                    <Badge variant="status" dotColor="open">
                      1-CLICK
                    </Badge>
                    <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-foreground" />
                  </div>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Opens VS Code and prompts to add answel MCP in one click.
                </p>
              </div>
            </a>

            {/* Grok Bot */}
            <button
              type="button"
              onClick={() =>
                handleWebConnectorClick(
                  "Grok Bot",
                  "Paste in Connect apps → Add custom connector (Remote HTTPS), or ask Grok Bot in chat.",
                  "https://grok.com"
                )
              }
              className="terminal-card terminal-card-interactive group flex items-start gap-3.5 rounded-xl p-4 text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              data-testid="mcp-connect-grok-bot"
            >
              <ClientLogo
                src="/logos/grok-on-dark.svg"
                lightSrc="/logos/grok-on-light.svg"
                alt="Grok Bot"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-foreground">Grok Bot</span>
                  <div className="flex items-center gap-1.5">
                    <Badge variant="ai">OAUTH</Badge>
                    <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-foreground" />
                  </div>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Copies URL &amp; opens Grok — add as a custom remote MCP connector.
                </p>
              </div>
            </button>

            {/* Muse Spark */}
            <button
              type="button"
              onClick={() =>
                handleWebConnectorClick(
                  "Muse Spark",
                  "Paste the Streamable HTTP endpoint into Muse Spark MCP connections."
                )
              }
              className="terminal-card terminal-card-interactive group flex items-start gap-3.5 rounded-xl p-4 text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              data-testid="mcp-connect-muse-spark"
            >
              <ClientLogo src="/logos/meta.svg" alt="Muse Spark" />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-foreground">Muse Spark</span>
                  <Badge variant="ai">OAUTH</Badge>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Copies URL for Muse Spark — connect via remote Streamable HTTP MCP.
                </p>
              </div>
            </button>

            {/* T3 Code */}
            <button
              type="button"
              onClick={() =>
                handleWebConnectorClick(
                  "T3 Code",
                  "Open T3 Code → Settings → Tools → + Add server (URL) and paste the endpoint."
                )
              }
              className="terminal-card terminal-card-interactive group flex items-start gap-3.5 rounded-xl p-4 text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              data-testid="mcp-connect-t3-code"
            >
              <ClientLogo src="/logos/t3code.svg" alt="T3 Code" rounded />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-foreground">T3 Code</span>
                  <Badge variant="outline">GATEWAY</Badge>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Copies URL for Settings → Tools → + Add server (syncs to all agents).
                </p>
              </div>
            </button>

            {/* OpenBot */}
            <button
              type="button"
              onClick={() =>
                handleWebConnectorClick(
                  "OpenBot",
                  "Open OpenBot (openbot.run) → Plugins / MCP → Add Streamable HTTP server.",
                  "https://openbot.run/"
                )
              }
              className="terminal-card terminal-card-interactive group flex items-start gap-3.5 rounded-xl p-4 text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              data-testid="mcp-connect-openbot"
            >
              <ClientLogo src="/logos/openbot-run.png" alt="OpenBot" rounded />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-foreground">OpenBot</span>
                  <div className="flex items-center gap-1.5">
                    <Badge variant="outline">HTTP</Badge>
                    <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-foreground" />
                  </div>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Copies URL &amp; opens openbot.run — add via Streamable HTTP MCP.
                </p>
              </div>
            </button>

            {/* OpenClaw */}
            <button
              type="button"
              onClick={() => handleJumpToCli("openclaw", "OpenClaw")}
              className="terminal-card terminal-card-interactive group flex items-start gap-3.5 rounded-xl p-4 text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              data-testid="mcp-connect-openclaw"
            >
              <ClientLogo src="/logos/openclaw.svg" alt="OpenClaw" />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-foreground">OpenClaw</span>
                  <Badge variant="outline">AGENT</Badge>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Control UI → Settings → MCP or{" "}
                  <code className="font-mono text-[11px]">openclaw.json</code>.
                </p>
              </div>
            </button>

            {/* Hermes */}
            <button
              type="button"
              onClick={() => handleJumpToCli("hermes", "Hermes")}
              className="terminal-card terminal-card-interactive group flex items-start gap-3.5 rounded-xl p-4 text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              data-testid="mcp-connect-hermes"
            >
              <ClientLogo
                src="/logos/hermes-on-dark.svg"
                lightSrc="/logos/hermes-on-light.svg"
                alt="Hermes"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-foreground">Hermes</span>
                  <Badge variant="outline">AGENT</Badge>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Run <code className="font-mono text-[11px]">hermes mcp add</code> or add to{" "}
                  <code className="font-mono text-[11px]">config.yaml</code>.
                </p>
              </div>
            </button>

            {/* ReRun.build */}
            <button
              type="button"
              onClick={() =>
                handleWebConnectorClick(
                  "ReRun.build",
                  "Open your Rerun Vault → Add MCP server → paste the URL (OAuth or API key) and share with your AI coworkers.",
                  "https://rerun.build"
                )
              }
              className="terminal-card terminal-card-interactive group flex items-start gap-3.5 rounded-xl p-4 text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              data-testid="mcp-connect-rerun"
            >
              <ClientLogo src="/logos/rerun.png" alt="ReRun.build" rounded />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-foreground">ReRun.build</span>
                  <div className="flex items-center gap-1.5">
                    <Badge variant="ai">VAULT</Badge>
                    <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-foreground" />
                  </div>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Copies URL &amp; opens Rerun — add to your Vault to equip AI coworkers.
                </p>
              </div>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface/70 px-4 py-3">
            <div className="min-w-0 space-y-0.5">
              <p className="label-mono text-muted-foreground">MCP Server URL</p>
              <code className="block truncate font-mono text-xs text-foreground">{MCP_URL}</code>
            </div>
            <Button variant="outline" size="sm" onClick={handleCopyUrl}>
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Copied" : "Copy URL"}
            </Button>
          </div>

          <div className="space-y-2.5 pt-1">
            <p className="label-mono text-muted-foreground">
              Also works with 15+ AI assistants &amp; automation tools — click any to copy URL
            </p>
            <div className="flex flex-wrap gap-2">
              {MORE_MCP_CLIENTS.map((item) => (
                <button
                  key={item.name}
                  type="button"
                  onClick={() => handleWebConnectorClick(item.name, item.hint)}
                  className="inline-flex items-center gap-2 rounded-full border border-border bg-surface/70 px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-border-strong hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                >
                  {item.lightSrc ? (
                    <>
                      <img
                        src={item.src}
                        alt=""
                        aria-hidden="true"
                        className="h-3.5 w-3.5 object-contain [html[data-theme=light]_&]:hidden"
                      />
                      <img
                        src={item.lightSrc}
                        alt=""
                        aria-hidden="true"
                        className="hidden h-3.5 w-3.5 object-contain [html[data-theme=light]_&]:block"
                      />
                    </>
                  ) : (
                    <img
                      src={item.src}
                      alt=""
                      aria-hidden="true"
                      className="h-3.5 w-3.5 object-contain"
                    />
                  )}
                  <span>{item.name}</span>
                </button>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card id="mcp-cli-setup" className="terminal-card">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Terminal className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            CLI, autonomous agents &amp; manual setup
          </CardTitle>
          <CardDescription>
            For terminal agents (Claude Code, Codex CLI, OpenClaw, Hermes) or custom MCP clients
            using an API key from the API Keys tab. Keep API keys in environment variables — never
            commit them.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs value={cliTab} onValueChange={(value) => setCliTab(value as CliTab)}>
            <TabsList variant="pills" className="flex-wrap">
              <TabsTrigger value="claude-code">Claude Code</TabsTrigger>
              <TabsTrigger value="codex">Codex CLI</TabsTrigger>
              <TabsTrigger value="openclaw">OpenClaw</TabsTrigger>
              <TabsTrigger value="hermes">Hermes</TabsTrigger>
              <TabsTrigger value="manual">Manual JSON</TabsTrigger>
            </TabsList>

            <TabsContent value="claude-code" className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Add answel directly from your terminal (triggers OAuth on first use), or add an API
                key in <code className="font-mono text-xs">.mcp.json</code> for headless runs.
              </p>
              <Snippet text={CLAUDE_CODE_CMD} />
              <Snippet prompt={false} text={CLAUDE_CODE_API_KEY_JSON} />
            </TabsContent>

            <TabsContent value="codex" className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Register answel in Codex CLI or paste the server block into{" "}
                <code className="font-mono text-xs">~/.codex/config.toml</code> with{" "}
                <code className="font-mono text-xs">ANSWEL_API_KEY</code> set in your environment.
              </p>
              <Snippet text={CODEX_CLI_CMD} />
              <Snippet prompt={false} text={CODEX_CONFIG_TOML} />
            </TabsContent>

            <TabsContent value="openclaw" className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Add answel in OpenClaw Control UI (<strong>Settings → MCP → Add server</strong>,
                transport <strong>Streamable HTTP</strong>), or paste into{" "}
                <code className="font-mono text-xs">openclaw.json</code> and probe connectivity:
              </p>
              <Snippet prompt={false} text={OPENCLAW_JSON} />
              <Snippet text={OPENCLAW_PROBE_CMD} />
            </TabsContent>

            <TabsContent value="hermes" className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Connect Nous Research&apos;s Hermes Agent via OAuth or add the block to{" "}
                <code className="font-mono text-xs">~/.hermes/config.yaml</code>, then run{" "}
                <code className="font-mono text-xs">hermes mcp test answel</code>:
              </p>
              <Snippet text={HERMES_CLI_CMD} />
              <Snippet prompt={false} text={HERMES_YAML} />
            </TabsContent>

            <TabsContent value="manual" className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Works with any MCP client supporting Streamable HTTP and Bearer tokens. Replace{" "}
                <code className="font-mono text-xs">ans_live_...</code> with a key from the API Keys
                tab.
              </p>
              <Snippet prompt={false} text={MANUAL_JSON} />
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>

      <ConnectedAppsSection workspaceId={workspaceId} />
    </div>
  );
}
