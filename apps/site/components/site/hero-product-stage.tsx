"use client";

import { useState } from "react";
import { Logo } from "./logo";

type HeroTab = "inbox" | "ai-agent" | "analytics" | "mcp";

const TABS: { id: HeroTab; label: string; url: string; badge?: string }[] = [
  { id: "inbox", label: "Inbox", url: "app.answel.com/inbox", badge: "2" },
  { id: "ai-agent", label: "AI Agent", url: "app.answel.com/ai-agent", badge: "105/500" },
  { id: "analytics", label: "Analytics", url: "app.answel.com/analytics" },
  { id: "mcp", label: "MCP & Apps", url: "app.answel.com/developers?tab=mcp" },
];

const CONVERSATIONS = [
  {
    id: "maya",
    initials: "ML",
    name: "Maya Lin",
    subject: "Switch plans & cancel anytime?",
    preview: "That's super clear — upgrading now!",
    time: "2m",
    status: "open" as const,
    ai: "AI HANDLED",
    unread: 2,
    online: true,
  },
  {
    id: "lucas",
    initials: "LM",
    name: "Lucas Martin",
    subject: "Download VAT invoice for Q4",
    preview: "Needs custom billing address on PDF",
    time: "14m",
    status: "open" as const,
    ai: "AI HANDOFF",
    unread: 0,
    online: true,
  },
  {
    id: "emma",
    initials: "EW",
    name: "Emma Wright",
    subject: "Invite my co-founder to workspace",
    preview: "Will check tomorrow morning",
    time: "1h",
    status: "snoozed" as const,
    snoozeLabel: "09:00",
    unread: 0,
    online: false,
  },
  {
    id: "noah",
    initials: "NB",
    name: "Noah Brooks",
    subject: "Set up help.myapp.com domain",
    preview: "CNAME verified, docs are live!",
    time: "3h",
    status: "closed" as const,
    ai: "AI HANDLED",
    unread: 0,
    online: false,
  },
];

const MCP_CLIENTS = [
  { name: "Claude.ai", tag: "OAUTH", src: "/logos/claude.svg" },
  { name: "ChatGPT", tag: "OAUTH", src: "/logos/openai-on-dark.svg" },
  { name: "Cursor", tag: "1-CLICK", src: "/logos/cursor-on-dark.svg" },
  { name: "VS Code", tag: "1-CLICK", src: "/logos/vscode.svg" },
  { name: "Grok Bot", tag: "MCP", src: "/logos/grok-on-dark.svg" },
  { name: "OpenBot", tag: "MCP", src: "/logos/openbot-run.png" },
  { name: "OpenClaw", tag: "MCP", src: "/logos/openclaw.svg" },
  { name: "ReRun.build", tag: "VAULT", src: "/logos/rerun.png" },
];

