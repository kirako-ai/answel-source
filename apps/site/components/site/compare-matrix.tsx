"use client";

import { useMemo, useState } from "react";
import { BrandLogo, type BrandMark } from "./home/brand-logo";
import { comparedOn } from "@/lib/competitors";
import { formatCount, pricing } from "@/lib/pricing";
import { PromoPrice } from "./promo-price";

type CellKind = "included" | "paid" | "higher" | "partial" | "no";

interface MatrixCell {
  kind: CellKind;
  label: string;
}

interface FeatureRow {
  id: string;
  category: CategoryId;
  name: string;
  detail?: string;
  answel: MatrixCell;
  intercom: MatrixCell;
  crisp: MatrixCell;
  chatwoot: MatrixCell;
}

type CategoryId =
  | "chat"
  | "inbox"
  | "ai"
  | "knowledge"
  | "engage"
  | "tickets"
  | "mobile"
  | "developers";

const CATEGORIES: { id: CategoryId; label: string }[] = [
  { id: "chat", label: "Chat & Widget" },
  { id: "inbox", label: "Shared Inbox" },
  { id: "ai", label: "AI Agent" },
  { id: "knowledge", label: "Help Center" },
  { id: "engage", label: "Tours, Surveys & Campaigns" },
  { id: "tickets", label: "Tickets & Analytics" },
  { id: "mobile", label: "Mobile & SDKs" },
  { id: "developers", label: "Developers, MCP & Open Source" },
];

const inc = (label = "Included"): MatrixCell => ({ kind: "included", label });
const paid = (label: string): MatrixCell => ({ kind: "paid", label });
const higher = (label: string): MatrixCell => ({ kind: "higher", label });
const part = (label: string): MatrixCell => ({ kind: "partial", label });
const no = (label = "No"): MatrixCell => ({ kind: "no", label });

