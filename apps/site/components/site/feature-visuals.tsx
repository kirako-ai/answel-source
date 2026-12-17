import type { FeatureSlug } from "@/lib/feature-pages";
import { formatCount, pricing } from "@/lib/pricing";
import { links } from "@/lib/shared";
import { ArchitectureDiagram, SeriesDiagram } from "./home/figures";
import { KotlinIcon, ReactIcon, SwiftIcon } from "./home/icons";
import { AppWindow, Shot } from "./home/shots";

/*
 * Static, server-rendered product visuals for each /features/[slug] page.
 * Zero extra client JS. Admin UI follows the Terminal palette; widget UI uses
 * the client's color (.hw, blue #2563eb), never answel cyan.
 */

function StatStrip({ items }: { items: { k: string; v: string }[] }) {
  return (
    <dl className="grid gap-px overflow-hidden rounded-xl border border-a-line bg-a-line sm:grid-cols-3">
      {items.map((item) => (
        <div key={item.k} className="bg-a-surface px-4 py-3.5">
          <dt className="font-mono text-[10.5px] tracking-[0.08em] text-a-muted uppercase">
            {item.k}
          </dt>
          <dd className="mt-1 text-sm font-medium text-a-text">{item.v}</dd>
        </div>
      ))}
    </dl>
  );
}

function SharedInboxVisual() {
  return (
    <div className="flex flex-col gap-4">
      <AppWindow url="app.answel.com/inbox">
        <Shot
          name="inbox"
          sizes="(max-width: 1024px) 100vw, 1136px"
          priority
          alt="answel shared inbox showing open chat and email conversations, filters, thread messages and reply composer in dark mode"
        />
      </AppWindow>
      <StatStrip
        items={[
          { k: "Channels", v: "Live widget chat + support email in one thread" },
          { k: "Collaboration", v: "Dashed internal notes, @mentions, / snippets & snooze" },
          { k: "Translation", v: "Automatic two-way AI translation outside AI quota" },
        ]}
      />
    </div>
  );
}

