"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BrandLogo, type BrandMark } from "@/components/site/home/brand-logo";
import { SiteLink } from "@/components/site/site-link";

/*
 * Flagship MCP showcase: a prompt playground that replays a realistic tool trace, the 12 clients
 * documented in the app (apps/web/src/app/developers/mcp-tab.tsx) and the 15 ecosystem clients.
 * The traces are illustrative: tool names are the real tools of the answel MCP server.
 */
const MCP_URL = "https://mcp.answel.com/mcp";

const logo = (name: string) => `/logos/${name}`;
const themed = (name: string): BrandMark["src"] => ({
  onDark: logo(`${name}-on-dark.svg`),
  onLight: logo(`${name}-on-light.svg`),
});

interface TraceStep {
  tool: string;
  args: string;
  ms: number;
  result: string;
}
interface Prompt {
  label: string;
  steps: TraceStep[];
  outcome: string;
}

const prompts: Prompt[] = [
  {
    label: "Triage open webhook threads",
    steps: [
      { tool: "list_conversations", args: `{ status: "open", query: "webhook" }`, ms: 138, result: "7 threads" },
      {
        tool: "reply_to_conversation",
        args: `{ id: "cnv_8f2a", body: "Your signing secret was rotated on Dec 9…" }`,
        ms: 164,
        result: "sent",
      },
      { tool: "publish_article", args: `{ slug: "verify-webhook-signatures" }`, ms: 121, result: "published" },
    ],
    outcome: "1 thread answered, 6 tagged for review, 1 help article published.",
  },
  {
    label: "Turn top AI handoffs into help articles",
    steps: [
      { tool: "list_conversations", args: `{ tag: "ai-handoff", limit: 20 }`, ms: 94, result: "20 threads" },
      { tool: "search_articles", args: `{ query: "custom domain SSL" }`, ms: 62, result: "no match" },
      {
        tool: "create_article",
        args: `{ title: "Custom domain: SSL not issued", collection: "Help Center" }`,
        ms: 148,
        result: "draft",
      },
    ],
    outcome: "3 recurring gaps found, 1 draft written from real answers, ready for your review.",
  },
  {
    label: "Summarize today's VIP tickets",
    steps: [
      { tool: "search_contacts", args: `{ segment: "VIP", seenSince: "today" }`, ms: 71, result: "4 contacts" },
      { tool: "list_tickets", args: `{ status: "open", contactIds: ["ctc_41", "ctc_52", …] }`, ms: 112, result: "5 tickets" },
      { tool: "add_note", args: `{ conversationId: "cnv_c91d", body: "VIP summary: 2 urgent…" }`, ms: 89, result: "saved" },
    ],
    outcome: "5 open VIP tickets, 2 urgent. Summary saved as an internal note, nothing sent to customers.",
  },
  {
    label: "Draft a release update for Pro users",
    steps: [
      { tool: "list_segments", args: `{ name: "Pro" }`, ms: 58, result: "1 segment" },
      { tool: "search_articles", args: `{ query: "changelog" }`, ms: 65, result: "3 articles" },
      { tool: "list_saved_replies", args: `{ query: "release" }`, ms: 49, result: "2 replies" },
    ],
    outcome: "Draft ready in your team's tone, built from 3 articles. Review it, then send from the app.",
  },
];

interface Client {
  name: string;
  badge?: string;
  note: string;
  mark: BrandMark;
}

