import type { AiUsageSummary } from "./hooks/useAiAgentHubConvex";

export function formatPercent(ratio: number | undefined | null): string {
  if (ratio === undefined || ratio === null || Number.isNaN(ratio)) {
    return "—";
  }
  return `${Math.round(ratio * 100)}%`;
}

export function formatQuota(usage: AiUsageSummary): string {
  if (usage.available === null) {
    return `${usage.responses} replies`;
  }
  return `${usage.responses} / ${usage.included} replies`;
}

const KNOWLEDGE_SOURCE_LABELS: Record<string, string> = {
  articles: "Help center",
  internalArticles: "Internal articles",
  snippets: "Snippets",
};

export function formatKnowledgeSource(source: string): string {
  return KNOWLEDGE_SOURCE_LABELS[source] ?? source;
}

export function formatRelativeTime(timestamp: number): string {
  const diffSeconds = Math.round((Date.now() - timestamp) / 1000);
  if (diffSeconds < 60) return "just now";
  const minutes = Math.round(diffSeconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return `${days}d ago`;
}

export function truncate(text: string, max: number): string {
  const singleLine = text.replace(/\s+/g, " ").trim();
  return singleLine.length > max ? `${singleLine.slice(0, max - 1)}…` : singleLine;
}

/** Public label for the AI engine. Never exposes internal model IDs or external infrastructure. */
export function formatAiModelLabel(_model?: string | null): string {
  return "Claude";
}

const INTERNAL_PROVIDER_PATTERN =
  /convex|anthropic|haiku|sonnet|opus|openai|gpt-|gemini|stripe|amazon\s*ses|aws|resend|postmark|coolify|cloudflare/i;

/** Replaces raw internal/provider errors with a clean customer-facing message. */
export function sanitizeUiError(error: unknown, fallback: string): string {
  const raw = typeof error === "string" ? error : error instanceof Error ? error.message : "";
  const cleaned = raw.trim();
  if (!cleaned || INTERNAL_PROVIDER_PATTERN.test(cleaned)) {
    return fallback;
  }
  return cleaned;
}
