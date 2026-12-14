import type { ReactNode } from "react";
import { StatusBadge } from "./section";

/*
 * Concrete product visuals for the answel.com homepage.
 *
 * Admin surfaces follow the validated "Terminal" direction (docs/design.md):
 * 1px hairline borders, Geist + Geist Mono, flat panels, cyan accent reserved
 * for the primary send action and AI status.
 *
 * Customer-facing surfaces (chat widget, help center, in-app tours/surveys)
 * render inside a neutral light customer-app frame (acme.app) taking the
 * customer's own brand color (#4F46E5), matching how answel ships in production.
 */

function BrowserFrame({
  url,
  badge,
  tone = "admin",
  children,
  className = "",
}: {
  url: string;
  badge?: string;
  tone?: "admin" | "client";
  children: ReactNode;
  className?: string;
}) {
  const isClient = tone === "client";
  return (
    <div
      className={`min-w-0 overflow-hidden rounded-2xl border ${
        isClient ? "border-a-strong bg-[#FFFFFF] text-[#0F172A]" : "border-a-line bg-a-bg text-a-text"
      } ${className}`}
    >
      <div
        className={`flex items-center justify-between gap-3 border-b px-4 py-2.5 font-mono text-[11px] ${
          isClient
            ? "border-[#E5E7EB] bg-[#F8FAFC] text-[#475569]"
            : "border-a-line bg-a-surface text-a-muted"
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex shrink-0 items-center gap-1.5" aria-hidden="true">
            <span
              className={`size-2 rounded-full border ${
                isClient ? "border-[#CBD5E1]" : "border-a-strong"
              }`}
            />
            <span
              className={`size-2 rounded-full border ${
                isClient ? "border-[#CBD5E1]" : "border-a-strong"
              }`}
            />
            <span
              className={`size-2 rounded-full border ${
                isClient ? "border-[#CBD5E1]" : "border-a-strong"
              }`}
            />
          </span>
          <span className="truncate">{url}</span>
        </div>
        {badge && (
          <span
            className={`shrink-0 rounded-[6px] border px-2 py-0.5 text-[10px] tracking-[0.06em] uppercase ${
              isClient
                ? "border-[#CBD5E1] bg-[#FFFFFF] text-[#334155]"
                : "border-a-line bg-a-bg text-a-muted"
            }`}
          >
            {badge}
          </span>
        )}
      </div>
      {children}
    </div>
  );
}

function SmallCheck({ className = "text-a-accent" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      className={`size-3.5 shrink-0 ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3.5 8.5l3 3 6-6.5" />
    </svg>
  );
}

/**
 * Hero composite: full 3-column answel Shared Inbox on the left/main area,
 * paired with the live customer-facing embeddable widget on the right.
 */
export function HeroWorkspaceVisual() {
  const sidebarItems = [
    { label: "Inbox", count: "3", active: true },
    { label: "Tickets", count: "2", active: false },
    { label: "Contacts", count: "", active: false },
    { label: "Campaigns", count: "", active: false },
    { label: "Tours", count: "", active: false },
    { label: "Surveys", count: "", active: false },
    { label: "Articles", count: "24", active: false },
    { label: "Settings", count: "", active: false },
  ];

  const threads = [
    {
      name: "Mia Chen",
      channel: "CHAT",
      age: "2m",
      preview: "How do I verify user identity in the JS widget?",
      tone: "ai" as const,
      status: "AI ANSWERED",
      active: true,
    },
    {
      name: "Lucas Martin",
      channel: "EMAIL",
      age: "14m",
      preview: "Webhook signature fails after rotating secret",
      tone: "open" as const,
      status: "OPEN",
      active: false,
    },
    {
      name: "Sara Okafor",
      channel: "CHAT",
      age: "1h",
      preview: "Can we host our help center on help.acme.app?",
      tone: "snoozed" as const,
      status: "SNOOZED",
      active: false,
    },
  ];

  return (
    <div
      className="grid min-w-0 gap-5 lg:grid-cols-[1.55fr_1fr]"
      aria-label="answel workspace inbox and customer chat widget preview"
    >
      <BrowserFrame url="app.answel.com/inbox" badge="ADMIN WORKSPACE">
        <div className="grid min-w-0 md:grid-cols-[148px_220px_1fr]">
          {/* Sidebar */}
          <aside
            aria-label="Workspace navigation preview"
            className="hidden border-r border-a-line bg-a-bg p-3 md:flex md:flex-col md:gap-1"
          >
            <div className="mb-2 flex items-center justify-between rounded-[10px] border border-a-line px-2.5 py-1.5 text-xs font-medium">
              <span className="truncate">Acme</span>
              <span className="font-mono text-[10px] text-a-muted">PRO</span>
            </div>
            {sidebarItems.map((item) => (
              <div
                key={item.label}
                className={`flex items-center justify-between rounded-[8px] px-2.5 py-1.5 text-xs ${
                  item.active ? "bg-a-surface-2 font-medium text-a-text" : "text-a-muted"
                }`}
              >
                <span>{item.label}</span>
                {item.count && <span className="font-mono text-[11px] text-a-muted">{item.count}</span>}
              </div>
            ))}
          </aside>

          {/* Conversation list */}
          <div className="border-b border-a-line bg-a-surface md:border-r md:border-b-0">
            <div className="flex items-center justify-between border-b border-a-line px-3 py-2.5 font-mono text-[11px] text-a-muted">
              <span>INBOX · 3</span>
              <span className="rounded-full border border-a-text px-2 py-0.5 text-[10px] text-a-text">
                ALL
              </span>
            </div>
            <ul className="divide-y divide-a-line">
              {threads.map((t) => (
                <li
                  key={t.name}
                  className={`flex flex-col gap-1.5 px-3 py-3 text-left ${
                    t.active ? "bg-a-surface-2" : ""
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-medium text-a-text">{t.name}</span>
                    <span className="shrink-0 font-mono text-[10px] text-a-muted">
                      {t.channel} · {t.age}
                    </span>
                  </div>
                  <p className="line-clamp-2 text-xs text-a-muted">{t.preview}</p>
                  <StatusBadge tone={t.tone}>{t.status}</StatusBadge>
                </li>
              ))}
            </ul>
          </div>

          {/* Active thread */}
          <div className="flex min-w-0 flex-col bg-a-bg">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-a-line px-4 py-2.5">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium">Mia Chen</span>
                <StatusBadge tone="ai">AI ANSWERED</StatusBadge>
              </div>
              <div className="flex items-center gap-1.5 font-mono text-[11px]">
                <span className="rounded-full border border-a-line px-2.5 py-1 text-a-muted">
                  Assign
                </span>
                <span className="rounded-full bg-a-text px-2.5 py-1 font-medium text-a-bg">
                  Resolve
                </span>
              </div>
            </div>

            <div className="flex flex-1 flex-col gap-3 p-4 text-xs">
              <div className="flex max-w-[88%] flex-col gap-1 self-start">
                <span className="font-mono text-[10px] text-a-muted">MIA CHEN · 14:02</span>
                <div className="rounded-[12px] bg-a-surface-2 px-3 py-2.5 text-a-text">
                  How do I verify user identity in the JS widget?
                </div>
              </div>

              <div className="flex max-w-[90%] flex-col gap-1 self-end">
                <span className="self-end font-mono text-[10px] text-a-accent">
                  ● AI AGENT · 14:02
                </span>
                <div className="flex flex-col gap-1.5 rounded-[12px] border border-a-line bg-a-bg px-3 py-2.5 text-a-text">
                  <span>
                    Sign the contact&apos;s <code className="font-mono text-[11px]">userId</code> on
                    your server with HMAC-SHA256 and pass it as{" "}
                    <code className="font-mono text-[11px]">userHash</code> in{" "}
                    <code className="font-mono text-[11px]">AnswelWidget.identify()</code>.
                  </span>
                  <span className="font-mono text-[10px] text-a-muted">
                    SOURCE · Identify your users
                  </span>
                </div>
              </div>

              <div className="rounded-[10px] border border-dashed border-a-strong px-3 py-2 text-a-muted">
                <span className="font-mono text-[10px] uppercase">Internal note · Alex</span>
                <p className="mt-0.5 text-xs">
                  @maya Mia is on the Pro plan, double check her allowed origins if she writes back.
                </p>
              </div>
            </div>

            <div className="border-t border-a-line p-3">
              <div className="rounded-[12px] border border-a-strong bg-a-surface p-2.5">
                <div className="mb-1.5 flex items-center gap-3 border-b border-a-line pb-1.5 font-mono text-[11px]">
                  <span className="border-b border-a-text pb-0.5 text-a-text">Reply</span>
                  <span className="text-a-muted">Note</span>
                  <span className="ml-auto text-[10px] text-a-muted">/saved-reply</span>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="truncate text-xs text-a-muted">
                    Reply to Mia Chen via chat...
                  </span>
                  <span className="shrink-0 rounded-full bg-a-accent px-3 py-1 font-mono text-[11px] font-semibold text-a-on-accent">
                    Send
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </BrowserFrame>

      {/* Paired customer-facing widget preview */}
      <BrowserFrame url="acme.app/settings/api" badge="YOUR CUSTOMER SEES" tone="client">
        <div className="flex h-full flex-col justify-between bg-[#F8FAFC] p-4 sm:p-5">
          {/* Minimal host app chrome */}
          <div className="mb-4 flex items-center justify-between rounded-xl border border-[#E5E7EB] bg-[#FFFFFF] px-3.5 py-2.5 text-xs">
            <div className="flex items-center gap-2">
              <span className="size-2.5 rounded-[4px] bg-[#4F46E5]" aria-hidden="true" />
              <span className="font-medium text-[#0F172A]">Acme Dashboard</span>
            </div>
            <span className="font-mono text-[11px] text-[#475569]">WIDGET · SHADOW DOM</span>
          </div>

          {/* Floating customer widget */}
          <div className="flex flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] bg-[#FFFFFF]">
            <div className="flex items-center justify-between bg-[#4F46E5] px-4 py-3 text-[#FFFFFF]">
              <div className="flex flex-col">
                <span className="text-sm font-medium">Acme Support</span>
                <span className="text-[11px] text-[#E0E7FF]">AI answers now · Team in 1 day</span>
              </div>
              <span className="rounded-full bg-[#FFFFFF]/15 px-2 py-0.5 font-mono text-[10px]">
                EN
              </span>
            </div>

            <div className="flex flex-col gap-2.5 p-3.5 text-xs">
              <div className="max-w-[85%] self-end rounded-2xl rounded-br-sm bg-[#4F46E5] px-3 py-2 text-[#FFFFFF]">
                How do I verify user identity in the JS widget?
              </div>
              <div className="flex max-w-[90%] flex-col gap-1.5 self-start rounded-2xl rounded-bl-sm border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-[#0F172A]">
                <span>
                  Sign <code className="font-mono text-[11px]">userId</code> on your server with
                  HMAC-SHA256 and pass <code className="font-mono text-[11px]">userHash</code> to{" "}
                  <code className="font-mono text-[11px]">identify()</code>.
                </span>
                <span className="font-mono text-[10px] text-[#4F46E5]">
                  Article: Identify your users
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <span className="rounded-full border border-[#CBD5E1] px-2.5 py-1 text-[11px] text-[#334155]">
                  That helped
                </span>
                <span className="rounded-full border border-[#CBD5E1] px-2.5 py-1 text-[11px] text-[#334155]">
                  Talk to a human
                </span>
              </div>
            </div>

            <div className="grid grid-cols-4 border-t border-[#E5E7EB] bg-[#FFFFFF] text-center font-mono text-[10px] text-[#475569]">
              <span className="py-2">Home</span>
              <span className="border-t-2 border-[#4F46E5] py-2 font-medium text-[#4F46E5]">
                Chat
              </span>
              <span className="py-2">Help</span>
              <span className="py-2">Tickets</span>
            </div>
          </div>
        </div>
      </BrowserFrame>
    </div>
  );
}

/**
 * Section 02A: Embeddable chat widget mockup on a client site + script snippet.
 */
export function ChatWidgetVisual() {
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <BrowserFrame url="acme.app/billing" badge="NEUTRAL · YOUR BRAND" tone="client">
        <div className="flex flex-col gap-4 bg-[#F8FAFC] p-4 sm:p-5">
          <div className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-[#FFFFFF]">
            <div className="bg-[#0F172A] px-4 py-4 text-[#FFFFFF]">
              <div className="flex items-center justify-between font-mono text-[10px] text-[#94A3B8]">
                <span>ACME SUPPORT</span>
                <span>EN · FR · ES · DE</span>
              </div>
              <p className="mt-2 text-base font-medium">How can we help?</p>
            </div>
            <div className="flex flex-col gap-2.5 p-4 text-xs text-[#0F172A]">
              <div className="flex items-center justify-between rounded-xl border border-[#E2E8F0] p-3">
                <div>
                  <p className="font-medium">Start a conversation</p>
                  <p className="text-[11px] text-[#475569]">AI replies instantly from your docs</p>
                </div>
                <span className="rounded-full bg-[#4F46E5] px-2.5 py-1 font-mono text-[10px] text-[#FFFFFF]">
                  Chat
                </span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-[#E2E8F0] p-3">
                <div>
                  <p className="font-medium">Search help articles</p>
                  <p className="text-[11px] text-[#475569]">24 articles in 4 languages</p>
                </div>
                <span className="font-mono text-[11px] text-[#475569]">24</span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-[#E2E8F0] p-3">
                <div>
                  <p className="font-medium">Your open ticket</p>
                  <p className="text-[11px] text-[#475569]">TKT-142 · Waiting on customer</p>
                </div>
                <span className="rounded-full bg-[#FEF3C7] px-2 py-0.5 font-mono text-[10px] text-[#92400E]">
                  OPEN
                </span>
              </div>
            </div>
            <div className="grid grid-cols-5 border-t border-[#E5E7EB] text-center font-mono text-[10px] text-[#475569]">
              <span className="border-t-2 border-[#4F46E5] py-2 font-medium text-[#4F46E5]">
                Home
              </span>
              <span className="py-2">Chat</span>
              <span className="py-2">Help</span>
              <span className="py-2">Tickets</span>
              <span className="py-2">Tasks</span>
            </div>
          </div>
        </div>
      </BrowserFrame>

      <div className="overflow-hidden rounded-2xl border border-a-line bg-a-surface">
        <div className="flex items-center justify-between border-b border-a-line px-4 py-2.5 font-mono text-[11px] text-a-muted">
          <span>index.html</span>
          <span>1 SCRIPT TAG · SHADOW DOM</span>
        </div>
        <pre className="site-code !py-3.5 !text-xs">
          {'<script\n  src="'}
          <b>https://cdn.answel.com/widget.js</b>
          {'"\n  data-answel-convex-url="'}
          <b>https://your-backend.convex.cloud</b>
          {'"\n  data-answel-workspace-id="'}
          <b>ws_01j9x...</b>
          {'"\n></script>'}
        </pre>
      </div>
    </div>
  );
}

/**
 * Section 02B: Shared Inbox detail showing email + chat channels, assignment,
 * internal notes, mentions, and saved replies.
 */
export function SharedInboxVisual() {
  return (
    <BrowserFrame url="app.answel.com/inbox/conv_842" badge="EMAIL + CHAT INBOX">
      <div className="flex flex-col bg-a-bg">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-a-line px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium">Lucas Martin</span>
            <span className="rounded-[6px] border border-a-line bg-a-surface px-2 py-0.5 font-mono text-[10px] text-a-muted">
              EMAIL · support@acme.app
            </span>
            <StatusBadge tone="open">OPEN</StatusBadge>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
            <span className="rounded-full border border-a-line px-2.5 py-1 text-a-text">
              Assigned: Maya
            </span>
            <span className="rounded-full border border-a-line px-2.5 py-1 text-a-muted">
              Snooze
            </span>
          </div>
        </div>

        {/* Thread messages */}
        <div className="flex flex-col gap-3 p-4 text-xs">
          <div className="flex flex-col gap-1">
            <span className="font-mono text-[10px] text-a-muted">
              LUCAS MARTIN · EMAIL · 14M AGO · TRANSLATED FROM FR
            </span>
            <div className="rounded-[12px] bg-a-surface-2 px-3.5 py-2.5 text-a-text">
              Subject: Webhook signature fails after rotating secret
              <p className="mt-1 text-a-muted">
                We rotated our webhook secret this morning and started getting 400 errors on our
                staging endpoint.
              </p>
            </div>
          </div>

          <div className="rounded-[10px] border border-dashed border-a-strong bg-a-surface px-3.5 py-2.5">
            <div className="flex items-center justify-between font-mono text-[10px] text-a-muted">
              <span>INTERNAL NOTE · ALEX</span>
              <span>VISIBLE TO TEAM ONLY</span>
            </div>
            <p className="mt-1 text-xs text-a-text">
              <span className="text-a-accent">@maya</span> Old and new signatures are both sent for
              24 hours during rotation. Check if their server splits{" "}
              <code className="font-mono text-[11px]">webhook-signature</code> on spaces.
            </p>
          </div>

          {/* Saved reply popover preview */}
          <div className="rounded-[12px] border border-a-strong bg-a-surface p-3">
            <div className="mb-2 flex items-center justify-between border-b border-a-line pb-2 font-mono text-[10px] text-a-muted">
              <span>SAVED REPLIES · MATCHING &quot;/rotate&quot;</span>
              <span className="text-a-accent">ENTER TO INSERT</span>
            </div>
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between rounded-[8px] bg-a-surface-2 px-2.5 py-2">
                <span className="font-mono text-[11px] text-a-text">/webhook-rotate</span>
                <span className="truncate pl-3 text-[11px] text-a-muted">
                  During secret rotation, both v1 signatures are sent for 24h...
                </span>
              </div>
              <div className="flex items-center justify-between px-2.5 py-1.5">
                <span className="font-mono text-[11px] text-a-muted">/webhook-verify</span>
                <span className="truncate pl-3 text-[11px] text-a-muted">
                  Verify against the raw request body with standardwebhooks...
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Composer footer */}
        <div className="flex items-center justify-between gap-2 border-t border-a-line bg-a-surface px-4 py-2.5 font-mono text-[11px]">
          <span className="truncate text-a-muted">Reply sends by email in the same thread</span>
          <span className="shrink-0 rounded-full bg-a-accent px-3.5 py-1 font-semibold text-a-on-accent">
            Send email
          </span>
        </div>
      </div>
    </BrowserFrame>
  );
}

/**
 * Section 04A: Public Help Center on a customer's custom domain.
 */
export function HelpCenterVisual() {
  const collections = [
    { name: "Getting Started", articles: 8, views: "1.4k views" },
    { name: "Billing & Invoices", articles: 5, views: "620 views" },
    { name: "API & Webhooks", articles: 12, views: "2.1k views" },
    { name: "Security & Privacy", articles: 6, views: "410 views" },
  ];

  return (
    <BrowserFrame url="help.acme.app" badge="CUSTOM DOMAIN · SEO" tone="client">
      <div className="flex flex-col gap-4 bg-[#FFFFFF] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] pb-3">
          <div className="flex items-center gap-2">
            <span className="size-2.5 rounded-[4px] bg-[#4F46E5]" aria-hidden="true" />
            <span className="text-sm font-medium text-[#0F172A]">Acme Help Center</span>
          </div>
          <div className="flex items-center gap-1.5 font-mono text-[10px] text-[#475569]">
            <span className="rounded border border-[#4F46E5] px-1.5 py-0.5 text-[#4F46E5]">EN</span>
            <span className="rounded border border-[#E5E7EB] px-1.5 py-0.5">FR</span>
            <span className="rounded border border-[#E5E7EB] px-1.5 py-0.5">ES</span>
            <span className="rounded border border-[#E5E7EB] px-1.5 py-0.5">DE</span>
          </div>
        </div>

        <div className="rounded-[10px] border border-[#CBD5E1] bg-[#F8FAFC] px-3.5 py-2.5 text-xs text-[#475569]">
          Search 31 articles across 4 collections...
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {collections.map((c) => (
            <div
              key={c.name}
              className="flex flex-col gap-1 rounded-xl border border-[#E5E7EB] bg-[#FFFFFF] p-3"
            >
              <span className="text-xs font-medium text-[#0F172A]">{c.name}</span>
              <span className="font-mono text-[10px] text-[#475569]">
                {c.articles} ARTICLES · {c.views.toUpperCase()}
              </span>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 py-2.5 text-[11px] text-[#334155]">
          <span className="font-medium">Auto-indexed for AI agent</span>
          <span className="font-mono text-[10px] text-[#077A82]">● 31 ARTICLES SYNCED</span>
        </div>
      </div>
    </BrowserFrame>
  );
}

/**
 * Section 04B: Tickets with custom intake forms and customer-visible status.
 */
export function TicketsVisual() {
  return (
    <BrowserFrame url="app.answel.com/tickets/TKT-142" badge="TICKETS + FORMS">
      <div className="flex flex-col bg-a-bg">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-a-line px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs text-a-muted">TKT-142</span>
            <span className="text-sm font-medium">Custom domain SSL pending</span>
          </div>
          <StatusBadge tone="snoozed">WAITING ON CUSTOMER</StatusBadge>
        </div>

        {/* Custom form fields submitted via widget */}
        <div className="grid grid-cols-2 gap-px border-b border-a-line bg-a-line text-xs sm:grid-cols-3">
          <div className="bg-a-surface p-3">
            <p className="font-mono text-[10px] text-a-muted">FORM</p>
            <p className="mt-0.5 font-medium">DNS &amp; Domains</p>
          </div>
          <div className="bg-a-surface p-3">
            <p className="font-mono text-[10px] text-a-muted">DOMAIN</p>
            <p className="mt-0.5 font-mono text-[11px]">help.acme.app</p>
          </div>
          <div className="col-span-2 bg-a-surface p-3 sm:col-span-1">
            <p className="font-mono text-[10px] text-a-muted">PRIORITY</p>
            <p className="mt-0.5 font-medium text-a-snoozed">High</p>
          </div>
        </div>

        <div className="flex flex-col gap-3 p-4 text-xs">
          <div className="rounded-[10px] border border-a-line bg-a-surface p-3">
            <div className="flex items-center justify-between font-mono text-[10px] text-a-muted">
              <span>REPLY TO CUSTOMER · VISIBLE IN WIDGET</span>
              <span>10M AGO</span>
            </div>
            <p className="mt-1 text-a-text">
              We checked the CNAME record. Remove the old A record on{" "}
              <code className="font-mono text-[11px]">help.acme.app</code> and SSL will issue
              within two minutes.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-dashed border-a-strong px-3 py-2 font-mono text-[11px] text-a-muted">
            <span>TRACKED IN WIDGET · TICKETS TAB</span>
            <span className="text-a-text">Submitted → In Progress → Resolved</span>
          </div>
        </div>
      </div>
    </BrowserFrame>
  );
}

/**
 * Section 05A: Product tours, tooltips, checklists, and in-app banners inside a customer app.
 */
export function OnboardingVisual() {
  const checklistTasks = [
    { label: "Create your workspace", done: true, meta: "Completed" },
    { label: "Install widget script", done: true, meta: "Auto: widget_loaded" },
    { label: "Invite a teammate", done: false, meta: "Auto: member_invited" },
    { label: "Activate AI agent", done: false, meta: "Launch tour" },
  ];

  return (
    <BrowserFrame url="acme.app/dashboard" badge="IN-APP ENGAGEMENT" tone="client">
      <div className="flex flex-col bg-[#F8FAFC]">
        {/* In-app banner */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#C7D2FE] bg-[#EEF2FF] px-4 py-2 text-xs text-[#1E1B4B]">
          <span>
            <strong className="font-mono text-[10px] tracking-[0.06em] uppercase text-[#4F46E5]">
              BANNER
            </strong>{" "}
            New: Connect Claude or ChatGPT to your workspace via MCP.
          </span>
          <span className="font-mono text-[11px] font-medium text-[#4F46E5]">Read docs →</span>
        </div>

        <div className="grid gap-4 p-4 sm:p-5 lg:grid-cols-[1.15fr_0.85fr]">
          {/* Left canvas: Tour pointer + Tooltip beacon */}
          <div className="flex flex-col justify-between gap-4 rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-4">
            {/* Highlighted target button + Tour pointer card */}
            <div className="flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="rounded-lg border-2 border-[#4F46E5] bg-[#EEF2FF] px-3 py-1.5 text-xs font-medium text-[#1E1B4B]">
                  + Add webhook endpoint
                </span>
                {/* Tooltip beacon */}
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 text-xs text-[#334155]">
                  <span className="relative flex size-2.5" aria-hidden="true">
                    <span className="absolute inline-flex size-full rounded-full bg-[#4F46E5]/30" />
                    <span className="relative m-auto size-1.5 rounded-full bg-[#4F46E5]" />
                  </span>
                  API Keys
                </span>
              </div>

              {/* Tour card */}
              <div className="rounded-xl border border-[#CBD5E1] bg-[#FFFFFF] p-3.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-1 font-mono text-[10px] text-[#475569]">
                  <span className="text-[#4F46E5]">PRODUCT TOUR · STEP 2 OF 4</span>
                  <span>SELECTOR: [data-tour=&quot;webhooks&quot;]</span>
                </div>
                <p className="mt-1.5 font-medium text-[#0F172A]">Connect your first webhook</p>
                <p className="mt-1 text-[#475569]">
                  Forward new conversations and captured leads to your backend or CRM in real time.
                </p>
                <div className="mt-3 flex items-center justify-between">
                  <span className="text-[11px] text-[#64748B]">Remind me later</span>
                  <div className="flex gap-1.5">
                    <span className="rounded-full border border-[#CBD5E1] px-2.5 py-1 text-[11px] text-[#334155]">
                      Back
                    </span>
                    <span className="rounded-full bg-[#4F46E5] px-3 py-1 text-[11px] font-medium text-[#FFFFFF]">
                      Next
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Tooltip card preview */}
            <div className="rounded-xl border border-[#0F172A] bg-[#0F172A] px-3.5 py-2.5 text-xs text-[#F8FAFC]">
              <span className="font-mono text-[10px] text-[#5CE1E6]">TOOLTIP · ON CLICK</span>
              <p className="mt-0.5">
                Create scoped read or read/write keys for scripts and MCP agents.
              </p>
            </div>
          </div>

          {/* Right canvas: Onboarding Checklist */}
          <div className="flex flex-col gap-3 rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-4 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-medium text-[#0F172A]">Onboarding checklist</span>
              <span className="font-mono text-[11px] text-[#4F46E5]">2 / 4</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
              <div className="h-full w-1/2 rounded-full bg-[#4F46E5]" />
            </div>
            <ul className="flex flex-col gap-2">
              {checklistTasks.map((task) => (
                <li
                  key={task.label}
                  className="flex items-start gap-2.5 rounded-lg border border-[#E5E7EB] p-2.5"
                >
                  <span
                    className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border ${
                      task.done
                        ? "border-[#4F46E5] bg-[#4F46E5] text-[#FFFFFF]"
                        : "border-[#CBD5E1] bg-[#FFFFFF]"
                    }`}
                    aria-hidden="true"
                  >
                    {task.done && <SmallCheck className="size-2.5 text-[#FFFFFF]" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p
                      className={`font-medium ${
                        task.done ? "text-[#64748B] line-through" : "text-[#0F172A]"
                      }`}
                    >
                      {task.label}
                    </p>
                    <p className="font-mono text-[10px] text-[#64748B]">{task.meta}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </BrowserFrame>
  );
}

/**
 * Section 05B: In-App Surveys (NPS + analytics strip).
 */
export function SurveysVisual() {
  const scores = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-[1.1fr_0.9fr]">
      <BrowserFrame url="acme.app/reports" badge="NPS SURVEY · SMALL FORMAT" tone="client">
        <div className="flex flex-col gap-3 bg-[#FFFFFF] p-4 sm:p-5 text-xs">
          <div className="flex items-center justify-between font-mono text-[10px] text-[#475569]">
            <span>TRIGGER: ON EVENT &quot;export_completed&quot;</span>
            <span>1 OF 2</span>
          </div>
          <p className="text-sm font-medium text-[#0F172A]">
            How likely are you to recommend Acme to a fellow developer?
          </p>
          <div className="grid grid-cols-11 gap-1" role="list" aria-label="NPS score 0 to 10">
            {scores.map((n) => (
              <span
                key={n}
                role="listitem"
                className={`flex h-8 items-center justify-center rounded-[6px] border font-mono text-[11px] ${
                  n === 9
                    ? "border-[#4F46E5] bg-[#4F46E5] font-semibold text-[#FFFFFF]"
                    : "border-[#CBD5E1] bg-[#F8FAFC] text-[#334155]"
                }`}
              >
                {n}
              </span>
            ))}
          </div>
          <div className="flex justify-between font-mono text-[10px] text-[#64748B]">
            <span>0 · NOT LIKELY</span>
            <span>10 · VERY LIKELY</span>
          </div>
          <div className="rounded-[10px] border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 text-[#334155]">
            Fast setup, and the MCP server saves me an hour every week.
          </div>
        </div>
      </BrowserFrame>

      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-a-line bg-a-surface p-5">
        <div className="flex items-center justify-between font-mono text-[11px] text-a-muted">
          <span>SURVEY ANALYTICS · 30 DAYS</span>
          <span className="text-a-accent">CSV + WEBHOOK</span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-[10px] border border-a-line bg-a-bg p-3">
            <p className="font-mono text-[10px] text-a-muted">NPS SCORE</p>
            <p className="mt-1 text-2xl font-medium tracking-[-0.03em] text-a-open">+64</p>
          </div>
          <div className="rounded-[10px] border border-a-line bg-a-bg p-3">
            <p className="font-mono text-[10px] text-a-muted">RESPONSE</p>
            <p className="mt-1 text-2xl font-medium tracking-[-0.03em]">42%</p>
          </div>
          <div className="rounded-[10px] border border-a-line bg-a-bg p-3">
            <p className="font-mono text-[10px] text-a-muted">COMPLETED</p>
            <p className="mt-1 text-2xl font-medium tracking-[-0.03em]">184</p>
          </div>
        </div>
        <div className="flex flex-col gap-1.5 border-t border-a-line pt-3 font-mono text-[11px] text-a-muted">
          <div className="flex justify-between">
            <span>Formats</span>
            <span className="text-a-text">NPS, stars, scale, choice, text</span>
          </div>
          <div className="flex justify-between">
            <span>Contact sync</span>
            <span className="text-a-text">Store answer as custom attribute</span>
          </div>
          <div className="flex justify-between">
            <span>Webhook</span>
            <span className="text-a-accent">survey.response_completed</span>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Section 06: Outbound email campaigns and visual automated Series flow.
 */
export function OutboundSeriesVisual() {
  return (
    <div className="grid min-w-0 gap-5 lg:grid-cols-[1.25fr_0.95fr]">
      {/* Visual Series flow */}
      <BrowserFrame url="app.answel.com/campaigns/series/onboarding" badge="AUTOMATED SERIES">
        <div className="flex flex-col items-center gap-0 bg-a-bg p-5 text-xs">
          {/* Trigger block */}
          <div className="w-full max-w-[340px] rounded-xl border border-a-accent bg-a-surface p-3">
            <div className="flex items-center justify-between font-mono text-[10px] text-a-accent">
              <span>ENTRY TRIGGER</span>
              <span>ACTIVE</span>
            </div>
            <p className="mt-1 font-medium text-a-text">Contact identified · plan = trial</p>
          </div>

          <span className="h-5 border-l border-dashed border-a-strong" aria-hidden="true" />

          {/* Wait block */}
          <div className="w-full max-w-[240px] rounded-xl border border-a-line bg-a-surface px-3.5 py-2.5 text-center">
            <span className="font-mono text-[10px] text-a-muted">WAIT · 2 DAYS</span>
          </div>

          <span className="h-5 border-l border-dashed border-a-strong" aria-hidden="true" />

          {/* Rule block */}
          <div className="w-full max-w-[340px] rounded-xl border border-dashed border-a-strong bg-a-surface p-3 text-center">
            <span className="font-mono text-[10px] text-a-muted">RULE CHECK</span>
            <p className="mt-0.5 font-medium">Event &quot;widget_loaded&quot; count = 0?</p>
          </div>

          {/* Branch connectors */}
          <div className="grid w-full max-w-[440px] grid-cols-2 gap-3 pt-4">
            <div className="flex flex-col gap-1 rounded-xl border border-a-line bg-a-surface p-3">
              <span className="font-mono text-[10px] text-a-open">YES · EMAIL</span>
              <p className="font-medium text-a-text">Need help installing?</p>
              <p className="text-[11px] text-a-muted">
                Sent from hello@mail.acme.app with {"{{user.name}}"}
              </p>
            </div>
            <div className="flex flex-col gap-1 rounded-xl border border-a-line bg-a-surface p-3">
              <span className="font-mono text-[10px] text-a-accent">NO · IN-APP POST</span>
              <p className="font-medium text-a-text">Turn on your AI agent</p>
              <p className="text-[11px] text-a-muted">Shown inside the web widget on next visit</p>
            </div>
          </div>
        </div>
      </BrowserFrame>

      {/* Email campaign & custom sending domain card */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-a-line bg-a-surface p-5">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-a-line pb-3">
            <div>
              <p className="font-mono text-[10px] text-a-muted">EMAIL CAMPAIGN · VERIFIED DOMAIN</p>
              <p className="mt-0.5 text-sm font-medium">Release notes: API v1 and MCP</p>
            </div>
            <StatusBadge tone="open">VERIFIED</StatusBadge>
          </div>

          <div className="flex flex-col gap-1.5 font-mono text-[11px] text-a-muted">
            <div className="flex justify-between gap-2">
              <span>From</span>
              <span className="truncate text-a-text">Acme &lt;hello@mail.acme.app&gt;</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>DNS auth</span>
              <span className="text-a-open">DKIM (3 CNAME) + DMARC</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Audience</span>
              <span className="text-a-text">Segment: Active developers</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Unsubscribe</span>
              <span className="text-a-text">Footer + List-Unsubscribe header</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 border-t border-a-line pt-4 sm:grid-cols-4">
          {[
            { k: "SENT", v: "2,410" },
            { k: "DELIVERED", v: "2,394" },
            { k: "BOUNCED", v: "12" },
            { k: "UNSUB", v: "4" },
          ].map((stat) => (
            <div key={stat.k} className="rounded-[10px] border border-a-line bg-a-bg p-2.5">
              <p className="font-mono text-[10px] text-a-muted">{stat.k}</p>
              <p className="mt-0.5 font-mono text-sm font-medium">{stat.v}</p>
            </div>
          ))}
        </div>

        <p className="font-mono text-[11px] text-a-muted">
          10,000 CAMPAIGN EMAILS/MONTH INCLUDED · NO TRACKING PIXELS
        </p>
      </div>
    </div>
  );
}

/**
 * Section 07A: Mobile admin app phone frame (iOS & Android, Terminal dark theme).
 */
export function MobileAdminVisual() {
  const rows = [
    {
      name: "Lucas Martin",
      time: "now",
      text: "Thanks, splitting the header fixed it.",
      tone: "open" as const,
      status: "OPEN",
    },
    {
      name: "Mia Chen",
      time: "4m",
      text: "Answered from Identify your users.",
      tone: "ai" as const,
      status: "AI ANSWERED",
    },
    {
      name: "Devon Park",
      time: "22m",
      text: "Can we invite a 4th seat mid-cycle?",
      tone: "open" as const,
      status: "OPEN",
    },
  ];

  return (
    <div className="mx-auto w-full max-w-[320px] overflow-hidden rounded-[28px] border border-a-strong bg-a-bg p-3">
      <div className="overflow-hidden rounded-[20px] border border-a-line bg-a-bg">
        {/* Status bar */}
        <div className="flex items-center justify-between border-b border-a-line bg-a-surface px-4 py-2 font-mono text-[10px] text-a-muted">
          <span>9:41</span>
          <span>ANSWEL ADMIN</span>
          <span>APNs · FCM</span>
        </div>

        {/* Native push notification banner */}
        <div className="border-b border-a-line bg-a-surface-2 px-3.5 py-2.5 text-xs">
          <div className="flex items-center justify-between font-mono text-[10px] text-a-accent">
            <span>● PUSH NOTIFICATION</span>
            <span>NOW</span>
          </div>
          <p className="mt-0.5 font-medium text-a-text">Lucas Martin replied by email</p>
          <p className="truncate text-[11px] text-a-muted">
            Thanks, splitting the header fixed it.
          </p>
        </div>

        {/* Mobile Inbox header & filter pills */}
        <div className="flex items-center gap-1.5 border-b border-a-line px-3.5 py-2.5 font-mono text-[10px]">
          <span className="rounded-full border border-a-text px-2.5 py-0.5 text-a-text">ALL</span>
          <span className="rounded-full border border-a-line px-2.5 py-0.5 text-a-muted">OPEN</span>
          <span className="rounded-full border border-a-line px-2.5 py-0.5 text-a-muted">AI</span>
          <span className="ml-auto text-a-muted">TICKETS</span>
        </div>

        {/* Conversations */}
        <ul className="divide-y divide-a-line">
          {rows.map((r) => (
            <li key={r.name} className="flex flex-col gap-1 px-3.5 py-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-a-text">{r.name}</span>
                <span className="font-mono text-[10px] text-a-muted">{r.time}</span>
              </div>
              <p className="truncate text-xs text-a-muted">{r.text}</p>
              <StatusBadge tone={r.tone}>{r.status}</StatusBadge>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