const flagship: Client[] = [
  { name: "Claude.ai", badge: "OAUTH", note: "Add as a custom connector", mark: { src: logo("claude.svg"), size: 25 } },
  { name: "Claude Duet", badge: "OAUTH", note: "Connectors, custom MCP server", mark: { src: logo("claude.svg"), size: 25 } },
  { name: "ChatGPT", badge: "OAUTH", note: "Add as a custom connector", mark: { src: themed("openai"), size: 39 } },
  { name: "Cursor", badge: "1-CLICK", note: "One-click install deeplink", mark: { src: themed("cursor"), size: 24 } },
  { name: "VS Code", badge: "1-CLICK", note: "One-click install deeplink", mark: { src: logo("vscode.svg"), size: 22 } },
  { name: "Grok Bot", note: "Remote Streamable HTTP", mark: { src: themed("grok"), size: 26 } },
  { name: "Muse Spark", note: "Remote Streamable HTTP", mark: { src: logo("meta.svg"), size: 28 } },
  { name: "T3 Code", note: "Settings, Tools, Add server", mark: { src: logo("t3code.svg"), size: 28 } },
  { name: "OpenBot", note: "Add as a custom app", mark: { src: logo("openbot-run.png"), size: 36 } },
  { name: "OpenClaw", note: "Streamable HTTP, API key", mark: { src: logo("openclaw.svg"), size: 28 } },
  { name: "Hermes", note: "One CLI command, OAuth", mark: { src: themed("hermes"), size: 28 } },
  { name: "ReRun.build", badge: "VAULT", note: "Add to your Vault", mark: { src: logo("rerun.png"), size: 36 } },
];

const ecosystem: { name: string; mark: BrandMark }[] = [
  { name: "DeepSeek", mark: { src: logo("deepseek.svg"), size: 18 } },
  { name: "Kimi", mark: { src: logo("kimi.svg"), size: 18 } },
  { name: "Mistral", mark: { src: logo("mistral.svg"), size: 18 } },
  { name: "Gemini", mark: { src: logo("gemini.svg"), size: 18 } },
  { name: "Perplexity", mark: { src: logo("perplexity.svg"), size: 18 } },
  { name: "Windsurf", mark: { src: themed("windsurf"), size: 18 } },
  { name: "Cline", mark: { src: themed("cline"), size: 18 } },
  { name: "Zed", mark: { src: themed("zed"), size: 18 } },
  { name: "GitHub Copilot", mark: { src: themed("githubcopilot"), size: 18 } },
  { name: "Raycast", mark: { src: themed("raycast"), size: 18 } },
  { name: "LibreChat", mark: { src: logo("librechat.svg"), size: 18 } },
  { name: "n8n", mark: { src: logo("n8n.svg"), size: 18 } },
  { name: "Zapier", mark: { src: logo("zapier.svg"), size: 18 } },
  { name: "Make", mark: { src: themed("make"), size: 18 } },
  { name: "LangChain", mark: { src: themed("langchain"), size: 18 } },
];

function useCopy() {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const copy = useCallback(async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }, []);
  return { copied, copy };
}

function GreenDot({ lit }: { lit: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`mt-[7px] inline-block h-2 w-2 flex-none rounded-full transition-all duration-300 ${
        lit ? "bg-emerald-400 shadow-[0_0_10px_2px_rgb(52_211_153/0.55)]" : "bg-white/15"
      }`}
    />
  );
}

