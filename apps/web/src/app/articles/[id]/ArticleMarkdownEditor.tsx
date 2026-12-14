"use client";

import { Fragment, useRef, useState, type ReactNode } from "react";
import { Textarea, cn, toast } from "@answel/ui";
import {
  Bold,
  Code,
  Code2,
  Heading2,
  Italic,
  Link2,
  List,
  Quote,
  type LucideIcon,
} from "lucide-react";

type ViewMode = "write" | "split" | "preview";

const VIEW_MODES: Array<{ value: ViewMode; label: string }> = [
  { value: "write", label: "Write" },
  { value: "split", label: "Split" },
  { value: "preview", label: "Preview" },
];

type Template = { id: string; label: string; hint: string; title: string; content: string };

const TEMPLATES: Template[] = [
  {
    id: "getting-started",
    label: "Getting Started",
    hint: "First steps for new users",
    title: "Getting started",
    content: `## Welcome

A short introduction to what this product does and who it is for.

## Before you begin

- Create your account
- Invite your teammates
- Connect your first integration

## Set up in 3 steps

1. Open **Settings** and choose your workspace name.
2. Install the widget on your website.
3. Send a test message to confirm everything works.

## Next steps

Browse the rest of the help center, or contact us if you get stuck.
`,
  },
  {
    id: "pricing-billing",
    label: "Pricing & Billing",
    hint: "Plans, invoices, refunds",
    title: "Pricing and billing",
    content: `## Plans

Describe each plan and what it includes.

## How billing works

- Plans are billed monthly or yearly
- Invoices are emailed to the billing contact
- You can change plan at any time

## Update your payment method

1. Open **Settings**, then **Billing**.
2. Choose **Update payment method**.
3. Save your changes.

## Refunds

> State your refund window and how to request one.

Need help? Contact support with your invoice number.
`,
  },
  {
    id: "troubleshooting",
    label: "Troubleshooting",
    hint: "Symptoms, causes, fixes",
    title: "Troubleshooting",
    content: `## Symptoms

Describe what the user sees, in their own words.

## Quick checks

- Refresh the page and try again
- Check your internet connection
- Make sure you are on the latest version

## Fix

1. Sign out and sign back in.
2. Clear the cache of your browser.
3. Try again.

\`\`\`
Error: describe the exact error message here
\`\`\`

## Still stuck?

Contact support and include a screenshot and the time it happened.
`,
  },
  {
    id: "security-privacy",
    label: "Security & Privacy",
    hint: "Data, access, compliance",
    title: "Security and privacy",
    content: `## Our approach

Explain in two sentences how you protect customer data.

## Data we collect

- Account details
- Messages sent through the widget
- Basic usage information

## How your data is protected

- Encryption in transit and at rest
- Role-based access for your team
- Regular backups

## Your rights

> You can request access to, export of, or deletion of your data at any time.

Questions about privacy? Contact us and we will answer within two working days.
`,
  },
];

// ---------------------------------------------------------------------------
// Safe markdown preview: pure React nodes, no HTML injection.
// ---------------------------------------------------------------------------

const INLINE_PATTERN =
  /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(!\[[^\]\n]*\]\([^)\n]*\))|(\[[^\]\n]+\]\([^)\n]+\))|(\*[^*\n]+\*)|(_[^_\n]+_)/g;

