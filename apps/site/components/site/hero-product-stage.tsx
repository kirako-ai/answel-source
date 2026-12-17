"use client";

import { useState } from "react";
import { Logo } from "./logo";

type HeroTab = "inbox" | "mcp";

const TABS: { id: HeroTab; label: string; url: string; badge?: string }[] = [
  { id: "inbox", label: "Inbox", url: "app.answel.com/inbox", badge: "2" },
  { id: "mcp", label: "MCP & Apps", url: "app.answel.com/developers?tab=mcp" },
];

const CONVERSATIONS = [
  {
    id: "maya",
    initials: "ML",
    name: "Maya Lin",
    subject: "Switch plans & cancel anytime?",
    preview: "That's super clear, upgrading now!",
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
              <span>AI AGENT · ANSWERED FROM YOUR DOCS</span>
            </div>
            <p>
              Yes! Up to 3 teammates are already included at no extra cost, and you can cancel in 1
              click anytime from Billing.
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5 font-mono text-[10px]">
              <span className="rounded-full border border-white/[0.1] bg-white/[0.04] px-2 py-0.5 text-white/75">
                Plans &amp; billing
              </span>
              <span className="rounded-full border border-white/[0.1] bg-white/[0.04] px-2 py-0.5 text-white/75">
                Inviting teammates
              </span>
            </div>
          </div>

          {/* Internal note */}
          <div className="ml-auto max-w-[80%] rounded-xl border border-dashed border-[#fbbf24]/30 bg-[#fbbf24]/[0.05] px-3 py-2 text-[11.5px] text-white/80">
            <span className="font-mono text-[10px] text-[#fbbf24]">INTERNAL NOTE · @SAM</span>
            <p className="mt-0.5">She just signed up. Let&apos;s send a quick welcome!</p>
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
        <span className="text-[#4ade80]">●</span> Any other remote MCP client, with OAuth or an API
        key
      </div>
    </div>
  );
}

// Lucide strokes, as in apps/widget/src/icons.tsx: the widget never uses a text glyph or an emoji.
const WIDGET_ICONS = {
  "chevron-left": <path d="m15 18-6-6 6-6" />,
  x: (
    <>
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </>
  ),
  "arrow-right": (
    <>
      <path d="M5 12h14" />
      <path d="m12 5 7 7-7 7" />
    </>
  ),
  "arrow-up": (
    <>
      <path d="m5 12 7-7 7 7" />
      <path d="M12 19V5" />
    </>
  ),
  "thumbs-up": (
    <>
      <path d="M7 10v12" />
      <path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" />
    </>
  ),
  "thumbs-down": (
    <>
      <path d="M17 14V2" />
      <path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z" />
    </>
  ),
  paperclip: (
    <path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" />
  ),
};

function WidgetIcon({ name }: { name: keyof typeof WIDGET_ICONS }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {WIDGET_ICONS[name]}
    </svg>
  );
}

/**
 * Interactive Terminal 2.0 product hero with relatable SaaS support conversations,
 * beside a coded mock of the real widget in dark theme and in the client's colors.
 */
export function HeroProductStage() {
  const [activeTab, setActiveTab] = useState<HeroTab>("inbox");
  const [helpfulVote, setHelpfulVote] = useState<"yes" | "no" | null>(null);
  const current = TABS.find((t) => t.id === activeTab) ?? TABS[0];

  return (
    <div
      data-home-stage
      data-view="inbox"
      className="home-stage home-rise-img grid grid-cols-1 items-stretch gap-4 lg:grid-cols-[minmax(0,1fr)_300px]"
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
            <span className="font-mono text-[10px] text-white/30">Sample data</span>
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
                  { id: null, label: "AI Agent" },
                  { id: null, label: "Knowledge" },
                  { id: null, label: "Engage" },
                  { id: null, label: "Contacts" },
                  { id: null, label: "Analytics" },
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
                        <span className="rounded-full border border-white/[0.12] bg-white/[0.06] px-1.5 py-px font-mono text-[9.5px] text-white/85">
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
            {activeTab === "mcp" && <McpPane />}
          </div>
        </div>
      </figure>

      {/* The real widget in dark theme, in the colors of the fictional client MyApp, beside the app */}
      <div
        data-only="widget"
        className="home-float hw mx-auto w-full max-w-[320px] lg:mx-0 lg:max-w-none"
      >
        <div className="hw-hd">
          <span className="hw-icon-btn" aria-hidden="true">
            <WidgetIcon name="chevron-left" />
          </span>
          <span className="hw-logo" aria-hidden="true">
            M
          </span>
          <div className="min-w-0 flex-1">
            <p className="hw-title">MyApp</p>
            <p className="hw-sub">
              <i className="hw-dot" aria-hidden="true" />
              <span>Typically replies in 2 minutes</span>
            </p>
          </div>
          <span className="hw-icon-btn" aria-hidden="true">
            <WidgetIcon name="x" />
          </span>
        </div>

        <div className="hw-thread">
          <p className="hw-lbl text-center">Today</p>
          <div className="hw-msg hw-msg-me">
            <p className="hw-bubble">Can I invite my co-founder later or cancel anytime?</p>
            <span className="hw-lbl">14:02</span>
          </div>

          <div className="hw-msg hw-msg-them">
            <div className="hw-meta">
              <span className="hw-ai">AI</span>
              <span className="hw-lbl">MyApp · 14:02</span>
            </div>
            <div className="hw-bubble">
              <p>Yes, 3 seats are already included, and you can cancel in 1 click anytime.</p>
              <div className="hw-sources">
                <span className="hw-lbl">Sources</span>
                <span className="hw-source">
                  <WidgetIcon name="arrow-right" />
                  Plans and billing
                </span>
                <span className="hw-source">
                  <WidgetIcon name="arrow-right" />
                  Inviting teammates
                </span>
              </div>
            </div>
            <div className="hw-fb">
              <span aria-live="polite">{helpfulVote ? "Thanks for the feedback" : "Helpful?"}</span>
              <button
                type="button"
                aria-label="Helpful"
                aria-pressed={helpfulVote === "yes"}
                onClick={() => setHelpfulVote("yes")}
              >
                <WidgetIcon name="thumbs-up" />
              </button>
              <button
                type="button"
                aria-label="Not helpful"
                aria-pressed={helpfulVote === "no"}
                onClick={() => setHelpfulVote("no")}
              >
                <WidgetIcon name="thumbs-down" />
              </button>
            </div>
          </div>
        </div>

        <div className="hw-composer" aria-hidden="true">
          <p className="text-[12.5px] text-[var(--hw-muted)]">Write a message…</p>
          <div className="hw-composer-acts">
            <span className="hw-icon-btn">
              <WidgetIcon name="paperclip" />
            </span>
            <span className="hw-send">
              <WidgetIcon name="arrow-up" />
            </span>
          </div>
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
                "How to invite teammates & manage roles",
                "Connect your custom domain in 2 minutes",
                "Export invoices & add your VAT number",
                "Restrict articles to signed-in users only",
                "Set up automatic email forwarding",
              ].map((title) => (
                <li key={title} className="py-2">
                  <span className="block truncate text-white/85">{title}</span>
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
