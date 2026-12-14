"use client";

import { useState, type ReactNode } from "react";

/*
 * Three interactive product showcases for /features. They are illustrations: the data is made up,
 * the screens follow the real app. Windows stay dark in both themes, like the code frames of the
 * home page.
 */

const ACCENT = "#5ce1e6";

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { id: T; label: string }[];
  onChange: (id: T) => void;
}) {
  return (
    <div role="tablist" aria-label={label} className="inline-flex rounded-full border border-a-line p-1">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="tab"
          aria-selected={value === o.id}
          onClick={() => onChange(o.id)}
          className={`min-h-9 rounded-full px-4 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent ${
            value === o.id ? "bg-a-text text-a-bg" : "text-a-muted hover:text-a-text"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function WindowBar({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 border-b border-white/[0.07] px-4">
      <span className="flex items-center gap-2 font-mono text-[11.5px] text-white/55">
        <span aria-hidden="true" className="flex gap-1.5">
          <i className="h-2 w-2 rounded-full bg-white/15" />
          <i className="h-2 w-2 rounded-full bg-white/15" />
          <i className="h-2 w-2 rounded-full bg-white/15" />
        </span>
        {title}
      </span>
      {right}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 1. Inbox and tickets                                               */
/* ------------------------------------------------------------------ */

const snippets = [
  { cmd: "/invite", text: "You can invite up to 3 teammates for free from Settings > Team. Extra seats are $9/month each." },
  { cmd: "/invoice", text: "All your PDF invoices (with VAT number) are available anytime under Settings > Billing." },
  { cmd: "/refund", text: "Of course. I have started the refund, you will see it on your statement within 5 to 10 days." },
];

const claudeDraft =
  "Hi Maya! Yes — 3 seats are already included in your plan, so inviting your co-founder is free. You can also download your Q4 VAT invoice directly from Settings > Billing.";

const conversations = [
  { name: "Maya Chen", preview: "Can I invite my co-founder & get a VAT invoice?", time: "2m", active: true },
  { name: "Dev Patel", preview: "Can I export my contacts as CSV?", time: "1h", snoozed: true },
  { name: "Lena Fischer", preview: "Connect help.northwind.app domain", time: "3h" },
  { name: "Tom Alvarez", preview: "How do I switch to yearly billing?", time: "1d" },
];

function InboxView() {
  const [draft, setDraft] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="grid h-[410px] overflow-hidden md:grid-cols-[210px_minmax(0,1fr)]">
      <ul className="hidden border-r border-white/[0.07] md:block" aria-label="Conversations">
        {conversations.map((c) => (
          <li
            key={c.name}
            className={`border-b border-white/[0.05] px-4 py-3 ${c.active ? "bg-white/[0.05]" : ""}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-[13px] font-medium text-white/90">{c.name}</span>
              <span className="font-mono text-[10.5px] text-white/40">{c.time}</span>
            </div>
            <p className="truncate text-xs text-white/50">{c.preview}</p>
            {c.snoozed && (
              <span className="mt-1.5 inline-flex rounded-full bg-amber-300/10 px-2 py-0.5 font-mono text-[10px] text-amber-200">
                Reopens tomorrow 09:00
              </span>
            )}
          </li>
        ))}
      </ul>

      <div className="flex min-w-0 flex-col">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] px-4 py-3">
          <div className="min-w-0">
            <p className="truncate text-[13px] font-medium text-white/90">Maya Chen · Northwind</p>
            <p className="truncate font-mono text-[10.5px] text-white/45">Pro plan · Lisbon · on /billing</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/10 px-2.5 py-1 font-mono text-[10px] text-emerald-300">
              <i className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> OPEN
            </span>
            <span className="rounded-full border border-white/12 px-2.5 py-1 font-mono text-[10px] text-white/60">
              SNOOZE
            </span>
          </div>
        </div>

        <div className="flex-1 space-y-2.5 overflow-y-auto px-4 py-3 text-[12.5px]">
          <div className="max-w-[85%] rounded-2xl rounded-bl-md bg-white/[0.07] px-3.5 py-2 text-white/85">
            Hi! Can I invite my co-founder for free and download our Q4 VAT invoice?
          </div>
          <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-md px-3.5 py-2 text-[#06181a]" style={{ background: ACCENT }}>
            Hi Maya! Checking your billing details right now.
          </div>
          <div className="rounded-xl border border-dashed border-amber-200/25 bg-amber-200/[0.05] px-3 py-2 text-[12px] text-white/75">
            <span className="font-mono text-[10px] text-amber-200">INTERNAL NOTE · @SAM</span> — VAT
            number is already saved on her workspace.
          </div>
        </div>

        <div className="relative border-t border-white/[0.07] p-3">
          {menuOpen && (
            <ul
              className="absolute right-3 bottom-[calc(100%-8px)] left-3 z-10 overflow-hidden rounded-xl border border-white/12 bg-[#111214] shadow-[0_18px_40px_-12px_rgb(0_0_0/0.8)] sm:right-auto sm:w-[360px]"
              aria-label="Saved replies"
            >
              {snippets.map((s) => (
                <li key={s.cmd}>
                  <button
                    type="button"
                    onClick={() => {
                      setDraft(s.text);
                      setMenuOpen(false);
                    }}
                    className="flex w-full min-h-11 flex-col items-start px-3 py-2 text-left hover:bg-white/[0.06] focus-visible:bg-white/[0.06] focus-visible:outline-none"
                  >
                    <span className="font-mono text-[11.5px]" style={{ color: ACCENT }}>
                      {s.cmd}
                    </span>
                    <span className="line-clamp-1 text-xs text-white/55">{s.text}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="rounded-xl border border-white/12 bg-black/30">
            <textarea
              value={draft}
              placeholder="Write a reply, type / for saved replies, or click Draft with Claude…"
              onChange={(e) => {
                setDraft(e.target.value);
                setMenuOpen(e.target.value.trim() === "/");
              }}
              aria-label="Reply"
              rows={2}
              className="block w-full resize-none bg-transparent px-3 py-2 text-[12.5px] text-white/90 placeholder:text-white/40 outline-none"
            />
            <div className="flex items-center justify-between gap-2 border-t border-white/[0.07] px-2 py-1.5">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setMenuOpen((o) => !o)}
                  className="min-h-8 cursor-pointer rounded-full border border-white/15 px-3 font-mono text-[11px] text-white/75 transition-colors hover:border-white/35 hover:text-white"
                >
                  / Snippets
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDraft(claudeDraft);
                    setMenuOpen(false);
                  }}
                  className="min-h-8 cursor-pointer rounded-full border border-white/15 px-3 text-xs text-white/85 transition-colors hover:border-white/35 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5ce1e6]"
                >
                  <span style={{ color: ACCENT }}>✦</span> Draft with Claude
                </button>
              </div>
              <span className="rounded-full px-3.5 py-1.5 font-mono text-[11px] font-medium text-[#06181a]" style={{ background: ACCENT }}>
                SEND
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

type Priority = "Urgent" | "High" | "Normal" | "Low";
const priorityStyle: Record<Priority, string> = {
  Urgent: "bg-rose-400/15 text-rose-300",
  High: "bg-amber-300/15 text-amber-200",
  Normal: "bg-white/10 text-white/65",
  Low: "bg-sky-300/10 text-sky-200",
};

const columns: { name: string; tickets: { id: string; title: string; who: string; priority: Priority }[] }[] = [
  {
    name: "Open",
    tickets: [
      { id: "T-1042", title: "Webhook 401 after secret rotation", who: "Maya C.", priority: "Urgent" },
      { id: "T-1041", title: "CSV export of contacts", who: "Dev P.", priority: "Normal" },
      { id: "T-1039", title: "Widget hides on Safari 17", who: "Noa R.", priority: "High" },
    ],
  },
  {
    name: "In Progress",
    tickets: [
      { id: "T-1036", title: "Custom domain SSL pending", who: "Lena F.", priority: "High" },
      { id: "T-1033", title: "Add German to the help center", who: "Tom A.", priority: "Low" },
    ],
  },
  {
    name: "Waiting",
    tickets: [
      { id: "T-1030", title: "Need logs from your server", who: "Ines B.", priority: "Normal" },
      { id: "T-1028", title: "Invoice address change", who: "Paul D.", priority: "Low" },
    ],
  },
  {
    name: "Resolved",
    tickets: [
      { id: "T-1024", title: "Push notifications on Android", who: "Ava K.", priority: "High" },
      { id: "T-1021", title: "Invite a fourth teammate", who: "Leo M.", priority: "Normal" },
    ],
  },
];

function KanbanView() {
  return (
    <div className="grid h-[410px] grid-cols-2 gap-3 overflow-y-auto p-3 lg:grid-cols-4">
      {columns.map((col) => (
        <section key={col.name} aria-label={col.name} className="flex min-w-0 flex-col gap-2 rounded-xl bg-white/[0.03] p-2">
          <header className="flex items-center justify-between px-1.5 py-1">
            <h4 className="font-mono text-[11px] tracking-[0.05em] text-white/60">{col.name.toUpperCase()}</h4>
            <span className="font-mono text-[11px] text-white/35">{col.tickets.length}</span>
          </header>
          {col.tickets.map((t) => (
            <article key={t.id} className="rounded-lg border border-white/[0.08] bg-[#101113] p-2.5">
              <p className="text-[12.5px] leading-snug text-white/85">{t.title}</p>
              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] text-white/40">
                  {t.id} · {t.who}
                </span>
                <span className={`rounded-full px-2 py-0.5 font-mono text-[9.5px] ${priorityStyle[t.priority]}`}>
                  {t.priority.toUpperCase()}
                </span>
              </div>
            </article>
          ))}
        </section>
      ))}
    </div>
  );
}

export function InboxShowcaseDemo() {
  const [view, setView] = useState<"inbox" | "tickets">("inbox");
  return (
    <div className="flex flex-col gap-4">
      <Segmented
        label="Inbox or tickets"
        value={view}
        onChange={setView}
        options={[
          { id: "inbox", label: "Unified Inbox" },
          { id: "tickets", label: "Kanban Tickets" },
        ]}
      />
      <div className="home-terminal">
        <WindowBar
          title={view === "inbox" ? "answel · Inbox" : "answel · Tickets"}
          right={<span className="font-mono text-[10.5px] text-white/40">{view === "inbox" ? "type / for saved replies" : "Open, In Progress, Waiting, Resolved"}</span>}
        />
        {view === "inbox" ? <InboxView /> : <KanbanView />}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 2. AI agent playground                                             */
/* ------------------------------------------------------------------ */

interface AiCase {
  question: string;
  answer: string;
  sources: { title: string; match: number }[];
  confidence: number;
  ms: number;
  handoff: boolean;
}

const aiCases: AiCase[] = [
  {
    question: "How do I invite my co-founder or cancel anytime?",
    answer:
      "Up to 3 teammates are already included in your workspace plan. Open Settings → Team to send an invite by email. You can cancel in one click anytime from Settings → Billing and keep access through your billing period.",
    sources: [
      { title: "Team seats & roles", match: 97 },
      { title: "Billing & cancellation", match: 91 },
    ],
    confidence: 96,
    ms: 482,
    handoff: false,
  },
  {
    question: "Can I restrict our Help Center to logged-in users?",
    answer:
      "Yes. Open Knowledge → Site and switch the access policy to Restricted. Articles are then shown only to signed-in users identified from your app, and stay hidden from search engines.",
    sources: [
      { title: "Help center access", match: 94 },
      { title: "Identify your users", match: 86 },
    ],
    confidence: 92,
    ms: 540,
    handoff: false,
  },
  {
    question: "I need a custom Enterprise contract & DPA",
    answer:
      "That is best handled by a person, so I am handing this over to the team. Your message and account details are already attached — someone will reply right here and send a copy by email.",
    sources: [{ title: "Legal & DPA", match: 44 }],
    confidence: 34,
    ms: 390,
    handoff: true,
  },
];

export function AiPlaygroundDemo() {
  const [active, setActive] = useState(0);
  const current = aiCases[active];

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)]">
      <div className="flex flex-col gap-2" role="tablist" aria-label="Sample customer questions">
        <p className="font-mono text-[11px] tracking-[0.06em] text-a-muted">TRY A QUESTION</p>
        {aiCases.map((c, i) => (
          <button
            key={c.question}
            type="button"
            role="tab"
            aria-selected={i === active}
            onClick={() => setActive(i)}
            className={`min-h-[56px] cursor-pointer rounded-xl border px-4 py-3 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent ${
              i === active
                ? "border-a-accent bg-a-surface text-a-text"
                : "border-a-line text-a-muted hover:border-a-strong hover:text-a-text"
            }`}
          >
            &quot;{c.question}&quot;
          </button>
        ))}
        <p className="text-xs text-a-muted">Click any question to see how answel answers from your docs or hands off cleanly.</p>
      </div>

      <div className="home-terminal flex min-w-0 flex-col">
        <WindowBar
          title="Agent playground"
          right={
            <span
              className={`rounded-full px-2.5 py-1 font-mono text-[10px] whitespace-nowrap ${
                current.handoff ? "bg-amber-300/15 text-amber-200" : "bg-emerald-400/10 text-emerald-300"
              }`}
            >
              {current.handoff ? "AI HANDOFF" : "ANSWERED"}
            </span>
          }
        />
        <div className="flex h-[368px] flex-col justify-between gap-3 overflow-hidden p-4 text-[13px]" aria-live="polite">
          <div className="space-y-3">
            <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-white/[0.08] px-3.5 py-2 text-white/90">
              {current.question}
            </div>
            <div className="max-w-[94%] rounded-2xl rounded-bl-md border border-white/10 px-3.5 py-2.5 leading-relaxed text-white/85">
              <p className="mb-1 font-mono text-[10.5px]" style={{ color: ACCENT }}>
                Claude
              </p>
              {current.answer}
            </div>
            <ul className="flex flex-wrap gap-2" aria-label="Sources">
              {current.sources.map((s) => (
                <li
                  key={s.title}
                  className="inline-flex items-center gap-2 rounded-full border border-white/12 px-2.5 py-0.5 text-xs text-white/75"
                >
                  {s.title}
                  <span className="font-mono text-[10.5px]" style={{ color: s.match >= 70 ? ACCENT : "rgb(255 255 255 / 0.4)" }}>
                    {s.match}%
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-white/[0.07] pt-2.5 font-mono text-[11px] whitespace-nowrap text-white/50 tabular-nums">
            <span>
              confidence{" "}
              <b className={current.confidence >= 70 ? "text-emerald-300" : "text-amber-200"}>{current.confidence}%</b>
            </span>
            <span>latency {current.ms.toLocaleString("en-US")} ms</span>
            <span className={current.handoff ? "text-amber-300" : "text-emerald-400"}>
              {current.handoff ? "assigned to your team" : "resolved automatically"}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 3. Engage gallery                                                  */
/* ------------------------------------------------------------------ */

const line = "block h-1.5 rounded-full bg-white/20";
const btn = "block h-4 w-14 rounded-full";

function Thumb({ children }: { children: ReactNode }) {
  return (
    <div
      aria-hidden="true"
      className="relative flex h-[148px] items-center justify-center overflow-hidden rounded-xl bg-[#0a0b0d] p-4 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.07)]"
    >
      {children}
    </div>
  );
}

const engage: { name: string; note: string; thumb: ReactNode }[] = [
  {
    name: "In-app Message",
    note: "Announce a feature where users already are.",
    thumb: (
      <div className="w-40 space-y-2 rounded-xl border border-white/12 bg-[#131417] p-3 shadow-xl">
        <span className="block h-2 w-20 rounded-full bg-white/60" />
        <span className={`${line} w-full`} />
        <span className={`${line} w-3/4`} />
        <span className={btn} style={{ background: ACCENT }} />
      </div>
    ),
  },
  {
    name: "Email Campaign",
    note: "Send to a segment, with open and click stats.",
    thumb: (
      <div className="w-36 overflow-hidden rounded-lg border border-white/12 bg-[#131417]">
        <div className="flex items-center gap-1.5 border-b border-white/10 px-2 py-1.5">
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: ACCENT }} />
          <span className="h-1.5 w-16 rounded-full bg-white/30" />
        </div>
        <div className="space-y-1.5 p-2">
          <span className="block h-12 rounded bg-white/[0.07]" />
          <span className={`${line} w-full`} />
          <span className={`${line} w-2/3`} />
          <span className="block h-3.5 w-12 rounded" style={{ background: ACCENT }} />
        </div>
      </div>
    ),
  },
  {
    name: "Push Notification",
    note: "Reach people who left, on iOS and Android.",
    thumb: (
      <div className="w-44 rounded-2xl border border-white/12 bg-white/[0.08] p-2.5 backdrop-blur">
        <div className="flex items-center gap-2">
          <span className="h-6 w-6 flex-none rounded-md" style={{ background: ACCENT }} />
          <div className="min-w-0 flex-1 space-y-1.5">
            <span className="block h-1.5 w-16 rounded-full bg-white/65" />
            <span className={`${line} w-full`} />
          </div>
          <span className="font-mono text-[9px] text-white/40">now</span>
        </div>
      </div>
    ),
  },
  {
    name: "Automated Series",
    note: "Trigger, wait, send. Stops when they act.",
    thumb: (
      <div className="flex items-center gap-1.5">
        {["Joined", "Wait 2d", "Email"].map((n, i) => (
          <div key={n} className="flex items-center gap-1.5">
            <span
              className="rounded-md border border-white/15 px-2 py-1.5 font-mono text-[9.5px] text-white/75"
              style={i === 2 ? { borderColor: ACCENT, color: ACCENT } : undefined}
            >
              {n}
            </span>
            {i < 2 && <span className="h-px w-3 bg-white/30" />}
          </div>
        ))}
      </div>
    ),
  },
  {
    name: "Product Tour",
    note: "Point at the real elements of your product.",
    thumb: (
      <div className="relative h-full w-full">
        <span className="absolute top-1 left-2 h-2 w-24 rounded-full bg-white/15" />
        <span className="absolute top-6 left-2 h-9 w-16 rounded-md bg-white/[0.07] ring-2" style={{ boxShadow: `0 0 0 2px ${ACCENT}` }} />
        <span className="absolute top-6 left-24 h-9 w-16 rounded-md bg-white/[0.05]" />
        <div className="absolute top-[58px] left-2 w-28 rounded-lg border border-white/15 bg-[#17181b] p-2">
          <span className={`${line} w-full`} />
          <span className={`${line} mt-1.5 w-2/3`} />
          <span className="mt-2 block font-mono text-[9px] text-white/45">1 of 3</span>
        </div>
      </div>
    ),
  },
  {
    name: "Tooltip",
    note: "Explain a feature where it lives.",
    thumb: (
      <div className="flex flex-col items-center gap-1.5">
        <div className="rounded-md border border-white/15 bg-[#17181b] px-2.5 py-1.5">
          <span className={`${line} w-24`} />
        </div>
        <span className="h-0 w-0 border-x-[5px] border-t-[6px] border-x-transparent border-t-white/20" />
        <span className="block h-6 w-20 rounded-md bg-white/[0.08] ring-1 ring-white/15" />
      </div>
    ),
  },
  {
    name: "Onboarding Checklist",
    note: "Track what each user has done.",
    thumb: (
      <div className="w-40 space-y-2">
        {[true, true, false, false].map((done, i) => (
          <div key={i} className="flex items-center gap-2">
            <span
              className="grid h-3.5 w-3.5 flex-none place-items-center rounded-full border border-white/25 text-[8px] text-[#06181a]"
              style={done ? { background: ACCENT, borderColor: ACCENT } : undefined}
            >
              {done ? "✓" : ""}
            </span>
            <span className={`${line} ${done ? "w-24 opacity-60" : "w-28"}`} />
          </div>
        ))}
        <span className="block h-1 w-full rounded-full bg-white/10">
          <span className="block h-1 w-1/2 rounded-full" style={{ background: ACCENT }} />
        </span>
      </div>
    ),
  },
  {
    name: "Mobile Carousel",
    note: "Swipeable announcements inside your app.",
    thumb: (
      <div className="flex h-full w-24 flex-col items-center justify-between rounded-2xl border border-white/15 bg-[#131417] p-2">
        <span className="block h-[72px] w-full rounded-lg bg-white/[0.07]" />
        <span className={`${line} w-3/4`} />
        <div className="flex gap-1">
          <i className="h-1.5 w-3 rounded-full" style={{ background: ACCENT }} />
          <i className="h-1.5 w-1.5 rounded-full bg-white/25" />
          <i className="h-1.5 w-1.5 rounded-full bg-white/25" />
        </div>
      </div>
    ),
  },
  {
    name: "NPS / CSAT Survey",
    note: "Ask at the right moment, read it next to the user.",
    thumb: (
      <div className="space-y-2">
        <span className="block h-2 w-32 rounded-full bg-white/55" />
        <div className="flex gap-1">
          {Array.from({ length: 11 }, (_, n) => (
            <span
              key={n}
              className="grid h-5 w-3.5 place-items-center rounded-[3px] border border-white/15 font-mono text-[8px] text-white/55"
              style={n === 9 ? { background: ACCENT, borderColor: ACCENT, color: "#06181a" } : undefined}
            >
              {n}
            </span>
          ))}
        </div>
      </div>
    ),
  },
];

export function EngageGalleryPreview() {
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" data-spotlight>
      {engage.map((e) => (
        <li key={e.name} className="home-card flex flex-col gap-3 p-3">
          <Thumb>{e.thumb}</Thumb>
          <div className="px-1 pb-1">
            <p className="text-sm font-medium text-a-text">{e.name}</p>
            <p className="text-xs text-a-muted">{e.note}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