function PromptPlayground() {
  const [active, setActive] = useState(0);
  const [shown, setShown] = useState(0);
  const { copied, copy } = useCopy();
  const prompt = prompts[active];

  // Reveal the trace one step at a time; show it all at once with reduced motion.
  useEffect(() => {
    const total = prompts[active].steps.length + 1;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      setShown(total);
      return;
    }
    setShown(0);
    const timers: ReturnType<typeof setTimeout>[] = [];
    for (let i = 1; i <= total; i++) timers.push(setTimeout(() => setShown(i), 260 * i));
    return () => timers.forEach(clearTimeout);
  }, [active]);

  const totalMs = prompt.steps.reduce((sum, s) => sum + s.ms, 0);

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <div className="flex flex-col gap-2" role="tablist" aria-label="Sample prompts">
        <p className="font-mono text-[11px] tracking-[0.06em] text-a-muted">TRY A PROMPT</p>
        {prompts.map((p, i) => (
          <button
            key={p.label}
            type="button"
            role="tab"
            aria-selected={i === active}
            onClick={() => setActive(i)}
            className={`min-h-[52px] rounded-xl border px-4 py-3 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent ${
              i === active
                ? "border-a-accent bg-a-surface text-a-text"
                : "border-a-line text-a-muted hover:border-a-strong hover:text-a-text"
            }`}
          >
            <span className="font-mono text-a-accent">&gt; </span>
            &quot;{p.label}&quot;
          </button>
        ))}
      </div>

      <div className="home-terminal flex min-w-0 flex-col">
        <div className="flex min-h-11 items-center justify-between gap-2 border-b border-white/[0.07] px-4">
          <span className="font-mono text-[11.5px] text-white/55">answel MCP · trace</span>
          <span className="font-mono text-[11px] text-white/55">{totalMs} ms total</span>
        </div>
        <div className="h-[296px] space-y-3 overflow-y-auto p-4 font-mono text-[12.5px] leading-relaxed" aria-live="polite">
          <p className="text-white/60">
            <span className="text-emerald-300">you</span> &gt; {prompt.label}
          </p>
          {prompt.steps.map((s, i) => (
            <div
              key={`${active}-${s.tool}-${i}`}
              className={`flex gap-3 transition-opacity duration-300 ${shown > i ? "opacity-100" : "opacity-0"}`}
            >
              <GreenDot lit={shown > i} />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-baseline gap-x-2 text-white">
                  <span>{s.tool}</span>
                  <span className="text-white/45">{s.ms} ms</span>
                  <span className="text-emerald-300">{s.result}</span>
                </p>
                <p className="break-words text-white/50">{s.args}</p>
              </div>
            </div>
          ))}
          <p
            className={`border-t border-white/[0.07] pt-3 text-white/85 transition-opacity duration-300 ${
              shown > prompt.steps.length ? "opacity-100" : "opacity-0"
            }`}
          >
            <span className="text-emerald-300">done</span> · {prompt.outcome}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] px-4 py-3">
          <code className="min-w-0 truncate rounded-full bg-white/[0.06] px-3 py-1.5 font-mono text-[12px] text-white/80">
            {MCP_URL}
          </code>
          <button
            type="button"
            onClick={() => copy(MCP_URL)}
            className="min-h-9 rounded-full border border-white/15 px-4 font-mono text-[11px] tracking-[0.04em] text-white/85 transition-colors hover:border-white/35 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5ce1e6]"
          >
            {copied ? "COPIED" : "COPY ENDPOINT"}
          </button>
        </div>
      </div>
    </div>
  );
}

function ClientCard({ client }: { client: Client }) {
  return (
    <SiteLink
      href="/docs/mcp"
      title={`Connect ${client.name} to the answel MCP server`}
      className="home-card flex flex-col gap-3 p-4 transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent motion-reduce:transition-none motion-reduce:hover:translate-y-0"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="home-logo-tile overflow-hidden [&_img]:rounded-md" aria-hidden="true">
          <BrandLogo mark={client.mark} />
        </span>
        {client.badge && (
          <span className="rounded-full border border-a-strong px-2 py-0.5 font-mono text-[10px] tracking-[0.06em] text-a-accent">
            {client.badge}
          </span>
        )}
      </div>
      <div>
        <p className="text-sm font-medium text-a-text">{client.name}</p>
        <p className="text-xs text-a-muted">{client.note}</p>
      </div>
    </SiteLink>
  );
}

export function McpShowcase({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex flex-col gap-8">
      <PromptPlayground />

      <div className="flex flex-col gap-3">
        <p className="font-mono text-[11px] tracking-[0.06em] text-a-muted">
          WORKS WITH {flagship.length} CLIENTS, ONE ENDPOINT
        </p>
        <div className={`grid grid-cols-2 gap-3 sm:grid-cols-3 ${compact ? "" : "lg:grid-cols-4"}`} data-spotlight>
          {flagship.map((c) => (
            <ClientCard key={c.name} client={c} />
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <p className="font-mono text-[11px] tracking-[0.06em] text-a-muted">
          AND {ecosystem.length} MORE IN THE ECOSYSTEM
        </p>
        <ul className="flex flex-wrap gap-2" aria-label="More MCP clients">
          {ecosystem.map((e) => (
            <li key={e.name}>
              <SiteLink
                href="/docs/mcp"
                className="inline-flex min-h-9 items-center gap-2 rounded-full border border-a-line px-3 text-xs text-a-muted transition-colors hover:border-a-strong hover:text-a-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent"
              >
                <span className="home-logo-tile home-logo-tile-sm !h-6 !w-6 !rounded-md" aria-hidden="true">
                  <BrandLogo mark={e.mark} scale={0.8} />
                </span>
                {e.name}
              </SiteLink>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