const FEATURES: FeatureRow[] = [
  // 1. Chat & Widget (7)
  {
    id: "widget-embed",
    category: "chat",
    name: "Embeddable website chat widget",
    answel: inc(),
    intercom: inc(),
    crisp: inc(),
    chatwoot: inc(),
  },
  {
    id: "widget-brand",
    category: "chat",
    name: "Custom colors & dark/light theme",
    answel: inc(),
    intercom: inc(),
    crisp: inc(),
    chatwoot: inc(),
  },
  {
    id: "widget-no-branding",
    category: "chat",
    name: "Your brand only (no forced vendor branding)",
    answel: inc("Included"),
    intercom: higher("Expert ($132/seat)"),
    crisp: higher("Plus ($295/mo)"),
    chatwoot: higher("Enterprise ($99/seat)"),
  },
  {
    id: "widget-translation",
    category: "chat",
    name: "Real-time two-way AI conversation translation",
    detail: "Included at no extra cost and outside AI quotas",
    answel: inc("Included · unlimited"),
    intercom: higher("Advanced ($85/seat)"),
    crisp: higher("Essentials ($95/mo)"),
    chatwoot: no(),
  },
  {
    id: "widget-multilang",
    category: "chat",
    name: "Automatic browser language detection",
    answel: inc("EN, FR, ES, DE"),
    intercom: inc(),
    crisp: inc(),
    chatwoot: inc(),
  },
  {
    id: "widget-hmac",
    category: "chat",
    name: "HMAC-SHA256 verified user identity",
    answel: inc(),
    intercom: inc(),
    crisp: inc(),
    chatwoot: inc(),
  },
  {
    id: "widget-origins",
    category: "chat",
    name: "Allowed domains allowlist",
    answel: inc(),
    intercom: inc(),
    crisp: inc(),
    chatwoot: inc(),
  },

  // 2. Shared Inbox (8)
  {
    id: "inbox-unified",
    category: "inbox",
    name: "Unified live chat + support email inbox",
    answel: inc(),
    intercom: inc(),
    crisp: inc("From Mini ($45)"),
    chatwoot: inc("From Startups"),
  },
  {
    id: "inbox-seats",
    category: "inbox",
    name: "Flat workspace pricing (3 seats included)",
    detail: "No per-seat multiplication for small founding teams",
    answel: inc("Flat · 3 seats"),
    intercom: paid("$29–$132 / seat"),
    crisp: inc("Flat ($45–$295)"),
    chatwoot: paid("$19–$99 / agent"),
  },
  {
    id: "inbox-domain",
    category: "inbox",
    name: "Custom sending email domain (SPF/DKIM)",
    answel: inc(),
    intercom: inc(),
    crisp: higher("Essentials ($95/mo)"),
    chatwoot: inc(),
  },
  {
    id: "inbox-notes",
    category: "inbox",
    name: "Internal notes & @mentions",
    answel: inc(),
    intercom: inc(),
    crisp: inc(),
    chatwoot: inc(),
  },
  {
    id: "inbox-slash",
    category: "inbox",
    name: "Slash commands (/) for saved replies",
    answel: inc(),
    intercom: inc(),
    crisp: inc(),
    chatwoot: inc(),
  },
  {
    id: "inbox-ai-draft",
    category: "inbox",
    name: "1-click AI reply draft inside composer",
    detail: "Draft with Claude from your docs before sending",
    answel: inc("Included"),
    intercom: paid("Copilot add-on ($29/seat)"),
    crisp: higher("Essentials ($95/mo)"),
    chatwoot: higher("Captain AI credits"),
  },
  {
    id: "inbox-snooze",
    category: "inbox",
    name: "Scheduled snooze with automatic reopen",
    answel: inc(),
    intercom: inc(),
    crisp: higher("Essentials ($95/mo)"),
    chatwoot: inc(),
  },
  {
    id: "inbox-rbac",
    category: "inbox",
    name: "Role-based permissions & bulk actions",
    answel: inc(),
    intercom: higher("Advanced ($85/seat)"),
    crisp: higher("Plus ($295/mo)"),
    chatwoot: higher("Enterprise ($99/seat)"),
  },

  // 3. AI Agent (8)
  {
    id: "ai-included",
    category: "ai",
    name: "Monthly AI replies included on base plan",
    detail: "Zero $0.99 per-resolution surprise bills",
    answel: inc("500 / mo included"),
    intercom: paid("$0.99 / outcome"),
    crisp: part("$5–$75 AI credits"),
    chatwoot: part("300–800 credits"),
  },
  {
    id: "ai-overage",
    category: "ai",
    name: "Affordable prepaid AI packs (no runaway bill)",
    answel: inc("$9 / 1,000 replies"),
    intercom: paid("$990 / 1,000 outcomes"),
    crisp: part("Upgrade tier / credits"),
    chatwoot: paid("$20 / 1,000 credits"),
  },
  {
    id: "ai-sources",
    category: "ai",
    name: "Grounded answers citing exact Help Center articles",
    answel: inc(),
    intercom: paid("Fin ($0.99/outcome)"),
    crisp: higher("Essentials ($95/mo)"),
    chatwoot: inc("Captain AI"),
  },
  {
    id: "ai-visitor",
    category: "ai",
    name: "Pre-sales Visitor Agent (lead capture + booking link)",
    answel: inc(),
    intercom: paid("Fin + Workflows"),
    crisp: higher("Essentials ($95/mo)"),
    chatwoot: part("Basic bot"),
  },
  {
    id: "ai-playground",
    category: "ai",
    name: "Built-in AI Playground (test prompts before going live)",
    answel: inc(),
    intercom: inc("Fin preview"),
    crisp: higher("Essentials ($95/mo)"),
    chatwoot: no(),
  },
  {
    id: "ai-gaps",
    category: "ai",
    name: "Automatic Knowledge Gaps report + 1-click Create Article",
    answel: inc(),
    intercom: higher("Higher plans"),
    crisp: no(),
    chatwoot: no(),
  },
  {
    id: "ai-personas",
    category: "ai",
    name: "1-click Persona & tone presets + custom instructions",
    answel: inc(),
    intercom: inc(),
    crisp: higher("Essentials ($95/mo)"),
    chatwoot: part("Basic prompt"),
  },
  {
    id: "ai-handoff",
    category: "ai",
    name: "Deterministic human handoff & webhook",
    answel: inc(),
    intercom: inc(),
    crisp: higher("Essentials ($95/mo)"),
    chatwoot: inc(),
  },

  // 4. Help Center (6)
  {
    id: "hc-base",
    category: "knowledge",
    name: "Public Help Center included on base plan",
    answel: inc("Included"),
    intercom: inc(),
    crisp: higher("Essentials ($95/mo)"),
    chatwoot: inc("From Startups"),
  },
  {
    id: "hc-domain",
    category: "knowledge",
    name: "Custom domain (help.yourdomain.com) + DNS guides",
    answel: inc(),
    intercom: inc(),
    crisp: higher("Essentials ($95/mo)"),
    chatwoot: inc(),
  },
  {
    id: "hc-multilang",
    category: "knowledge",
    name: "Multilingual articles & nested collections",
    answel: inc(),
    intercom: higher("Advanced ($85/seat)"),
    crisp: higher("Essentials ($95/mo)"),
    chatwoot: inc(),
  },
  {
    id: "hc-internal",
    category: "knowledge",
    name: "Internal team-only docs (privately train AI)",
    answel: inc(),
    intercom: higher("Advanced ($85/seat)"),
    crisp: higher("Essentials ($95/mo)"),
    chatwoot: no(),
  },
  {
    id: "hc-restricted",
    category: "knowledge",
    name: "Restricted Help Center (signed-in users only)",
    answel: inc(),
    intercom: higher("Advanced ($85/seat)"),
    crisp: higher("Plus ($295/mo)"),
    chatwoot: no(),
  },
  {
    id: "hc-analytics",
    category: "knowledge",
    name: "Article views, helpfulness votes & failed-search analytics",
    answel: inc(),
    intercom: inc(),
    crisp: higher("Essentials ($95/mo)"),
    chatwoot: part("Views only"),
  },

  // 5. Onboarding, Tours & Growth (8)
  {
    id: "eng-tours",
    category: "engage",
    name: "Interactive Product Tours with live visual CSS picker",
    answel: inc("Included"),
    intercom: paid("Add-on (+$99/mo)"),
    crisp: no(),
    chatwoot: no(),
  },
  {
    id: "eng-tooltips",
    category: "engage",
    name: "Contextual Tooltips pinned to UI elements",
    answel: inc("Included"),
    intercom: paid("Add-on (+$99/mo)"),
    crisp: no(),
    chatwoot: no(),
  },
  {
    id: "eng-checklists",
    category: "engage",
    name: "Event-driven Onboarding Checklists",
    answel: inc("Included"),
    intercom: paid("Add-on (+$99/mo)"),
    crisp: no(),
    chatwoot: no(),
  },
  {
    id: "eng-carousels",
    category: "engage",
    name: "Native Mobile Onboarding Carousels",
    answel: inc("Included"),
    intercom: paid("Add-on (+$99/mo)"),
    crisp: no(),
    chatwoot: no(),
  },
  {
    id: "eng-inapp",
    category: "engage",
    name: "In-app banners, posts & proactive chat messages",
    answel: inc("Included"),
    intercom: inc("Basic · Series add-on"),
    crisp: higher("Essentials ($95/mo)"),
    chatwoot: part("Website campaigns"),
  },
  {
    id: "eng-surveys",
    category: "engage",
    name: "In-app NPS, CSAT & custom multi-question Surveys",
    answel: inc("Included"),
    intercom: paid("Add-on (+$99/mo)"),
    crisp: part("CSAT on Essentials ($95)"),
    chatwoot: part("Post-chat CSAT only"),
  },
  {
    id: "eng-emails",
    category: "engage",
    name: `Segmented Email Campaigns (${formatCount(pricing.includedCampaignEmails)} emails/mo included)`,
    answel: inc(`${formatCount(pricing.includedCampaignEmails)} / mo included`),
    intercom: paid("Billed per email sent"),
    crisp: higher("Essentials ($95/mo)"),
    chatwoot: no(),
  },
  {
    id: "eng-series",
    category: "engage",
    name: "Visual Multi-Step Automated Series (rules, waits, goals)",
    answel: inc("Included"),
    intercom: paid("Add-on (+$99/mo)"),
    crisp: higher("Essentials ($95/mo)"),
    chatwoot: no(),
  },

  // 6. Tickets & Analytics (7)
  {
    id: "tkt-base",
    category: "tickets",
    name: "Support Ticketing included on base plan",
    answel: inc("Included"),
    intercom: inc(),
    crisp: higher("Plus ($295/mo)"),
    chatwoot: no("Conversations only"),
  },
  {
    id: "tkt-kanban",
    category: "tickets",
    name: "Kanban Board + List views with priority filters",
    answel: inc(),
    intercom: inc(),
    crisp: higher("Plus ($295/mo)"),
    chatwoot: no(),
  },
  {
    id: "tkt-forms",
    category: "tickets",
    name: "Custom Ticket Forms embedded in widget",
    answel: inc(),
    intercom: inc(),
    crisp: higher("Plus ($295/mo)"),
    chatwoot: no(),
  },
  {
    id: "tkt-segments",
    category: "tickets",
    name: "Contacts directory, custom attributes & dynamic segments",
    answel: inc(),
    intercom: inc(),
    crisp: higher("Essentials ($95/mo)"),
    chatwoot: inc(),
  },
  {
    id: "tkt-analytics",
    category: "tickets",
    name: "Conversations, Team, AI & CSAT Analytics dashboards",
    answel: inc(),
    intercom: higher("Custom reports on Advanced"),
    crisp: higher("Essentials / Plus"),
    chatwoot: inc(),
  },
  {
    id: "tkt-export",
    category: "tickets",
    name: "1-click CSV & Markdown report export",
    answel: inc(),
    intercom: higher("Advanced ($85/seat)"),
    crisp: higher("Plus ($295/mo)"),
    chatwoot: inc("CSV"),
  },
  {
    id: "tkt-gdpr",
    category: "tickets",
    name: "Self-service GDPR visitor JSON export & deletion",
    answel: inc(),
    intercom: inc(),
    crisp: inc(),
    chatwoot: inc(),
  },

  // 7. Mobile & SDKs (5)
  {
    id: "mob-ios-app",
    category: "mobile",
    name: "Native iOS Admin App with push notifications",
    answel: part("Coming soon"),
    intercom: inc(),
    crisp: inc(),
    chatwoot: inc(),
  },
  {
    id: "mob-android-app",
    category: "mobile",
    name: "Native Android Admin App with push notifications",
    answel: part("Coming soon"),
    intercom: inc(),
    crisp: inc(),
    chatwoot: inc(),
  },
  {
    id: "mob-swift",
    category: "mobile",
    name: "Native iOS SDK (Swift) + APNs push",
    answel: inc(),
    intercom: inc(),
    crisp: inc(),
    chatwoot: part("WebView / community"),
  },
  {
    id: "mob-kotlin",
    category: "mobile",
    name: "Native Android SDK (Kotlin) + FCM push",
    answel: inc(),
    intercom: inc(),
    crisp: inc(),
    chatwoot: part("WebView / community"),
  },
  {
    id: "mob-rn",
    category: "mobile",
    name: "React Native & Expo SDK",
    answel: inc(),
    intercom: inc(),
    crisp: inc(),
    chatwoot: part("Community wrapper"),
  },

  // 8. Developers, MCP & Open Source (7)
  {
    id: "dev-mcp",
    category: "developers",
    name: "First-party Hosted MCP Server (OAuth + API keys, 27+ AI clients)",
    detail: "Claude, ChatGPT, Cursor, VS Code, OpenClaw, Hermes, n8n & more",
    answel: inc("Included · 27+ clients"),
    intercom: part("Beta / limited"),
    crisp: no(),
    chatwoot: part("3rd-party community only"),
  },
  {
    id: "dev-1click-mcp",
    category: "developers",
    name: "1-click Cursor & VS Code MCP deeplink setup",
    answel: inc(),
    intercom: no(),
    crisp: no(),
    chatwoot: no(),
  },
  {
    id: "dev-ai-install",
    category: "developers",
    name: "12-framework snippets + 1-click AI coding agent install prompt",
    answel: inc(),
    intercom: no(),
    crisp: no(),
    chatwoot: no(),
  },
  {
    id: "dev-rest",
    category: "developers",
    name: "Public REST API with OpenAPI 3.1 spec",
    answel: inc(),
    intercom: inc(),
    crisp: inc(),
    chatwoot: inc(),
  },
  {
    id: "dev-webhooks",
    category: "developers",
    name: "Standard Webhooks (HMAC-SHA256 signed, retries, log)",
    answel: inc(),
    intercom: inc(),
    crisp: higher("Essentials ($95/mo)"),
    chatwoot: inc(),
  },
  {
    id: "dev-audit",
    category: "developers",
    name: "Audit Logs with CSV/JSON export included on base plan",
    answel: inc("Included"),
    intercom: higher("Expert ($132/seat)"),
    crisp: higher("Plus ($295/mo)"),
    chatwoot: higher("Enterprise ($99/seat)"),
  },
  {
    id: "dev-oss",
    category: "developers",
    name: "Open source (exact deployed code on GitHub, self-hostable)",
    answel: inc("GNU AGPL-3.0"),
    intercom: no("Closed source"),
    crisp: no("Closed source"),
    chatwoot: part("MIT Core · paid Enterprise"),
  },
];