function isSafeHref(href: string): boolean {
  return /^(https?:\/\/|mailto:|\/|#)/i.test(href.trim());
}

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let index = 0;
  for (const match of text.matchAll(INLINE_PATTERN)) {
    const token = match[0];
    const start = match.index ?? 0;
    if (start > lastIndex) {
      nodes.push(text.slice(lastIndex, start));
    }
    const key = `${keyPrefix}-${index++}`;
    if (match[1]) {
      nodes.push(
        <code key={key} className="rounded bg-surface-2 px-1 py-0.5 font-mono text-[0.85em]">
          {token.slice(1, -1)}
        </code>
      );
    } else if (match[2]) {
      nodes.push(
        <strong key={key} className="font-semibold text-foreground">
          {renderInline(token.slice(2, -2), key)}
        </strong>
      );
    } else if (match[3]) {
      const alt = token.slice(2, token.indexOf("]"));
      nodes.push(
        <span
          key={key}
          className="inline-flex items-center rounded border border-dashed border-border px-1.5 font-mono text-xs text-muted-foreground"
        >
          image{alt ? `: ${alt}` : ""}
        </span>
      );
    } else if (match[4]) {
      const closeLabel = token.indexOf("](");
      const label = token.slice(1, closeLabel);
      const href = token.slice(closeLabel + 2, -1);
      nodes.push(
        isSafeHref(href) ? (
          <a
            key={key}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary underline underline-offset-2"
          >
            {label}
          </a>
        ) : (
          <Fragment key={key}>{label}</Fragment>
        )
      );
    } else {
      nodes.push(
        <em key={key} className="italic">
          {renderInline(token.slice(1, -1), key)}
        </em>
      );
    }
    lastIndex = start + token.length;
  }
  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

const HEADING_CLASSES: Record<number, string> = {
  1: "mt-5 text-2xl font-semibold tracking-[-0.02em] text-foreground",
  2: "mt-5 text-xl font-semibold tracking-[-0.01em] text-foreground",
  3: "mt-4 text-lg font-semibold text-foreground",
  4: "mt-4 text-base font-semibold text-foreground",
  5: "mt-3 text-sm font-semibold text-foreground",
  6: "mt-3 text-sm font-medium text-muted-foreground",
};

function renderMarkdown(source: string): ReactNode[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  let key = 0;
  const nextKey = () => `b${key++}`;

  const isBlockStart = (line: string) =>
    /^```/.test(line) ||
    /^#{1,6}\s/.test(line) ||
    /^>\s?/.test(line) ||
    /^\s*[-*]\s+/.test(line) ||
    /^\s*\d+\.\s+/.test(line);

  while (i < lines.length) {
    const line = lines[i] ?? "";

    if (line.trim() === "") {
      i += 1;
      continue;
    }

    if (/^```/.test(line)) {
      const code: string[] = [];
      i += 1;
      while (i < lines.length && !/^```/.test(lines[i] ?? "")) {
        code.push(lines[i] ?? "");
        i += 1;
      }
      i += 1; // closing fence
      blocks.push(
        <pre
          key={nextKey()}
          className="my-3 overflow-x-auto rounded-lg border border-border bg-surface-2 p-3 font-mono text-xs leading-relaxed text-foreground"
        >
          <code>{code.join("\n")}</code>
        </pre>
      );
      continue;
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      const level = heading[1]?.length ?? 2;
      const k = nextKey();
      const content = renderInline(heading[2] ?? "", k);
      const className = HEADING_CLASSES[level];
      blocks.push(
        level === 1 ? (
          <h1 key={k} className={className}>
            {content}
          </h1>
        ) : level === 2 ? (
          <h2 key={k} className={className}>
            {content}
          </h2>
        ) : level === 3 ? (
          <h3 key={k} className={className}>
            {content}
          </h3>
        ) : level === 4 ? (
          <h4 key={k} className={className}>
            {content}
          </h4>
        ) : level === 5 ? (
          <h5 key={k} className={className}>
            {content}
          </h5>
        ) : (
          <h6 key={k} className={className}>
            {content}
          </h6>
        )
      );
      i += 1;
      continue;
    }

    if (/^>\s?/.test(line)) {
      const quote: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i] ?? "")) {
        quote.push((lines[i] ?? "").replace(/^>\s?/, ""));
        i += 1;
      }
      const k = nextKey();
      blocks.push(
        <blockquote
          key={k}
          className="my-3 border-l-2 border-primary/50 pl-3 text-sm text-muted-foreground"
        >
          {renderInline(quote.join(" "), k)}
        </blockquote>
      );
      continue;
    }

    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i] ?? "")) {
        items.push((lines[i] ?? "").replace(/^\s*[-*]\s+/, ""));
        i += 1;
      }
      const k = nextKey();
      blocks.push(
        <ul key={k} className="my-3 list-disc space-y-1 pl-5 text-sm text-foreground">
          {items.map((item, itemIndex) => (
            <li key={`${k}-${itemIndex}`}>{renderInline(item, `${k}-${itemIndex}`)}</li>
          ))}
        </ul>
      );
      continue;
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i] ?? "")) {
        items.push((lines[i] ?? "").replace(/^\s*\d+\.\s+/, ""));
        i += 1;
      }
      const k = nextKey();
      blocks.push(
        <ol key={k} className="my-3 list-decimal space-y-1 pl-5 text-sm text-foreground">
          {items.map((item, itemIndex) => (
            <li key={`${k}-${itemIndex}`}>{renderInline(item, `${k}-${itemIndex}`)}</li>
          ))}
        </ol>
      );
      continue;
    }

    const paragraph: string[] = [];
    while (i < lines.length && (lines[i] ?? "").trim() !== "" && !isBlockStart(lines[i] ?? "")) {
      paragraph.push((lines[i] ?? "").trim());
      i += 1;
    }
    if (paragraph.length === 0) {
      // Defensive: never loop forever on an unexpected line.
      paragraph.push(line.trim());
      i += 1;
    }
    const k = nextKey();
    blocks.push(
      <p key={k} className="my-3 text-sm leading-relaxed text-foreground">
        {renderInline(paragraph.join(" "), k)}
      </p>
    );
  }

  return blocks;
}

function MarkdownPreview({ source }: { source: string }): React.JSX.Element {
  if (source.trim() === "") {
    return (
      <p className="text-sm text-muted-foreground" data-testid="article-markdown-preview-empty">
        Nothing to preview yet.
      </p>
    );
  }
  return <div data-testid="article-markdown-preview">{renderMarkdown(source)}</div>;
}

// ---------------------------------------------------------------------------
// Toolbar
// ---------------------------------------------------------------------------

type ToolbarAction = {
  id: string;
  label: string;
  icon: LucideIcon;
  apply: (
    value: string,
    start: number,
    end: number
  ) => { value: string; start: number; end: number };
};

function wrapSelection(
  value: string,
  start: number,
  end: number,
  before: string,
  after: string,
  placeholder: string
) {
  const selected = value.slice(start, end) || placeholder;
  const next = `${value.slice(0, start)}${before}${selected}${after}${value.slice(end)}`;
  return {
    value: next,
    start: start + before.length,
    end: start + before.length + selected.length,
  };
}

function prefixLines(
  value: string,
  start: number,
  end: number,
  prefix: string,
  placeholder: string
) {
  const lineStart = value.lastIndexOf("\n", start - 1) + 1;
  const newlineAfter = value.indexOf("\n", end);
  const lineEnd = newlineAfter === -1 ? value.length : newlineAfter;
  const block = value.slice(lineStart, lineEnd) || placeholder;
  const prefixed = block
    .split("\n")
    .map((line) => `${prefix}${line}`)
    .join("\n");
  return {
    value: `${value.slice(0, lineStart)}${prefixed}${value.slice(lineEnd)}`,
    start: lineStart + prefix.length,
    end: lineStart + prefixed.length,
  };
}

const TOOLBAR: ToolbarAction[] = [
  {
    id: "h2",
    label: "Heading",
    icon: Heading2,
    apply: (v, s, e) => prefixLines(v, s, e, "## ", "Heading"),
  },
  {
    id: "bold",
    label: "Bold",
    icon: Bold,
    apply: (v, s, e) => wrapSelection(v, s, e, "**", "**", "bold text"),
  },
  {
    id: "italic",
    label: "Italic",
    icon: Italic,
    apply: (v, s, e) => wrapSelection(v, s, e, "*", "*", "italic text"),
  },
  {
    id: "code",
    label: "Inline code",
    icon: Code,
    apply: (v, s, e) => wrapSelection(v, s, e, "`", "`", "code"),
  },
  {
    id: "codeblock",
    label: "Code block",
    icon: Code2,
    apply: (v, s, e) => wrapSelection(v, s, e, "\n```\n", "\n```\n", "code"),
  },
  {
    id: "link",
    label: "Link",
    icon: Link2,
    apply: (v, s, e) => {
      const selected = v.slice(s, e) || "link text";
      const url = "https://";
      const next = `${v.slice(0, s)}[${selected}](${url})${v.slice(e)}`;
      const urlStart = s + selected.length + 3;
      return { value: next, start: urlStart, end: urlStart + url.length };
    },
  },
  {
    id: "list",
    label: "Bullet list",
    icon: List,
    apply: (v, s, e) => prefixLines(v, s, e, "- ", "List item"),
  },
  {
    id: "quote",
    label: "Quote",
    icon: Quote,
    apply: (v, s, e) => prefixLines(v, s, e, "> ", "Quote"),
  },
];

// ---------------------------------------------------------------------------
// Editor
// ---------------------------------------------------------------------------

export function ArticleMarkdownEditor({
  value,
  onChange,
  title,
  onTitleSuggest,
}: {
  value: string;
  onChange: (value: string) => void;
  title: string;
  onTitleSuggest: (title: string) => void;
}): React.JSX.Element {
  const [mode, setMode] = useState<ViewMode>("write");
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const runAction = (action: ToolbarAction) => {
    const textarea = textareaRef.current;
    const start = textarea?.selectionStart ?? value.length;
    const end = textarea?.selectionEnd ?? value.length;
    const result = action.apply(value, start, end);
    onChange(result.value);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(result.start, result.end);
    });
  };

  const applyTemplate = (template: Template) => {
    onChange(template.content);
    const currentTitle = title.trim().toLowerCase();
    if (currentTitle === "" || currentTitle === "untitled article") {
      onTitleSuggest(template.title);
    }
    toast.info("Template inserted");
  };

  const showEditor = mode !== "preview";
  const showPreview = mode !== "write";

  return (
    <div className="space-y-2" data-testid="article-markdown-editor">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="label-mono block text-muted-foreground">Content</label>
        <div
          className="inline-flex items-center gap-0.5 rounded-full border border-border/50 bg-surface-2/90 p-0.5"
          role="group"
          aria-label="Editor view"
        >
          {VIEW_MODES.map((option) => {
            const active = mode === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => setMode(option.value)}
                className={cn(
                  "inline-flex h-7 items-center rounded-full border px-3 text-xs font-medium transition-[color,background-color,border-color] duration-150",
                  active
                    ? "border-primary/50 bg-background text-foreground ring-1 ring-primary/40"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                )}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      {showEditor ? (
        <div
          className="flex flex-wrap items-center gap-0.5 rounded-md border border-border bg-surface-2 p-1"
          role="toolbar"
          aria-label="Formatting"
        >
          {TOOLBAR.map((action) => {
            const Icon = action.icon;
            return (
              <button
                key={action.id}
                type="button"
                title={action.label}
                aria-label={action.label}
                onClick={() => runAction(action)}
                className="inline-flex h-7 w-7 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      ) : null}

      {value.trim() === "" ? (
        <div className="flex flex-wrap items-center gap-2" data-testid="article-templates">
          <span className="label-mono text-muted-foreground">Start from</span>
          {TEMPLATES.map((template) => (
            <button
              key={template.id}
              type="button"
              title={template.hint}
              onClick={() => applyTemplate(template)}
              className="terminal-card terminal-card-interactive rounded-full px-3 py-1 text-xs font-medium text-foreground"
            >
              {template.label}
            </button>
          ))}
        </div>
      ) : null}

      <div className={cn("grid gap-3", mode === "split" && "md:grid-cols-2")}>
        {showEditor ? (
          <Textarea
            ref={textareaRef}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder="Write your article content here..."
            className="h-96 resize-none px-4 py-3 font-mono text-sm"
          />
        ) : null}
        {showPreview ? (
          <div
            className="h-96 overflow-y-auto rounded-md border border-border bg-background px-4 py-3"
            aria-label="Markdown preview"
          >
            <MarkdownPreview source={value} />
          </div>
        ) : null}
      </div>
      <p className="text-xs text-muted-foreground">Supports Markdown formatting</p>
    </div>
  );
}
