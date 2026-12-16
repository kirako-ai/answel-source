import { Badge, type BadgeDotColor } from "@answel/ui";
import { formatMediumDate } from "@/lib/formatDate";
import type {
  PlatformAuditAction,
  PlatformSubscriptionStatus,
} from "./hooks/usePlatformAdminConvex";

const STATUS_LABELS: Record<PlatformSubscriptionStatus, { label: string; dot: BadgeDotColor }> = {
  trialing: { label: "TRIAL", dot: "ai" },
  active: { label: "ACTIVE", dot: "open" },
  past_due: { label: "PAST DUE", dot: "snoozed" },
  canceled: { label: "CANCELED", dot: "error" },
  trial_expired: { label: "TRIAL ENDED", dot: "error" },
  none: { label: "NO BILLING", dot: "neutral" },
};

export function SubscriptionBadge({
  status,
  suspended,
}: {
  status: PlatformSubscriptionStatus;
  suspended?: boolean;
}): React.JSX.Element {
  if (suspended) {
    return (
      <Badge variant="status" dotColor="error" className="text-destructive">
        SUSPENDED
      </Badge>
    );
  }
  const { label, dot } = STATUS_LABELS[status];
  return (
    <Badge variant="status" dotColor={dot}>
      {label}
    </Badge>
  );
}

export const ACTION_LABELS: Record<PlatformAuditAction, string> = {
  "trial.extended": "Trial extended",
  "ai_credits.granted": "AI replies granted",
  "email_credits.granted": "E-mails granted",
  "workspace.suspended": "Suspended",
  "workspace.reactivated": "Reactivated",
};

export function formatDate(value: number | null | undefined): string {
  return value === null || value === undefined ? "—" : formatMediumDate(value);
}

/** "3 h ago", "12 d ago": coarse on purpose, the exact date is in the title attribute. */
export function formatAgo(value: number | null, now: number = Date.now()): string {
  if (value === null) {
    return "never";
  }
  const minutes = Math.max(0, Math.round((now - value) / 60_000));
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}

export function formatCount(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

export function formatPercent(value: number): string {
  return `${(value * 100).toFixed(value < 0.01 ? 2 : 1)}%`;
}

export function formatDetails(
  details: Record<string, string | number | boolean | null> | null
): string {
  if (!details) {
    return "";
  }
  return Object.entries(details)
    .map(([key, value]) => {
      const shown =
        typeof value === "number" && /At$/.test(key) ? formatMediumDate(value) : String(value);
      return `${key}: ${shown}`;
    })
    .join(" · ");
}
