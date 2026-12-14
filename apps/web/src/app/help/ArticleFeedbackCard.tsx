"use client";

import { Check, ThumbsDown, ThumbsUp } from "lucide-react";
import { cn } from "@answel/ui";

interface ArticleFeedbackCardProps {
  currentVote: boolean | null;
  onVote: (helpful: boolean) => void;
  stats?: { helpful: number; total: number } | null;
}

function VoteButton({
  active,
  label,
  onClick,
  children,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex h-10 items-center gap-2 rounded-full border px-5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        active
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border bg-background text-foreground hover:border-border-strong hover:bg-accent"
      )}
    >
      {children}
      {label}
    </button>
  );
}

export function ArticleFeedbackCard({
  currentVote,
  onVote,
  stats,
}: ArticleFeedbackCardProps): React.JSX.Element {
  return (
    <section
      aria-label="Article feedback"
      data-testid="article-feedback"
      className="terminal-card mt-10 rounded-lg p-6 text-center"
    >
      <p role="status" className="mb-4 inline-flex items-center gap-2 font-medium text-foreground">
        {currentVote !== null && <Check className="h-4 w-4 text-primary" aria-hidden="true" />}
        {currentVote === null ? "Was this article helpful?" : "Thank you for your feedback!"}
      </p>
      <div className="flex justify-center gap-3">
        <VoteButton active={currentVote === true} label="Yes" onClick={() => onVote(true)}>
          <ThumbsUp className="h-4 w-4" aria-hidden="true" />
        </VoteButton>
        <VoteButton active={currentVote === false} label="No" onClick={() => onVote(false)}>
          <ThumbsDown className="h-4 w-4" aria-hidden="true" />
        </VoteButton>
      </div>
      {stats && stats.total > 0 && (
        <p className="mt-4 text-sm text-muted-foreground">
          {stats.helpful} of {stats.total} found this helpful
        </p>
      )}
    </section>
  );
}