function InboxPane() {
  return (
    <div className="grid h-[430px] grid-cols-1 divide-white/[0.06] overflow-hidden md:grid-cols-[232px_minmax(0,1fr)] md:divide-x">
      {/* Conversation list */}
      <div className="flex flex-col border-b border-white/[0.06] md:border-b-0">
        <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] px-3 py-2.5">
          <div className="flex items-center gap-1 font-mono text-[10px]">
            <span className="rounded-full bg-white/[0.1] px-2 py-0.5 text-white">ALL</span>
            <span className="px-1.5 py-0.5 text-white/45">MINE</span>
            <span className="px-1.5 py-0.5 text-white/45">TICKETS</span>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#5ce1e6]/30 bg-[#5ce1e6]/10 px-1.5 py-0.5 font-mono text-[9.5px] whitespace-nowrap text-[#5ce1e6]">
            <i className="size-1.5 rounded-full bg-[#5ce1e6] shadow-[0_0_8px_#5ce1e6]" />2 UNREAD
          </span>
        </div>

        <ul className="divide-y divide-white/[0.05]">
          {CONVERSATIONS.map((c, idx) => {
            const active = idx === 0;
            return (
              <li
                key={c.id}
                className={`relative px-3 py-2.5 text-left transition-colors ${
                  active ? "bg-white/[0.04]" : "bg-transparent"
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-2 left-0 w-[2px] rounded-full bg-[#5ce1e6] shadow-[0_0_10px_#5ce1e6]"
                  />
                )}
                <div className="flex items-start gap-2.5">
                  <span className="relative mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full border border-white/[0.1] bg-white/[0.05] font-mono text-[10px] font-medium text-white/90">
                    {c.initials}
                    {c.online && (
                      <i className="absolute -right-0.5 -bottom-0.5 size-2 rounded-full border border-[#0b0b0c] bg-[#4ade80] shadow-[0_0_6px_#4ade80]" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[12px] font-medium text-white/95">{c.name}</span>
                      <span className="shrink-0 font-mono text-[10px] text-white/40 tabular-nums">
                        {c.time}
                      </span>
                    </div>
                    <p className="truncate text-[11px] text-white/65">{c.subject}</p>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      {c.ai === "AI HANDLED" && (
                        <span className="inline-flex items-center gap-1 rounded border border-[#5ce1e6]/25 bg-[#5ce1e6]/10 px-1.5 py-px font-mono text-[9px] text-[#5ce1e6]">
                          <i className="size-1 rounded-full bg-[#5ce1e6]" />
                          AI HANDLED
                        </span>
                      )}
                      {c.ai === "AI HANDOFF" && (
                        <span className="inline-flex items-center gap-1 rounded border border-[#fbbf24]/30 bg-[#fbbf24]/10 px-1.5 py-px font-mono text-[9px] text-[#fbbf24]">
                          <i className="size-1 rounded-full bg-[#fbbf24]" />
                          AI HANDOFF
                        </span>
                      )}
                      {c.snoozeLabel && (
                        <span className="inline-flex items-center gap-1 rounded border border-[#fbbf24]/25 bg-[#fbbf24]/10 px-1.5 py-px font-mono text-[9px] text-[#fbbf24]">
                          Reopens {c.snoozeLabel}
                        </span>
                      )}
                      <span
                        className={`ml-auto font-mono text-[9px] uppercase ${
                          c.status === "open"
                            ? "text-[#4ade80]"
                            : c.status === "snoozed"
                              ? "text-[#fbbf24]"
                              : "text-white/35"
                        }`}
                      >
                        ● {c.status}
                      </span>
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Active thread */}
      <div className="flex flex-col bg-[#09090b]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-2.5">
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-medium text-white">Maya Lin</span>
            <span className="inline-flex items-center gap-1 rounded-full border border-[#4ade80]/25 bg-[#4ade80]/10 px-2 py-0.5 font-mono text-[10px] text-[#4ade80]">
              <i className="size-1.5 rounded-full bg-[#4ade80] shadow-[0_0_8px_#4ade80]" />
              OPEN
            </span>
          </div>
          <div className="flex items-center gap-1.5 font-mono text-[10.5px]">
            <span className="rounded-full border border-white/[0.1] bg-white/[0.03] px-2.5 py-1 text-white/70">
              Snooze ▾
            </span>
            <span className="rounded-full border border-white/[0.1] bg-white/[0.03] px-2.5 py-1 text-white/70">
              Ticket
            </span>
            <span className="rounded-full bg-white px-2.5 py-1 font-medium text-[#0a0a0a]">
              Resolve
            </span>
          </div>
        </div>

        <div className="flex flex-1 flex-col gap-3 p-4 text-left text-[12px] leading-relaxed">
          {/* Visitor bubble */}
          <div className="max-w-[82%] rounded-xl rounded-bl-sm border border-white/[0.08] bg-[#121215] px-3.5 py-2.5 text-white/90">
            <p>
              Hey! If I start on the monthly plan today, can I invite my co-founder later or cancel
              anytime?
            </p>
            <p className="mt-1 font-mono text-[10px] text-white/35">Maya · 2m ago</p>
          </div>

          {/* AI reply */}
          <div className="ml-auto max-w-[85%] rounded-xl rounded-br-sm border border-[#5ce1e6]/25 bg-[#5ce1e6]/[0.06] px-3.5 py-2.5 text-white/90">
            <div className="mb-1 flex items-center gap-1.5 font-mono text-[10px] text-[#5ce1e6]">
              <i className="size-1.5 rounded-full bg-[#5ce1e6] shadow-[0_0_8px_#5ce1e6]" />
              <span>AI AGENT · ANSWERED FROM YOUR DOCS · 96% CONFIDENCE</span>
            </div>
            <p>
              Yes! Up to 3 teammates are already included at no extra cost, and you can cancel in 1
              click anytime from Billing.
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5 font-mono text-[10px]">
              <span className="rounded-full border border-white/[0.1] bg-white/[0.04] px-2 py-0.5 text-white/75">
                Plans &amp; billing · 98%
              </span>
              <span className="rounded-full border border-white/[0.1] bg-white/[0.04] px-2 py-0.5 text-white/75">
                Inviting teammates · 92%
              </span>
            </div>
          </div>

          {/* Internal note */}
          <div className="ml-auto max-w-[80%] rounded-xl border border-dashed border-[#fbbf24]/30 bg-[#fbbf24]/[0.05] px-3 py-2 text-[11.5px] text-white/80">
            <span className="font-mono text-[10px] text-[#fbbf24]">INTERNAL NOTE · @SAM</span>
            <p className="mt-0.5">She just signed up from Product Hunt — let&apos;s send a quick welcome!</p>
          </div>
        </div>

        {/* Composer */}
        <div className="border-t border-white/[0.06] bg-[#0c0c0e] px-3.5 py-2.5">
          <div className="flex items-center justify-between gap-2 pb-1.5">
            <div className="flex items-center gap-2 font-mono text-[10px]">
              <span className="text-white">Reply</span>
              <span className="text-white/40">Internal Note</span>
              <span className="rounded border border-white/[0.08] bg-white/[0.04] px-1.5 py-px text-white/50">
                / saved replies
              </span>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full border border-[#5ce1e6]/30 bg-[#5ce1e6]/10 px-2 py-0.5 font-mono text-[10px] text-[#5ce1e6]">
              ✦ Draft with Claude
            </span>
          </div>
          <div className="flex items-center justify-between rounded-lg border border-white/[0.08] bg-white/[0.02] px-3 py-2 text-[12px] text-white/40">
            <span>Write a reply or type / for saved replies…</span>
            <span className="rounded-full bg-[#5ce1e6] px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-[#0a0a0a]">
              Send ⌘↵
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

function AiAgentPane() {
  return (
    <div className="flex h-[430px] flex-col justify-between gap-4 overflow-hidden bg-[#09090b] p-4 text-left sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-mono text-[10px] tracking-[0.08em] text-[#5ce1e6]">AI AGENT</p>
          <p className="text-[15px] font-medium text-white">Answers users 24/7 from your Help Center</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#4ade80]/30 bg-[#4ade80]/10 px-2.5 py-0.5 font-mono text-[10px] text-[#4ade80]">
          <i className="size-1.5 rounded-full bg-[#4ade80] shadow-[0_0_8px_#4ade80]" />
          ACTIVE · POWERED BY CLAUDE
        </span>
      </div>

      <div className="grid grid-cols-3 gap-3">
        {[
          { label: "AI REPLIES", value: "105", sub: "395 left of 500", tone: "text-[#5ce1e6]" },
          { label: "AUTO-RESOLVED", value: "75.2%", sub: "Without you lifting a finger", tone: "text-[#4ade80]" },
          { label: "SATISFACTION", value: "92.6%", sub: "Rated helpful by users", tone: "text-[#4ade80]" },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-xl border border-white/[0.08] bg-[#111114] p-3.5 shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]"
          >
            <p className="font-mono text-[9.5px] tracking-[0.06em] text-white/45">{kpi.label}</p>
            <p className="mt-1.5 text-[24px] leading-none font-medium tracking-[-0.03em] text-white tabular-nums">
              {kpi.value}
            </p>
            <p className={`mt-1.5 font-mono text-[10px] ${kpi.tone}`}>{kpi.sub}</p>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-white/[0.08] bg-[#111114] p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <i className="size-2 rounded-full bg-[#fbbf24] shadow-[0_0_8px_#fbbf24]" />
            <span className="text-[12.5px] font-medium text-white">Missing Help Articles (Knowledge Gaps)</span>
          </div>
          <span className="font-mono text-[10px] text-white/45">FIX IN 1 CLICK</span>
        </div>
        <ul className="mt-3 divide-y divide-white/[0.06] text-[12px]">
          {[
            { q: "How do I download a VAT invoice?", count: "7× asked", conf: "42% conf." },
            { q: "How do I change our workspace domain?", count: "5× asked", conf: "58% conf." },
            { q: "Do you offer annual billing discounts?", count: "4× asked", conf: "51% conf." },
          ].map((gap) => (
            <li key={gap.q} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <span className="min-w-0 flex-1 truncate text-white/85">{gap.q}</span>
              <span className="font-mono text-[10px] text-white/45">{gap.count}</span>
              <span className="rounded border border-[#fbbf24]/25 bg-[#fbbf24]/10 px-1.5 py-0.5 font-mono text-[10px] text-[#fbbf24]">
                {gap.conf}
              </span>
              <span className="rounded-md border border-white/[0.12] bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] text-white">
                + Create article
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function AnalyticsPane() {
  return (
    <div className="flex h-[430px] flex-col justify-between gap-4 overflow-hidden bg-[#09090b] p-4 text-left sm:p-5">
      <div className="flex items-center justify-between">
        <div>
          <p className="font-mono text-[10px] tracking-[0.08em] text-[#5ce1e6]">ANALYTICS</p>
          <p className="text-[15px] font-medium text-white">Support volume &amp; customer happiness</p>
        </div>
        <div className="flex items-center gap-1.5 font-mono text-[10px]">
          <span className="rounded-full border border-[#5ce1e6]/40 bg-[#5ce1e6]/10 px-2.5 py-0.5 text-[#5ce1e6]">
            30d
          </span>
          <span className="rounded-full border border-white/[0.1] px-2.5 py-0.5 text-white/55">
            Export CSV
          </span>
        </div>
      </div>

      {/* Luminous neon area chart */}
      <div className="relative overflow-hidden rounded-xl border border-white/[0.08] bg-[#0e0f12] p-4">
        <svg viewBox="0 0 600 180" className="h-[170px] w-full" aria-hidden="true">
          <defs>
            <linearGradient id="heroAreaFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#5ce1e6" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#5ce1e6" stopOpacity="0.01" />
            </linearGradient>
            <filter id="heroNeon" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="3.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          <path
            d="M0 142 C40 130, 55 155, 90 120 C125 88, 150 132, 195 104 C240 76, 265 110, 310 82 C355 54, 385 96, 430 62 C475 28, 510 58, 555 26 C575 16, 588 30, 600 38 L600 180 L0 180 Z"
            fill="url(#heroAreaFill)"
          />
          <path
            d="M0 142 C40 130, 55 155, 90 120 C125 88, 150 132, 195 104 C240 76, 265 110, 310 82 C355 54, 385 96, 430 62 C475 28, 510 58, 555 26 C575 16, 588 30, 600 38"
            fill="none"
            stroke="#5ce1e6"
            strokeWidth="2.5"
            filter="url(#heroNeon)"
          />
          <circle cx="555" cy="26" r="4.5" fill="#5ce1e6" filter="url(#heroNeon)" />
        </svg>
      </div>

      <div className="grid grid-cols-3 gap-3">
        {[
          { k: "AI RESPONSES", v: "105", d: "+18% vs earlier", c: "text-[#5ce1e6]" },
          { k: "HANDOFF RATE", v: "24.8%", d: "-6.2% vs earlier", c: "text-[#fbbf24]" },
          { k: "SATISFACTION", v: "92.6%", d: "+4.1% vs earlier", c: "text-[#4ade80]" },
        ].map((item) => (
          <div key={item.k} className="rounded-xl border border-white/[0.08] bg-[#111114] p-3.5">
            <p className="font-mono text-[9.5px] text-white/45">{item.k}</p>
            <p className="mt-1 text-[22px] font-medium text-white tabular-nums">{item.v}</p>
            <p className={`mt-1 font-mono text-[10px] ${item.c}`}>{item.d}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function McpPane() {
  return (
    <div className="flex h-[430px] flex-col justify-between gap-4 overflow-hidden bg-[#09090b] p-4 text-left sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-mono text-[10px] tracking-[0.08em] text-[#5ce1e6]">MCP &amp; APPS</p>
          <p className="text-[15px] font-medium text-white">Manage support from your favorite AI assistant</p>
        </div>
        <span className="rounded-full border border-[#5ce1e6]/30 bg-[#5ce1e6]/10 px-2.5 py-0.5 font-mono text-[10px] text-[#5ce1e6]">
          https://mcp.answel.com/mcp
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {MCP_CLIENTS.map((client) => (
          <div
            key={client.name}
            className="flex flex-col gap-2 rounded-xl border border-white/[0.08] bg-[#111114] p-3 shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]"
          >
            <div className="flex items-center justify-between">
              <span className="flex size-8 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.04]">
                <img
                  src={client.src}
                  alt={client.name}
                  width={18}
                  height={18}
                  className="size-[18px] object-contain"
                />
              </span>
              <span className="rounded border border-[#5ce1e6]/25 bg-[#5ce1e6]/10 px-1.5 py-px font-mono text-[9px] text-[#5ce1e6]">
                {client.tag}
              </span>
            </div>
            <span className="text-[12px] font-medium text-white">{client.name}</span>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-white/[0.08] bg-[#111114] px-3.5 py-2.5 font-mono text-[11px] text-white/60">
        <span className="text-[#4ade80]">●</span> +19 more: DeepSeek · Kimi · Mistral · Windsurf ·
        Cline · Zed · Raycast · n8n · Zapier · Make · LangChain
      </div>
    </div>
  );
}

/**
 * Interactive Terminal 2.0 product hero with relatable SaaS support conversations
 * and a dark-mode floating chat widget (zero purple badges, zero white-box clash).
 */
export function HeroProductStage() {
  const [activeTab, setActiveTab] = useState<HeroTab>("inbox");
  const [helpfulVote, setHelpfulVote] = useState<"yes" | null>(null);
  const current = TABS.find((t) => t.id === activeTab) ?? TABS[0];

  return (
    <div
      data-home-stage
      data-view="inbox"
      className="home-stage home-rise-img grid grid-cols-1 items-stretch gap-4 lg:grid-cols-[minmax(0,1fr)_280px]"
    >
      {/* Main Terminal 2.0 App Window */}
      <figure
        data-only="inbox"
        className="home-shot overflow-hidden border border-white/[0.1] bg-[#0b0b0c] text-white"
      >
        {/* Window top bar + live interactive view tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] bg-[#0d0d0f] px-3.5 py-2">
          <div className="flex items-center gap-2">
            <span className="flex gap-1.5" aria-hidden="true">
              <i className="size-2.5 rounded-full bg-white/[0.14]" />
              <i className="size-2.5 rounded-full bg-white/[0.14]" />
              <i className="size-2.5 rounded-full bg-white/[0.14]" />
            </span>
            <span className="ml-2 font-mono text-[11px] text-white/45">{current.url}</span>
          </div>
          <div
            role="tablist"
            aria-label="Preview product views"
            className="flex items-center gap-1 rounded-full border border-white/[0.08] bg-white/[0.03] p-0.5"
          >
            {TABS.map((tab) => {
              const selected = tab.id === activeTab;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`cursor-pointer rounded-full px-2.5 py-1 font-mono text-[10.5px] transition-colors ${
                    selected
                      ? "bg-[#5ce1e6] font-semibold text-[#0a0a0a]"
                      : "text-white/60 hover:text-white"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* App body: authentic 8-pillar sidebar + active workspace pane */}
        <div className="grid grid-cols-1 lg:grid-cols-[188px_minmax(0,1fr)]">
          {/* Sidebar */}
          <aside
            aria-label="App navigation preview"
            className="hidden flex-col border-r border-white/[0.07] bg-[#0a0a0b] p-3 text-left lg:flex"
          >
            <div className="flex items-center justify-between px-1.5 pb-3">
              <Logo className="h-[16px] text-white" />
            </div>
            <div className="mb-3 flex items-center gap-2 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5">
              <span className="flex size-5 items-center justify-center rounded-md border border-white/[0.1] bg-[#16161a] font-mono text-[10px] text-white/80">
                M
              </span>
              <span className="truncate text-[12px] font-medium text-white">MyApp</span>
            </div>

            <ul className="space-y-0.5 text-[12px]">
              {(
                [
                  { id: "inbox" as const, label: "Inbox", pill: "2" },
                  { id: "ai-agent" as const, label: "AI Agent", pill: "105/500", ai: true },
                  { id: null, label: "Knowledge" },
                  { id: null, label: "Engage" },
                  { id: null, label: "Contacts" },
                  { id: "analytics" as const, label: "Analytics" },
                ] as const
              ).map((item) => {
                const active = item.id !== null && item.id === activeTab;
                const clickable = item.id !== null;
                return (
                  <li key={item.label}>
                    <button
                      type="button"
                      disabled={!clickable}
                      onClick={() => item.id && setActiveTab(item.id)}
                      className={`relative flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left transition-colors ${
                        active
                          ? "border border-white/[0.1] bg-white/[0.06] text-white"
                          : clickable
                            ? "cursor-pointer text-white/60 hover:bg-white/[0.04] hover:text-white"
                            : "cursor-default text-white/40"
                      }`}
                    >
                      {active && (
                        <span
                          aria-hidden="true"
                          className="absolute top-1/2 left-0 h-3.5 w-[2px] -translate-y-1/2 rounded-full bg-[#5ce1e6] shadow-[0_0_8px_#5ce1e6]"
                        />
                      )}
                      <span>{item.label}</span>
                      {"pill" in item && item.pill && (
                        <span
                          className={`rounded-full px-1.5 py-px font-mono text-[9.5px] ${
                            "ai" in item && item.ai
                              ? "border border-[#5ce1e6]/30 bg-[#5ce1e6]/10 text-[#5ce1e6]"
                              : "border border-white/[0.12] bg-white/[0.06] text-white/85"
                          }`}
                        >
                          {item.pill}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>

            <div className="my-3 h-px bg-white/[0.06]" />
            <p className="px-2.5 pb-1 font-mono text-[9.5px] tracking-[0.08em] text-white/35">
              PLATFORM
            </p>
            <ul className="space-y-0.5 text-[12px]">
              <li>
                <button
                  type="button"
                  onClick={() => setActiveTab("mcp")}
                  className={`relative flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-left transition-colors ${
                    activeTab === "mcp"
                      ? "border border-white/[0.1] bg-white/[0.06] text-white"
                      : "text-white/60 hover:bg-white/[0.04] hover:text-white"
                  }`}
                >
                  {activeTab === "mcp" && (
                    <span
                      aria-hidden="true"
                      className="absolute top-1/2 left-0 h-3.5 w-[2px] -translate-y-1/2 rounded-full bg-[#5ce1e6] shadow-[0_0_8px_#5ce1e6]"
                    />
                  )}
                  <span>MCP &amp; Apps</span>
                </button>
              </li>
              <li className="px-2.5 py-1.5 text-white/40">Developers</li>
              <li className="px-2.5 py-1.5 text-white/40">Settings</li>
            </ul>
          </aside>

          {/* Active workspace content */}
          <div className="min-w-0">
            {activeTab === "inbox" && <InboxPane />}
            {activeTab === "ai-agent" && <AiAgentPane />}
            {activeTab === "analytics" && <AnalyticsPane />}
            {activeTab === "mcp" && <McpPane />}
          </div>
        </div>
      </figure>

      {/* Matching dark-mode Chat Widget cleanly beside the app — zero overlap */}
      <div
        data-only="widget"
        className="home-float mx-auto flex w-full max-w-[320px] flex-col justify-between border border-white/[0.12] bg-[#0f1012] text-left text-white lg:mx-0 lg:max-w-none"
      >
        <div className="flex items-center justify-between border-b border-white/[0.08] bg-[#141518] px-3.5 py-2.5">
          <div className="flex items-center gap-2">
            <span className="flex size-6 items-center justify-center rounded-md bg-white/[0.08] font-mono text-[10px] font-semibold text-[#5ce1e6]">
              M
            </span>
            <div>
              <p className="text-[12px] font-medium leading-tight text-white">Chat with MyApp</p>
              <p className="flex items-center gap-1 font-mono text-[9.5px] text-[#4ade80]">
                <i className="size-1.5 rounded-full bg-[#4ade80] shadow-[0_0_6px_#4ade80]" />
                Typically replies in 2m
              </p>
            </div>
          </div>
          <span className="font-mono text-[11px] text-white/40" aria-hidden="true">
            ×
          </span>
        </div>

        <div className="space-y-2.5 p-3 text-[11.5px] leading-relaxed">
          <div className="ml-auto max-w-[88%] rounded-xl rounded-br-sm bg-white px-3 py-2 text-[#0a0a0a]">
            Can I invite my co-founder later or cancel anytime?
          </div>

          <div className="rounded-xl rounded-bl-sm border border-white/[0.08] bg-[#16171b] p-2.5 text-white/90">
            <div className="mb-1 inline-flex items-center gap-1 rounded-full border border-[#5ce1e6]/30 bg-[#5ce1e6]/10 px-2 py-0.5 font-mono text-[9.5px] font-medium text-[#5ce1e6]">
              <i className="size-1.5 rounded-full bg-[#5ce1e6]" />
              AI
            </div>
            <p className="text-white/85">
              Yes — 3 seats are already included, and you can cancel in 1 click anytime.
            </p>
            <div className="mt-2 space-y-1 border-t border-white/[0.07] pt-2">
              <p className="font-mono text-[9.5px] text-white/45">HELP CENTER SOURCES</p>
              <p className="truncate font-mono text-[10.5px] text-[#5ce1e6]">
                → Plans &amp; billing
              </p>
              <p className="truncate font-mono text-[10.5px] text-[#5ce1e6]">
                → Inviting teammates
              </p>
            </div>
            <div className="mt-2 flex items-center justify-between border-t border-white/[0.06] pt-1.5 font-mono text-[9.5px] text-white/45">
              <span>{helpfulVote ? "Thanks for the feedback!" : "Was this helpful?"}</span>
              <button
                type="button"
                onClick={() => setHelpfulVote("yes")}
                className={`cursor-pointer rounded border px-1.5 py-0.5 transition-colors ${
                  helpfulVote
                    ? "border-[#4ade80]/40 bg-[#4ade80]/15 text-[#4ade80]"
                    : "border-white/[0.1] hover:border-white/25 hover:text-white"
                }`}
              >
                {helpfulVote ? "✓ Helpful" : "👍 Yes"}
              </button>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-white/[0.07] bg-[#121316] px-3 py-2 text-[11px] text-white/40">
          <span>Ask us anything…</span>
          <span className="flex size-6 items-center justify-center rounded-full bg-[#5ce1e6] font-mono text-[11px] font-bold text-[#0a0a0a]">
            ↑
          </span>
        </div>
      </div>
    </div>
  );
}

/** Crisp Terminal 2.0 Help Center mini preview for homepage bento. */
export function HelpCenterMiniPreview() {
  return (
    <div className="px-6 pb-6 md:px-7 md:pb-7">
      <div className="overflow-hidden rounded-xl border border-white/[0.09] bg-[#0d0e11] text-left">
        <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] bg-[#121317] px-3 py-2.5">
          <span className="flex gap-1.5" aria-hidden="true">
            <i className="size-2 rounded-full bg-white/[0.14]" />
            <i className="size-2 rounded-full bg-white/[0.14]" />
            <i className="size-2 rounded-full bg-white/[0.14]" />
          </span>
          <span className="rounded-md border border-white/[0.08] bg-white/[0.03] px-2.5 py-0.5 font-mono text-[10px] text-white/60">
            help.myapp.com
          </span>
          <span className="font-mono text-[9.5px] text-[#5ce1e6]">EN · FR · ES · DE</span>
        </div>
        <div className="space-y-3.5 p-4">
          <div className="flex items-center justify-between rounded-lg border border-white/[0.1] bg-white/[0.03] px-3 py-2 text-[12px] text-white/45">
            <span>Search guides, billing, getting started…</span>
            <span className="rounded border border-white/[0.12] bg-white/[0.05] px-1.5 py-px font-mono text-[9.5px] text-white/65">
              ⌘K
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2 text-[11px]">
            {[
              { name: "Getting Started", count: "8 articles" },
              { name: "Billing & Plans", count: "6 articles" },
              { name: "Troubleshooting", count: "10 articles" },
            ].map((col) => (
              <div
                key={col.name}
                className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-2.5"
              >
                <p className="truncate font-medium text-white/90">{col.name}</p>
                <p className="mt-1 font-mono text-[9.5px] text-white/45">{col.count}</p>
              </div>
            ))}
          </div>
          <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 py-2.5">
            <p className="font-mono text-[9.5px] tracking-[0.06em] text-white/45">POPULAR ARTICLES</p>
            <ul className="mt-2 divide-y divide-white/[0.06] text-[12px]">
              {[
                { title: "How to invite teammates & manage roles", helpful: "98% helpful" },
                { title: "Connect your custom domain in 2 minutes", helpful: "95% helpful" },
                { title: "Export invoices & add your VAT number", helpful: "96% helpful" },
                { title: "Restrict articles to signed-in users only", helpful: "94% helpful" },
                { title: "Set up automatic email forwarding", helpful: "97% helpful" },
              ].map((art) => (
                <li key={art.title} className="flex items-center justify-between gap-2 py-2">
                  <span className="truncate text-white/85">{art.title}</span>
                  <span className="shrink-0 font-mono text-[10px] text-[#4ade80]">{art.helpful}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="flex items-center justify-between border-t border-white/[0.06] pt-2.5 font-mono text-[10px] text-white/50">
            <span>
              <i className="mr-1.5 inline-block size-1.5 rounded-full bg-[#4ade80]" />
              Public · Indexed by Google
            </span>
            <span className="text-[#5ce1e6]">Trains AI automatically</span>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Crisp Terminal 2.0 Kanban Tickets mini preview for homepage bento. */
export function TicketsKanbanMiniPreview() {
  const columns = [
    {
      label: "OPEN",
      dot: "bg-[#5ce1e6]",
      items: [{ title: "Add VAT number to PDF invoice", priority: "HIGH", tone: "text-[#fbbf24]" }],
    },
    {
      label: "IN PROGRESS",
      dot: "bg-[#fbbf24]",
      items: [{ title: "Custom domain SSL setup", priority: "URGENT", tone: "text-[#f87171]" }],
    },
    {
      label: "RESOLVED",
      dot: "bg-[#4ade80]",
      items: [{ title: "Export workspace data to JSON", priority: "NORMAL", tone: "text-white/50" }],
    },
  ];
  return (
    <div className="px-6 pb-6 md:px-7 md:pb-7">
      <div className="grid grid-cols-3 gap-2 text-left">
        {columns.map((col) => (
          <div
            key={col.label}
            className="rounded-xl border border-white/[0.08] bg-[#0d0e11] p-2.5"
          >
            <div className="mb-2 flex items-center gap-1.5 font-mono text-[9px] text-white/50">
              <i className={`size-1.5 rounded-full ${col.dot}`} />
              <span className="truncate">{col.label}</span>
            </div>
            {col.items.map((item) => (
              <div
                key={item.title}
                className="rounded-lg border border-white/[0.08] bg-[#14151a] p-2"
              >
                <p className="line-clamp-2 text-[11px] leading-snug font-medium text-white/90">
                  {item.title}
                </p>
                <p className={`mt-1.5 font-mono text-[9px] ${item.tone}`}>{item.priority}</p>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