function ChatWidgetVisual() {
  return (
    <div className="grid items-stretch gap-5 lg:grid-cols-[1.05fr_0.95fr]">
      {/* Left: client-branded widget mock (.hw uses client blue #2563eb, never answel cyan) */}
      <div className="home-terminal flex flex-col justify-between p-5 sm:p-7">
        <div className="flex items-center justify-between gap-2 pb-4 font-mono text-[11px] text-white/50">
          <span>https://app.acme.dev/billing</span>
          <span className="rounded-full border border-white/12 px-2.5 py-0.5 text-[10px] text-white/70">
            CLIENT THEME · #2563EB
          </span>
        </div>

        <div className="hw mx-auto w-full max-w-[360px] overflow-hidden rounded-2xl">
          <div className="hw-hd">
            <span className="hw-logo" aria-hidden="true">
              A
            </span>
            <div className="min-w-0 flex-1">
              <p className="hw-title">Acme Support</p>
              <p className="hw-sub">
                <i className="size-1.5 rounded-full bg-[#4ade80]" aria-hidden="true" />
                <span>Usually replies in a few minutes</span>
              </p>
            </div>
            <span className="hw-lbl pr-2">FR</span>
          </div>

          <div className="flex flex-col gap-3 p-4 text-[12.5px]">
            <div className="ml-auto max-w-[82%] rounded-2xl rounded-br-sm bg-[#2563eb] px-3.5 py-2 text-white">
              Bonjour, puis-je télécharger notre facture avec numéro de TVA ?
            </div>
            <div className="max-w-[88%] rounded-2xl rounded-bl-sm border border-[#262626] bg-[#171717] px-3.5 py-2.5 text-[#ededed]">
              <p>
                Oui — vos factures PDF avec TVA sont disponibles dans{" "}
                <strong className="font-medium text-white">Settings &gt; Billing</strong>.
              </p>
              <p className="mt-2 font-mono text-[10px] text-[#608ef0]">
                TRANSLATED FROM EN · VERIFIED USER
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-[#262626] bg-[#111111] px-3.5 py-2.5 text-[12px] text-[#a1a1a1]">
            <span>Écrire un message…</span>
            <span className="rounded-full bg-[#2563eb] px-3 py-1 text-[11px] font-medium text-white">
              Send
            </span>
          </div>
        </div>
      </div>

      {/* Right: technical guarantees */}
      <div className="home-card flex flex-col justify-between gap-5 p-6">
        <div>
          <p className="font-mono text-[11px] tracking-[0.08em] text-a-accent uppercase">
            WIDGET RUNTIME SPEC
          </p>
          <h3 className="mt-2 text-xl font-medium tracking-[-0.02em] text-a-text">
            Isolated, fast and locked to your origins.
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-a-muted">
            Rendered inside a shadow DOM so your stylesheets never clash. Loads from Cloudflare R2
            and opens a realtime socket only when a visitor starts or opens a conversation.
          </p>
        </div>

        <dl className="divide-y divide-a-line border-t border-a-line text-sm">
          {[
            { k: "Isolation", v: "Shadow DOM (zero CSS leaks)" },
            { k: "CDN Loader", v: "https://cdn.answel.com/widget.js" },
            { k: "Identity check", v: "HMAC-SHA256 userHash verified server-side" },
            { k: "UI languages", v: "Auto EN, FR, ES, DE + two-way AI translation" },
            { k: "Origin guard", v: "Exact HTTPS allowlist in Settings > Allowed Origins" },
          ].map((row) => (
            <div key={row.k} className="flex items-baseline justify-between gap-4 py-3">
              <dt className="font-mono text-[11px] tracking-[0.04em] text-a-muted uppercase">
                {row.k}
              </dt>
              <dd className="text-right text-[13.5px] text-a-text">{row.v}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

function AiAgentVisual() {
  return (
    <div className="grid items-stretch gap-5 lg:grid-cols-[1.05fr_0.95fr]">
      <AppWindow url="app.answel.com/settings/ai">
        <Shot
          name="settingsAi"
          sizes="(max-width: 1024px) 100vw, 600px"
          priority
          alt="answel AI agent configuration panel showing knowledge sources, confidence threshold, personality instructions and included monthly reply count"
        />
      </AppWindow>

      <div className="home-terminal flex flex-col justify-between gap-4 p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] pb-3">
          <span className="font-mono text-[11px] tracking-[0.06em] text-white/60 uppercase">
            TWO AGENTS · ONE {formatCount(pricing.includedAiReplies)}-REPLY QUOTA
          </span>
          <span className="rounded-full border border-[#5ce1e6]/30 bg-[#5ce1e6]/10 px-2.5 py-0.5 font-mono text-[10px] text-[#5ce1e6]">
            KEY PROVIDED
          </span>
        </div>

        <div className="flex flex-col gap-3">
          <div className="rounded-xl border border-[#5ce1e6]/25 bg-[#5ce1e6]/[0.04] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10.5px] tracking-[0.06em] text-[#5ce1e6] uppercase">
                01 · SUPPORT AGENT (SIGNED-IN USERS)
              </span>
              <span className="font-mono text-[10px] text-white/50">CONFIDENCE 0.88</span>
            </div>
            <p className="mt-2 text-[13.5px] leading-relaxed text-white/85">
              Answers strictly from your Help Center, internal articles and snippets—showing
              clickable sources. Escalates immediately on refunds, billing, legal topics or human
              requests.
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5 font-mono text-[10px]">
              <span className="rounded-md border border-white/12 px-2 py-0.5 text-white/75">
                Source: Verify webhooks
              </span>
              <span className="rounded-md border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-amber-200">
                Handoff: 0 replies billed
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10.5px] tracking-[0.06em] text-white/80 uppercase">
                02 · VISITOR AGENT (PRE-SALES)
              </span>
              <span className="font-mono text-[10px] text-emerald-300">● LEAD.CAPTURED</span>
            </div>
            <p className="mt-2 text-[13.5px] leading-relaxed text-white/70">
              Crawls up to 5 public URLs (500 pages, weekly) plus your public Help Center. Offers
              quick actions, captures email + need, prefills Calendly/Cal.com links and posts to
              your CRM by webhook.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function HelpCenterVisual() {
  return (
    <div className="flex flex-col gap-4">
      <AppWindow url="help.lumen.dev">
        <Shot
          name="helpCenter"
          sizes="(max-width: 1024px) 100vw, 1136px"
          priority
          alt="Public answel Help Center hosted on a custom domain showing search input and organized collections"
        />
      </AppWindow>
      <StatStrip
        items={[
          { k: "Custom domain", v: "help.yourdomain.com with automatic TLS & SEO" },
          { k: "Languages", v: "Multilingual translations per article & collection" },
          { k: "Visibility", v: "Public, signed-in only, or internal team-only docs" },
        ]}
      />
    </div>
  );
}

function TicketsVisual() {
  return (
    <div className="flex flex-col gap-4">
      <AppWindow url="app.answel.com/tickets">
        <Shot
          name="tickets"
          sizes="(max-width: 1024px) 100vw, 1136px"
          priority
          alt="answel ticket tracker showing ticket titles, priorities, assignees and status columns"
        />
      </AppWindow>
      <StatStrip
        items={[
          { k: "Intake", v: "Custom ticket forms in the web widget & mobile SDKs" },
          { k: "Workflow", v: "Kanban board & list views with priority and status filters" },
          { k: "Automation", v: "REST /v1/tickets, 4 ticket webhooks & 7 MCP tools" },
        ]}
      />
    </div>
  );
}

function ProductToursVisual() {
  return (
    <div className="home-terminal overflow-hidden">
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] px-4">
        <span className="font-mono text-[11.5px] text-white/55">
          app.acme.dev/settings/api · Visual CSS picker
        </span>
        <span className="rounded-full border border-[#5ce1e6]/30 bg-[#5ce1e6]/10 px-2.5 py-0.5 font-mono text-[10px] text-[#5ce1e6]">
          SELECTOR QUALITY: HIGH · [data-tour=&quot;create-key&quot;]
        </span>
      </div>

      <div className="grid gap-6 p-6 lg:grid-cols-[1.15fr_0.85fr] lg:p-8">
        {/* Simulated app area with highlighted target element and step pointer card */}
        <div className="relative rounded-xl border border-white/[0.08] bg-[#0b0b0d] p-5">
          <div className="flex items-center justify-between gap-4 border-b border-white/[0.07] pb-4">
            <div>
              <p className="text-sm font-medium text-white">API Keys</p>
              <p className="text-xs text-white/45">Workspace-scoped keys for REST and MCP</p>
            </div>
            <span className="rounded-full border border-[#5ce1e6] bg-white px-3.5 py-1.5 text-xs font-medium text-[#0a0a0a] shadow-[0_0_0_4px_rgb(92_225_230/0.2)]">
              + Create API key
            </span>
          </div>

          {/* Floating Pointer step card */}
          <div className="mt-5 ml-auto max-w-[330px] rounded-xl border border-[#5ce1e6]/40 bg-[#121316] p-4 shadow-[0_24px_48px_-16px_rgb(0_0_0/0.85)]">
            <div className="flex items-center justify-between font-mono text-[10px] text-[#5ce1e6]">
              <span>STEP 2 OF 3 · POINTER</span>
              <span className="text-white/45">ADVANCE ON CLICK</span>
            </div>
            <p className="mt-2 text-sm font-medium text-white">Generate a scoped API key</p>
            <p className="mt-1 text-xs leading-relaxed text-white/65">
              Start with read-only access for monitoring scripts, or read_write for MCP agents.
            </p>
            <div className="mt-3.5 flex items-center justify-between border-t border-white/[0.07] pt-3 text-xs">
              <span className="text-white/45">Remind me later</span>
              <span className="rounded-full bg-[#5ce1e6] px-3 py-1 font-medium text-[#0a0a0a]">
                Next step →
              </span>
            </div>
          </div>
        </div>

        {/* Tooltip & targeting metadata */}
        <div className="flex flex-col justify-between gap-4">
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
            <p className="font-mono text-[10.5px] tracking-[0.08em] text-[#5ce1e6] uppercase">
              CONTEXTUAL TOOLTIP
            </p>
            <p className="mt-1.5 text-sm font-medium text-white">Pin hints without a full tour</p>
            <p className="mt-1 text-xs leading-relaxed text-white/60">
              Attach short explanations directly to any CSS selector—shown on hover, on click or
              when the element scrolls into view.
            </p>
          </div>
          <dl className="divide-y divide-white/[0.07] rounded-xl border border-white/[0.08] bg-white/[0.02] px-4 text-xs">
            {[
              { k: "Step types", v: "Pointer, centered Post, Video" },
              { k: "URL matching", v: "Exact path or wildcard (/projects/*)" },
              { k: "Audience rules", v: "User properties, custom attributes, event counts" },
              { k: "JS control", v: "AnswelWidget.startTour(id)" },
            ].map((row) => (
              <div key={row.k} className="flex items-center justify-between gap-4 py-2.5">
                <dt className="font-mono text-[10.5px] text-white/45 uppercase">{row.k}</dt>
                <dd className="text-right text-white/85">{row.v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </div>
  );
}

function ChecklistsVisual() {
  const tasks = [
    {
      title: "Create your workspace",
      meta: "Auto · workspace_created",
      done: true,
    },
    {
      title: "Install the widget on your site",
      meta: "Auto · widget_installed",
      done: true,
    },
    {
      title: "Publish your first Help Center article",
      meta: "Auto · article_published",
      done: true,
    },
    {
      title: "Invite a teammate to the inbox",
      meta: "Action · Launch product tour",
      done: false,
    },
  ];

  return (
    <div className="grid items-stretch gap-5 lg:grid-cols-[0.95fr_1.05fr]">
      {/* Client-colored widget Tasks panel (.hw, blue #2563eb, never answel cyan) */}
      <div className="home-terminal flex items-center justify-center p-5 sm:p-7">
        <div className="hw w-full max-w-[360px] overflow-hidden rounded-2xl">
          <div className="border-b border-[#262626] px-4 py-3.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[13.5px] font-semibold text-[#ededed]">Getting started</p>
              <span className="font-mono text-[11px] text-[#608ef0] tabular-nums">3 / 4 DONE</span>
            </div>
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#262626]">
              <div className="h-full w-3/4 rounded-full bg-[#2563eb]" />
            </div>
          </div>

          <ul className="divide-y divide-[#262626]">
            {tasks.map((task) => (
              <li key={task.title} className="flex items-start gap-3 px-4 py-3">
                <span
                  aria-hidden="true"
                  className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border text-[10px] ${
                    task.done
                      ? "border-[#2563eb] bg-[#2563eb] text-white"
                      : "border-[#3d3d3d] text-transparent"
                  }`}
                >
                  ✓
                </span>
                <div className="min-w-0 flex-1">
                  <p
                    className={`text-[12.5px] font-medium ${
                      task.done ? "text-[#a1a1a1] line-through" : "text-[#ededed]"
                    }`}
                  >
                    {task.title}
                  </p>
                  <p className="mt-0.5 font-mono text-[10px] text-[#a1a1a1]">{task.meta}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Event-driven completion trace */}
      <div className="home-card flex flex-col justify-between gap-5 p-6">
        <div>
          <p className="font-mono text-[11px] tracking-[0.08em] text-a-accent uppercase">
            AUTOMATIC COMPLETION
          </p>
          <h3 className="mt-2 text-xl font-medium tracking-[-0.02em] text-a-text">
            Checked off when users finish real milestones.
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-a-muted">
            Combine manual checkboxes with event-driven and attribute-driven completion rules.
            Every task can open a setup URL or launch an interactive product tour on click.
          </p>
        </div>

        <ol className="flex flex-col gap-2.5 font-mono text-xs">
          {[
            { source: "BROWSER", event: 'AnswelWidget.trackEvent("widget_installed")', status: "COMPLETE" },
            { source: "SERVER API", event: 'POST /v1/contacts/{id}/events {"name":"domain_verified"}', status: "COMPLETE" },
            { source: "ATTRIBUTE", event: 'customAttributes.billingActive (is set)', status: "WATCHING" },
          ].map((row) => (
            <li
              key={row.source}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-a-line bg-a-surface px-3.5 py-2.5"
            >
              <span className="text-[10px] tracking-[0.06em] text-a-accent">{row.source}</span>
              <code className="min-w-0 flex-1 truncate text-[11.5px] text-a-text">{row.event}</code>
              <span className="text-[10px] text-a-muted">{row.status}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function SurveysVisual() {
  const scores = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  return (
    <div className="grid items-stretch gap-5 lg:grid-cols-2">
      {/* Left: client-branded Small-format floating NPS card (.hw, client blue) */}
      <div className="home-terminal flex items-center justify-center p-5 sm:p-7">
        <div className="hw w-full max-w-[380px] rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <span className="hw-lbl">SMALL FORMAT · ON EVENT</span>
            <span className="font-mono text-[10px] text-[#a1a1a1]">1 / 2</span>
          </div>
          <p className="mt-3 text-[14px] font-medium text-[#ededed]">
            How likely are you to recommend Acme to a teammate or founder?
          </p>
          <div className="mt-4 grid grid-cols-11 gap-1" aria-hidden="true">
            {scores.map((n) => (
              <span
                key={n}
                className={`flex h-8 items-center justify-center rounded-md border font-mono text-[11px] tabular-nums ${
                  n === 9
                    ? "border-[#2563eb] bg-[#2563eb] font-medium text-white"
                    : "border-[#262626] bg-[#171717] text-[#a1a1a1]"
                }`}
              >
                {n}
              </span>
            ))}
          </div>
          <div className="mt-2 flex justify-between font-mono text-[10px] text-[#a1a1a1]">
            <span>Not likely</span>
            <span>Very likely</span>
          </div>
          <p className="mt-4 border-t border-[#262626] pt-3 font-mono text-[10px] text-[#608ef0]">
            STORED AS CONTACT ATTRIBUTE: nps_score
          </p>
        </div>
      </div>

      {/* Right: Terminal analytics readout */}
      <div className="home-card flex flex-col justify-between gap-5 p-6">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="font-mono text-[11px] tracking-[0.08em] text-a-accent uppercase">
              SURVEY ANALYTICS · EXAMPLE
            </p>
            <h3 className="mt-1 text-xl font-medium tracking-[-0.02em] text-a-text">
              NPS, response rates &amp; CSV export.
            </h3>
          </div>
          <span className="rounded-xl border border-a-line bg-a-surface px-3 py-1.5 font-mono text-lg font-medium text-a-accent tabular-nums">
            +54
          </span>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-a-surface-2">
            <span className="w-[64%] bg-a-open" />
            <span className="w-[26%] bg-a-snoozed" />
            <span className="w-[10%] bg-rose-400" />
          </div>
          <div className="flex flex-wrap justify-between gap-2 font-mono text-[11px] text-a-muted tabular-nums">
            <span>Promoters 64%</span>
            <span>Passives 26%</span>
            <span>Detractors 10%</span>
          </div>
        </div>

        <dl className="grid grid-cols-3 gap-3 border-t border-a-line pt-4">
          {[
            { k: "Question types", v: "8 types" },
            { k: "Max questions", v: "12 / survey" },
            { k: "Export & sync", v: "CSV + Webhook" },
          ].map((item) => (
            <div key={item.k}>
              <dt className="font-mono text-[10px] text-a-muted uppercase">{item.k}</dt>
              <dd className="mt-1 text-sm font-medium text-a-text">{item.v}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

function OutboundVisual() {
  return (
    <div className="flex flex-col gap-4">
      <div className="home-terminal overflow-hidden">
        <div className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] px-4">
          <span className="font-mono text-[11.5px] text-white/60">
            app.answel.com/campaigns/series · Onboarding activation flow
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] text-emerald-300">
            <i className="size-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
            hello@mail.acme.dev · DKIM &amp; DMARC VERIFIED
          </span>
        </div>

        <div className="px-6 py-9 sm:px-10 sm:py-12">
          <SeriesDiagram />
          <p className="mt-8 text-center font-mono text-[11px] text-white/50">
            Blocks: email · push · chat · post · carousel · wait (duration / date / event) · rule
            (yes / no) · tag
          </p>
        </div>
      </div>

      <StatStrip
        items={[
          { k: "Email campaigns", v: `${formatCount(pricing.includedCampaignEmails)} emails/mo included on base plan` },
          { k: "Deliverability", v: "Custom verified domain + List-Unsubscribe-Post headers" },
          { k: "In-app & mobile", v: "Banners, posts, push campaigns & native carousels" },
        ]}
      />
    </div>
  );
}

function MobileSdksVisual() {
  const sdks = [
    {
      name: "iOS SDK",
      lang: "Swift · SPM",
      icon: <SwiftIcon className="size-4" />,
      pkg: "github.com/kirako-ai/answel-ios",
      req: "iOS 15+ · Xcode 15 · Zero 3rd-party deps",
      features: "SwiftUI & UIKit messenger, Help Center, tickets, carousels, APNs push, HMAC",
    },
    {
      name: "Android SDK",
      lang: "Kotlin · Maven Central",
      icon: <KotlinIcon className="size-4" />,
      pkg: "com.answel:answel-android",
      req: "Android 7.0+ (API 24) · Coroutines",
      features: "Jetpack Compose & Views, Help Center, tickets, carousels, FCM push, HMAC",
    },
    {
      name: "React Native & Expo",
      lang: "TypeScript · npm",
      icon: <ReactIcon className="size-4" />,
      pkg: "@answel/react-native-sdk",
      req: "Expo & bare RN with Expo modules",
      features: "Messages, Help Center, tickets, tours, checklists, surveys, in-app & push",
    },
  ];

  return (
    <div className="grid gap-4 md:grid-cols-3">
      {sdks.map((sdk) => (
        <div key={sdk.name} className="home-card flex flex-col justify-between gap-4 p-6">
          <div className="flex items-center justify-between gap-2">
            <span className="flex size-9 items-center justify-center rounded-xl border border-a-line bg-a-surface text-a-text">
              {sdk.icon}
            </span>
            <span className="font-mono text-[10.5px] tracking-[0.06em] text-a-accent uppercase">
              {sdk.lang}
            </span>
          </div>
          <div>
            <h3 className="text-lg font-medium tracking-[-0.02em] text-a-text">{sdk.name}</h3>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-a-muted">{sdk.features}</p>
          </div>
          <div className="border-t border-a-line pt-3">
            <code className="block truncate font-mono text-[11.5px] text-a-text">{sdk.pkg}</code>
            <p className="mt-1 font-mono text-[10.5px] text-a-muted">{sdk.req}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

function MobileAppVisual() {
  return (
    <div className="grid items-center gap-8 lg:grid-cols-[0.85fr_1.15fr]">
      <div className="relative mx-auto w-full max-w-[280px]">
        <div className="mb-3 rounded-xl border border-white/12 bg-[#141518] px-3.5 py-2.5 shadow-lg">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] tracking-[0.06em] text-[#5ce1e6] uppercase">
              PUSH · APNS / FCM
            </span>
            <span className="font-mono text-[10px] text-white/45">now</span>
          </div>
          <p className="mt-1 text-xs font-medium text-white">answel · New AI handoff</p>
          <p className="truncate text-[11.5px] text-white/65">
            Lucas Martin asked for a custom VAT invoice
          </p>
        </div>

        <figure className="overflow-hidden rounded-[32px] border border-white/15 bg-[#0a0a0a] p-2 shadow-[0_32px_72px_-24px_rgb(0_0_0/0.9)]">
          <div className="overflow-hidden rounded-[24px]">
            <Shot
              name="mobile"
              sizes="(max-width: 768px) 260px, 280px"
              priority
              alt="Native answel iOS admin app displaying a dark-theme customer conversation thread"
            />
          </div>
        </figure>
      </div>

      <div className="home-card flex flex-col gap-5 p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="rounded-md border border-a-accent/35 bg-a-accent/10 px-2.5 py-1 font-mono text-[11px] tracking-[0.08em] text-a-accent uppercase">
            Coming soon
          </span>
          <span className="font-mono text-xs text-a-muted">App Store &amp; Google Play reviews</span>
        </div>

        <div>
          <h3 className="text-2xl font-medium tracking-[-0.03em] text-a-text">
            Built with Expo &amp; native push, awaiting store approval.
          </h3>
          <p className="mt-2.5 text-[15px] leading-relaxed text-a-muted">
            The native iOS and Android admin apps are built in the same Terminal theme as the web
            app (dark by default, light on demand, Geist typography, direct APNs and FCM push). We
            launched answel without waiting on store review queues; store links will appear here as
            each platform approves.
          </p>
        </div>

        <dl className="grid gap-3 border-t border-a-line pt-4 sm:grid-cols-2">
          <div>
            <dt className="font-mono text-[10.5px] text-a-muted uppercase">Available today</dt>
            <dd className="mt-1 text-sm text-a-text">
              Responsive web inbox at app.answel.com + instant webhook alerts
            </dd>
          </div>
          <div>
            <dt className="font-mono text-[10.5px] text-a-muted uppercase">Published today</dt>
            <dd className="mt-1 text-sm text-a-text">
              iOS, Android &amp; React Native customer SDKs
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}

function ApiMcpVisual() {
  const calls = [
    {
      tool: "list_conversations",
      args: '{ status: "open", query: "webhook" }',
      ms: "138ms",
      result: "3 open",
    },
    {
      tool: "reply_to_conversation",
      args: '{ id: "cnv_8f2a", body: "Verify against the raw body..." }',
      ms: "164ms",
      result: "sent",
    },
    {
      tool: "publish_article",
      args: '{ id: "art_9c41" }',
      ms: "121ms",
      result: "published",
    },
  ];

  return (
    <div className="grid items-stretch gap-5 lg:grid-cols-[1.1fr_0.9fr]">
      <div className="home-terminal flex flex-col justify-between">
        <div className="flex min-h-11 items-center justify-between gap-2 border-b border-white/[0.07] px-4">
          <span className="font-mono text-[11.5px] text-white/60">
            POST https://mcp.answel.com/mcp
          </span>
          <span className="font-mono text-[10.5px] text-[#5ce1e6]">STREAMABLE HTTP · 35 TOOLS</span>
        </div>

        <div className="flex flex-col gap-3 p-5">
          <p className="rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 font-mono text-xs text-white/90">
            <span className="text-[#5ce1e6]">&gt; </span>
            Triage open webhook threads and publish our signature guide
          </p>

          <ol className="flex flex-col gap-2.5">
            {calls.map((c) => (
              <li
                key={c.tool}
                className="rounded-xl border border-white/[0.08] bg-black/35 px-3.5 py-3 font-mono text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 font-medium text-white">
                    <i className="size-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                    {c.tool}
                  </span>
                  <span className="text-[10.5px] text-white/45 tabular-nums">
                    {c.ms} · <span className="text-[#5ce1e6]">{c.result}</span>
                  </span>
                </div>
                <p className="mt-1 truncate text-[11px] text-white/55">{c.args}</p>
              </li>
            ))}
          </ol>
        </div>
      </div>

      <div className="home-card flex flex-col justify-between gap-5 p-6">
        <div>
          <p className="font-mono text-[11px] tracking-[0.08em] text-a-accent uppercase">
            DEVELOPER CONTRACT
          </p>
          <h3 className="mt-2 text-xl font-medium tracking-[-0.02em] text-a-text">
            REST API, Webhooks &amp; MCP share one permission model.
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-a-muted">
            Every MCP tool calls the same workspace-scoped operations as the REST API—with read or
            read_write scopes, idempotency keys and audit logging.
          </p>
        </div>

        <dl className="divide-y divide-a-line border-t border-a-line text-sm">
          {[
            { k: "REST Base URL", v: "https://api.answel.com/v1" },
            { k: "OpenAPI 3.1", v: "GET /v1/openapi.json (public)" },
            { k: "Rate limit", v: "600 req/min · 60 searches/min" },
            { k: "Webhooks", v: "Standard Webhooks · 20 event types" },
            { k: "MCP Auth", v: "OAuth (claude.ai, ChatGPT) or Bearer key" },
          ].map((row) => (
            <div key={row.k} className="flex items-baseline justify-between gap-4 py-2.5">
              <dt className="font-mono text-[11px] text-a-muted uppercase">{row.k}</dt>
              <dd className="text-right font-mono text-[12px] text-a-text">{row.v}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

function OpenSourceVisual() {
  return (
    <div className="flex flex-col gap-4">
      <div className="home-terminal overflow-x-auto p-6 sm:p-8">
        <ArchitectureDiagram />
      </div>
      <StatStrip
        items={[
          { k: "Public Mirror", v: links.github.replace("https://", "") },
          { k: "License", v: "GNU AGPL-3.0 · zero proprietary modules" },
          { k: "Data Rights", v: "Self-service GDPR JSON export & deletion + DPA" },
        ]}
      />
    </div>
  );
}

export function FeatureVisual({ slug }: { slug: FeatureSlug }) {
  switch (slug) {
    case "shared-inbox":
      return <SharedInboxVisual />;
    case "chat-widget":
      return <ChatWidgetVisual />;
    case "ai-agent":
      return <AiAgentVisual />;
    case "help-center":
      return <HelpCenterVisual />;
    case "tickets":
      return <TicketsVisual />;
    case "product-tours":
      return <ProductToursVisual />;
    case "checklists":
      return <ChecklistsVisual />;
    case "surveys":
      return <SurveysVisual />;
    case "outbound":
      return <OutboundVisual />;
    case "mobile-sdks":
      return <MobileSdksVisual />;
    case "mobile-app":
      return <MobileAppVisual />;
    case "api-mcp":
      return <ApiMcpVisual />;
    case "open-source":
      return <OpenSourceVisual />;
  }
}