const logo = (name: string) => `/logos/${name}`;
const MARKS: Record<string, BrandMark> = {
  Intercom: { src: { onDark: logo("intercom-on-dark.svg"), onLight: logo("intercom-on-light.svg") }, size: 18 },
  Crisp: { src: logo("crisp.png"), size: 18 },
  Chatwoot: { src: logo("chatwoot.svg"), size: 18 },
};

function BrandTile({ name }: { name: string }) {
  return (
    <span className="home-logo-tile home-logo-tile-sm" aria-hidden="true">
      {name === "answel" ? (
        <img src="/favicon.svg" alt="" width={16} height={16} decoding="async" draggable={false} />
      ) : (
        <BrandLogo mark={MARKS[name]} scale={0.9} />
      )}
    </span>
  );
}

function StatusBadge({ cell, isAnswel = false }: { cell: MatrixCell; isAnswel?: boolean }) {
  if (cell.kind === "included") {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-medium whitespace-nowrap ${
          isAnswel
            ? "border border-[#5ce1e6]/35 bg-[#5ce1e6]/12 text-a-accent"
            : "border border-emerald-500/25 bg-emerald-500/10 text-emerald-400"
        }`}
      >
        <span aria-hidden="true">✓</span>
        <span>{cell.label}</span>
      </span>
    );
  }
  if (cell.kind === "paid" || cell.kind === "higher") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11.5px] font-medium whitespace-nowrap text-amber-300">
        <span aria-hidden="true">{cell.kind === "paid" ? "$" : "↑"}</span>
        <span>{cell.label}</span>
      </span>
    );
  }
  if (cell.kind === "partial") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.12] bg-white/[0.04] px-2.5 py-0.5 text-[11.5px] whitespace-nowrap text-a-muted">
        <span aria-hidden="true">~</span>
        <span>{cell.label}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/20 bg-rose-500/[0.06] px-2.5 py-0.5 text-[11.5px] whitespace-nowrap text-rose-300/80">
      <span aria-hidden="true">✕</span>
      <span>{cell.label}</span>
    </span>
  );
}

function isAnswelWin(row: FeatureRow): boolean {
  return (
    row.intercom.kind !== "included" ||
    row.crisp.kind !== "included" ||
    row.chatwoot.kind !== "included"
  );
}

export function CompareMatrix() {
  const [category, setCategory] = useState<CategoryId | "all">("all");
  const [onlyWins, setOnlyWins] = useState(false);
  const [query, setQuery] = useState("");

  const scoreboard = useMemo(() => {
    const total = FEATURES.length;
    const countIncluded = (key: "answel" | "intercom" | "crisp" | "chatwoot") =>
      FEATURES.filter((r) => r[key].kind === "included").length;
    const countGated = (key: "intercom" | "crisp" | "chatwoot") =>
      FEATURES.filter((r) => r[key].kind === "paid" || r[key].kind === "higher").length;
    return {
      total,
      answel: countIncluded("answel"),
      intercom: countIncluded("intercom"),
      intercomGated: countGated("intercom"),
      crisp: countIncluded("crisp"),
      crispGated: countGated("crisp"),
      chatwoot: countIncluded("chatwoot"),
      chatwootGated: countGated("chatwoot"),
    };
  }, []);

  const visibleGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    return CATEGORIES.filter((cat) => category === "all" || cat.id === category)
      .map((cat) => ({
        ...cat,
        rows: FEATURES.filter(
          (row) =>
            row.category === cat.id &&
            (!onlyWins || isAnswelWin(row)) &&
            (q === "" ||
              row.name.toLowerCase().includes(q) ||
              (row.detail?.toLowerCase().includes(q) ?? false))
        ),
      }))
      .filter((g) => g.rows.length > 0);
  }, [category, onlyWins, query]);

  const totalVisible = visibleGroups.reduce((sum, g) => sum + g.rows.length, 0);

  return (
    <div className="space-y-8">
      {/* At-a-glance Scoreboard */}
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="home-card home-card-founder flex flex-col gap-3 p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 font-medium text-a-accent">
              <BrandTile name="answel" /> answel
            </span>
            <span className="font-mono text-[11px] text-a-accent">
              <PromoPrice suffix="/mo" /> flat
            </span>
          </div>
          <p className="text-[32px] leading-none font-medium tracking-[-0.04em] text-a-text tabular-nums">
            {scoreboard.answel}
            <span className="text-[18px] text-a-muted"> / {scoreboard.total}</span>
          </p>
          <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
            <div className="h-full w-full rounded-full bg-[#5ce1e6] shadow-[0_0_12px_#5ce1e6]" />
          </div>
          <p className="text-[12.5px] text-a-muted">
            Every single feature included on day one. Zero add-ons, zero tier upgrades.
          </p>
        </div>

        {[
          {
            name: "Intercom",
            price: "$29–$132/seat",
            included: scoreboard.intercom,
            sub: `${scoreboard.intercomGated} gated behind $85+ tiers, $99 add-ons or $0.99/AI`,
          },
          {
            name: "Crisp",
            price: "$45–$295/mo",
            included: scoreboard.crisp,
            sub: `${scoreboard.crispGated} locked behind Essentials ($95) or Plus ($295)`,
          },
          {
            name: "Chatwoot",
            price: "$19–$99/agent",
            included: scoreboard.chatwoot,
            sub: `${scoreboard.chatwootGated} require higher tiers · no tours, tooltips or series`,
          },
        ].map((c) => {
          const pct = Math.round((c.included / scoreboard.total) * 100);
          return (
            <div key={c.name} className="home-card flex flex-col gap-3 p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 font-medium text-a-text">
                  <BrandTile name={c.name} /> {c.name}
                </span>
                <span className="font-mono text-[11px] text-a-muted">{c.price}</span>
              </div>
              <p className="text-[32px] leading-none font-medium tracking-[-0.04em] text-a-text tabular-nums">
                {c.included}
                <span className="text-[18px] text-a-muted"> / {scoreboard.total}</span>
              </p>
              <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
                <div className="h-full rounded-full bg-white/35" style={{ width: `${pct}%` }} />
              </div>
              <p className="text-[12.5px] text-a-muted">{c.sub}</p>
            </div>
          );
        })}
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-a-line bg-a-surface/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCategory("all")}
              className={`cursor-pointer rounded-full px-3 py-1.5 font-mono text-[11px] transition-colors ${
                category === "all"
                  ? "bg-a-accent font-semibold text-a-on-accent"
                  : "border border-a-line text-a-muted hover:text-a-text"
              }`}
            >
              All ({FEATURES.length})
            </button>
            {CATEGORIES.map((cat) => {
              const count = FEATURES.filter((f) => f.category === cat.id).length;
              const active = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  className={`cursor-pointer rounded-full px-3 py-1.5 font-mono text-[11px] transition-colors ${
                    active
                      ? "bg-a-accent font-semibold text-a-on-accent"
                      : "border border-a-line text-a-muted hover:text-a-text"
                  }`}
                >
                  {cat.label} ({count})
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-a-line/70 pt-3">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search 56 features (e.g. tours, MCP, tickets, translation, audit logs)..."
            aria-label="Search comparison features"
            className="h-9 w-full max-w-md rounded-lg border border-a-line bg-a-bg px-3 text-sm text-a-text placeholder:text-a-muted focus:border-a-accent focus:outline-none"
          />
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-a-text select-none">
            <input
              type="checkbox"
              checked={onlyWins}
              onChange={(e) => setOnlyWins(e.target.checked)}
              className="size-4 accent-[#5ce1e6]"
            />
            <span>Show only differences where answel beats competitors</span>
            <span className="font-mono text-[11px] text-a-muted">({totalVisible} shown)</span>
          </label>
        </div>
      </div>

      {/* Full Matrix Table */}
      <div className="home-card overflow-hidden">
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Full 56-feature comparison matrix">
          <table className="w-full min-w-[920px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-white/[0.08] bg-a-surface/90">
                <th scope="col" className="w-[34%] p-4 font-mono text-[11px] text-a-muted uppercase">
                  Feature ({totalVisible})
                </th>
                <th scope="col" className="home-col w-[16.5%] p-4 font-medium text-a-accent">
                  <span className="flex items-center gap-2">
                    <BrandTile name="answel" />
                    <span>
                      answel
                      <span className="block font-mono text-[10px] font-normal text-a-accent/80">
                        <PromoPrice suffix="/mo" /> flat
                      </span>
                    </span>
                  </span>
                </th>
                {[
                  { name: "Intercom", sub: "$29+/seat + add-ons" },
                  { name: "Crisp", sub: "$45–$295/mo" },
                  { name: "Chatwoot", sub: "$19–$99/agent" },
                ].map((c) => (
                  <th key={c.name} scope="col" className="w-[16.5%] p-4 font-medium text-a-text">
                    <span className="flex items-center gap-2">
                      <BrandTile name={c.name} />
                      <span>
                        {c.name}
                        <span className="block font-mono text-[10px] font-normal text-a-muted">
                          {c.sub}
                        </span>
                      </span>
                    </span>
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {visibleGroups.map((group) => (
                <FragmentGroup key={group.id} label={group.label} rows={group.rows} />
              ))}
              {visibleGroups.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-sm text-a-muted">
                    No features match &quot;{query}&quot;.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <p className="text-xs leading-relaxed text-a-muted">
        Matrix reviewed on {comparedOn} against each vendor&apos;s public pricing and feature pages.
        &quot;Included&quot; means available on the vendor&apos;s entry paid plan without requiring a
        higher tier or paid add-on. Spot an update? Write to{" "}
        <a href="mailto:support@answel.com" className="text-a-accent underline underline-offset-2">
          support@answel.com
        </a>{" "}
        and we will verify and update it promptly.
      </p>
    </div>
  );
}

function FragmentGroup({ label, rows }: { label: string; rows: FeatureRow[] }) {
  return (
    <>
      <tr className="border-y border-white/[0.08] bg-white/[0.025]">
        <td
          colSpan={5}
          className="px-4 py-2.5 font-mono text-[11px] font-semibold tracking-[0.08em] text-a-accent uppercase"
        >
          {label} · {rows.length}
        </td>
      </tr>
      {rows.map((row) => (
        <tr
          key={row.id}
          className="border-b border-white/[0.05] transition-colors hover:bg-white/[0.015]"
        >
          <th scope="row" className="p-3.5 align-middle font-normal text-a-text">
            <span className="block text-[13.5px] font-medium leading-snug">{row.name}</span>
            {row.detail && (
              <span className="mt-0.5 block text-[12px] text-a-muted">{row.detail}</span>
            )}
          </th>
          <td className="home-col p-3.5 align-middle">
            <StatusBadge cell={row.answel} isAnswel />
          </td>
          <td className="p-3.5 align-middle">
            <StatusBadge cell={row.intercom} />
          </td>
          <td className="p-3.5 align-middle">
            <StatusBadge cell={row.crisp} />
          </td>
          <td className="p-3.5 align-middle">
            <StatusBadge cell={row.chatwoot} />
          </td>
        </tr>
      ))}
    </>
  );
}

/** Compact 8-pillar scoreboard summary for the Homepage #compare section. */
export function CompareScoreboardSummary() {
  const pillars = [
    { name: "Chat Widget & Live Translation", answel: "All 7 included", others: "Branding & translation gated" },
    { name: "Shared Inbox & AI Draft Copilot", answel: "All 8 included", others: "+$29/seat Copilot or $295 plan" },
    { name: "AI Support & Visitor Agent", answel: "500/mo included", others: "$0.99/outcome on Intercom" },
    { name: "Help Center & Internal Docs", answel: "All 6 included", others: "$95–$295/mo on Crisp" },
    { name: "Tours, Tooltips, Checklists & Series", answel: "All 8 included", others: "+$99/mo add-on or missing" },
    { name: "Tickets, Kanban & Analytics", answel: "All 7 included", others: "$295/mo Plus on Crisp" },
    { name: "Native iOS, Android & RN SDKs", answel: "All 5 included", others: "WebView / community on Chatwoot" },
    { name: "MCP (27+ AI clients) & Open Source", answel: "All 7 included", others: "Closed source or no hosted MCP" },
  ];

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {pillars.map((p) => (
        <div key={p.name} className="home-card flex flex-col gap-2 p-4 text-left">
          <p className="text-[13.5px] font-medium leading-snug text-a-text">{p.name}</p>
          <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-[#5ce1e6]/35 bg-[#5ce1e6]/12 px-2 py-0.5 font-mono text-[10.5px] text-a-accent">
            ✓ {p.answel}
          </span>
          <p className="mt-auto pt-1 text-[12px] text-a-muted">Elsewhere: {p.others}</p>
        </div>
      ))}
    </div>
  );
}
