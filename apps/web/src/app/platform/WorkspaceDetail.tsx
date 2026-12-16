"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, ExternalLink } from "lucide-react";
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Input,
  SkeletonRows,
  Textarea,
  buttonVariants,
  toast,
} from "@answel/ui";
import { getErrorMessage } from "@answel/web-shared";
import type { Id } from "@answel/convex/dataModel";
import { AuditEntries } from "./PlatformLists";
import { SubscriptionBadge, formatAgo, formatCount, formatDate } from "./format";
import {
  usePlatformActions,
  usePlatformWorkspace,
  type PlatformWorkspaceDetail,
} from "./hooks/usePlatformAdminConvex";

// Same bounds as packages/convex/convex/platformAdmin.ts; the server enforces them.
const MAX_TRIAL_EXTENSION_DAYS = 30;
const MAX_AI_CREDIT_GRANT = 5_000;
const MAX_EMAIL_CREDIT_GRANT = 50_000;
const REASON_MIN_LENGTH = 5;

type ActionKind = "trial" | "ai" | "email" | "suspend" | "reactivate";

const ACTIONS: Record<
  ActionKind,
  { title: string; description: string; amountLabel?: string; max?: number; confirm: string }
> = {
  trial: {
    title: "Extend trial",
    description: `Adds days to the trial, up to ${MAX_TRIAL_EXTENSION_DAYS} at a time and 60 days from today at most. An ended trial gets full access back.`,
    amountLabel: "Days",
    max: MAX_TRIAL_EXTENSION_DAYS,
    confirm: "Extend trial",
  },
  ai: {
    title: "Grant AI replies",
    description: `Adds a pack of AI replies valid 12 months, used after the 500 included each month. ${formatCount(MAX_AI_CREDIT_GRANT)} at most.`,
    amountLabel: "AI replies",
    max: MAX_AI_CREDIT_GRANT,
    confirm: "Grant replies",
  },
  email: {
    title: "Grant e-mails",
    description: `Adds a pack of campaign e-mails valid 12 months. ${formatCount(MAX_EMAIL_CREDIT_GRANT)} at most. Not available during a trial without a card.`,
    amountLabel: "E-mails",
    max: MAX_EMAIL_CREDIT_GRANT,
    confirm: "Grant e-mails",
  },
  suspend: {
    title: "Suspend workspace",
    description:
      "For abuse only. The workspace becomes read-only, the widget is hidden, and the AI agent, campaigns, series and webhooks stop. Data is kept. Its members see a banner asking them to contact support.",
    confirm: "Suspend",
  },
  reactivate: {
    title: "Reactivate workspace",
    description: "Lifts the suspension. Access then follows the subscription again.",
    confirm: "Reactivate",
  },
};

function ActionDialog({
  kind,
  workspace,
  onClose,
}: {
  kind: ActionKind;
  workspace: PlatformWorkspaceDetail;
  onClose: () => void;
}): React.JSX.Element {
  const actions = usePlatformActions();
  const spec = ACTIONS[kind];
  const [amount, setAmount] = useState(kind === "trial" ? "7" : "");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  const value = Number(amount);
  const amountValid =
    spec.max === undefined || (Number.isInteger(value) && value >= 1 && value <= spec.max);
  const reasonValid = reason.trim().length >= REASON_MIN_LENGTH;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!amountValid || !reasonValid || pending) return;
    setPending(true);
    setError("");
    const workspaceId = workspace._id;
    try {
      switch (kind) {
        case "trial": {
          const { trialEndsAt } = await actions.extendTrial({ workspaceId, days: value, reason });
          toast.success(`Trial extended to ${formatDate(trialEndsAt)}`);
          break;
        }
        case "ai":
          await actions.grantAICredits({ workspaceId, responses: value, reason });
          toast.success(`${formatCount(value)} AI replies granted`);
          break;
        case "email":
          await actions.grantEmailCredits({ workspaceId, emails: value, reason });
          toast.success(`${formatCount(value)} e-mails granted`);
          break;
        case "suspend":
          await actions.suspendWorkspace({ workspaceId, reason });
          toast.success("Workspace suspended");
          break;
        case "reactivate":
          await actions.reactivateWorkspace({ workspaceId, reason });
          toast.success("Workspace reactivated");
          break;
      }
      onClose();
    } catch (caught) {
      setError(getErrorMessage(caught, "The action failed"));
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{spec.title}</DialogTitle>
          <DialogDescription>
            <span className="font-medium text-foreground">{workspace.name}</span>.{" "}
            {spec.description}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          {error ? (
            <Alert variant="destructive">
              <AlertDescription className="text-foreground">{error}</AlertDescription>
            </Alert>
          ) : null}
          {spec.amountLabel ? (
            <label className="block space-y-1.5 text-sm">
              <span className="label-mono text-muted-foreground">{spec.amountLabel}</span>
              <Input
                type="number"
                inputMode="numeric"
                min={1}
                max={spec.max}
                step={1}
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                aria-invalid={amount !== "" && !amountValid}
                required
              />
            </label>
          ) : null}
          <label className="block space-y-1.5 text-sm">
            <span className="label-mono text-muted-foreground">Reason (kept in the audit log)</span>
            <Textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              rows={3}
              maxLength={500}
              placeholder="Why, and who asked"
              required
            />
          </label>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant={kind === "suspend" ? "destructive" : "default"}
              disabled={!amountValid || !reasonValid || pending}
            >
              {spec.confirm}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 truncate text-right font-mono text-xs">{children}</dd>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="terminal-card rounded-2xl border border-border p-4">
      <h2 className="label-mono mb-2 text-muted-foreground">{title}</h2>
      {children}
    </section>
  );
}

function StripeLink({ href, label }: { href: string | null; label: string }) {
  if (!href) return null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={buttonVariants({ variant: "outline", size: "sm" })}
    >
      {label}
      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
    </a>
  );
}

export function WorkspaceDetail({
  workspaceId,
}: {
  workspaceId: Id<"workspaces">;
}): React.JSX.Element {
  const workspace = usePlatformWorkspace(workspaceId);
  const [action, setAction] = useState<ActionKind | null>(null);

  const back = (
    <Link
      href="/platform"
      className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
    >
      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
      All workspaces
    </Link>
  );

  if (workspace === undefined) {
    return (
      <div className="space-y-4">
        {back}
        <SkeletonRows rows={8} />
      </div>
    );
  }
  if (workspace === null) {
    return (
      <div className="space-y-4">
        {back}
        <EmptyState title="Workspace not found" description="It may have been deleted." />
      </div>
    );
  }

  const sub = workspace.subscription;
  const canExtendTrial =
    sub !== null &&
    !sub.hasStripeSubscription &&
    (sub.status === "trialing" || sub.status === "trial_expired");

  return (
    <div className="space-y-4" data-testid="platform-workspace-detail">
      {back}
      <header className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-xl font-medium tracking-[-0.02em]">{workspace.name}</h2>
            <SubscriptionBadge status={workspace.status} suspended={workspace.suspended} />
            {workspace.founder ? <Badge variant="outline">FOUNDER</Badge> : null}
          </div>
          <p className="font-mono text-xs text-muted-foreground">
            {workspace._id} · created {formatDate(workspace.createdAt)} · last activity{" "}
            {formatAgo(workspace.lastActivityAt)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <StripeLink href={workspace.stripe.customerUrl} label="Stripe customer" />
          <StripeLink href={workspace.stripe.subscriptionUrl} label="Stripe subscription" />
          <Button
            size="sm"
            variant="outline"
            disabled={!canExtendTrial}
            onClick={() => setAction("trial")}
          >
            Extend trial
          </Button>
          <Button size="sm" variant="outline" onClick={() => setAction("ai")}>
            Grant AI replies
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={workspace.emailUsage.trialWithoutCard}
            onClick={() => setAction("email")}
          >
            Grant e-mails
          </Button>
          {workspace.suspended ? (
            <Button size="sm" onClick={() => setAction("reactivate")}>
              Reactivate
            </Button>
          ) : (
            <Button size="sm" variant="destructive" onClick={() => setAction("suspend")}>
              Suspend
            </Button>
          )}
        </div>
      </header>

      {workspace.suspended ? (
        <Alert variant="destructive">
          <AlertDescription className="text-foreground">
            Suspended on {formatDate(workspace.suspendedAt)}: {workspace.suspendedReason}
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Panel title="BILLING">
          {sub ? (
            <dl>
              <Field label="Status">
                {sub.status}
                {sub.stripeSubscriptionStatus ? ` (Stripe: ${sub.stripeSubscriptionStatus})` : ""}
              </Field>
              <Field label="Trial">
                {formatDate(sub.trialStartedAt)} → {formatDate(sub.trialEndsAt)}
              </Field>
              <Field label="Plan">
                {sub.billingInterval ?? "—"} · {sub.currency?.toUpperCase() ?? "—"}
                {workspace.founder ? " · founder" : ""}
              </Field>
              <Field label="Current period ends">{formatDate(sub.currentPeriodEnd)}</Field>
              <Field label="Cancels at period end">{sub.cancelAtPeriodEnd ? "yes" : "no"}</Field>
              <Field label="Read-only since">{formatDate(sub.readOnlySince)}</Field>
              <Field label="Read-only stage">{sub.readOnlyStage ?? "—"}</Field>
              <Field label="Paid seats">{sub.seatQuantity ?? 0}</Field>
              {sub.paymentReversal ? (
                <Field label="Payment reversal">{sub.paymentReversal}</Field>
              ) : null}
              {sub.canceledForNonPayment ? <Field label="Ended">for non-payment</Field> : null}
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">
              Created before billing: no trial, full access.
            </p>
          )}
        </Panel>

        <Panel title="USAGE THIS PERIOD">
          <dl>
            <Field label="AI replies">
              {formatCount(workspace.aiUsage.responses)} / {formatCount(workspace.aiUsage.included)}
            </Field>
            <Field label="AI pack credits">{formatCount(workspace.aiUsage.packCredits)}</Field>
            <Field label="AI quota reached">{workspace.aiUsage.quotaReached ? "yes" : "no"}</Field>
            <Field label="AI period">
              {formatDate(workspace.aiUsage.periodStart)} →{" "}
              {formatDate(workspace.aiUsage.periodEnd)}
            </Field>
            <Field label="E-mails">
              {formatCount(workspace.emailUsage.used)} /{" "}
              {formatCount(workspace.emailUsage.included)}
            </Field>
            <Field label="E-mail pack credits">
              {formatCount(workspace.emailUsage.packCredits)}
            </Field>
            <Field label="E-mails left">{formatCount(workspace.emailUsage.remaining)}</Field>
          </dl>
        </Panel>

        <Panel title="DELIVERABILITY">
          <dl>
            <Field label="Bounced addresses">{formatCount(workspace.suppressions.bounced)}</Field>
            <Field label="Complaints">{formatCount(workspace.suppressions.complained)}</Field>
            <Field label="Unsubscribed">
              {formatCount(workspace.suppressions.unsubscribed)}
              {workspace.suppressions.capped ? "+" : ""}
            </Field>
          </dl>
          {workspace.campaigns.length > 0 ? (
            <ul className="mt-3 space-y-1 border-t border-border/70 pt-3 font-mono text-xs text-muted-foreground">
              {workspace.campaigns.map((campaign) => (
                <li key={campaign.sentAt} className="flex justify-between gap-2">
                  <span>{formatDate(campaign.sentAt)}</span>
                  <span>
                    {formatCount(campaign.sent)} sent · {campaign.bounced} bounced ·{" "}
                    {campaign.complained} complaints
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </Panel>

        <Panel title={`MEMBERS · ${workspace.members}`}>
          <ul className="space-y-1.5 text-sm">
            {workspace.memberList.map((member, index) => (
              <li
                key={`${member.email ?? "unknown"}-${index}`}
                className="flex justify-between gap-2"
              >
                <span className="truncate">{member.email ?? "deleted account"}</span>
                <span className="shrink-0 font-mono text-xs text-muted-foreground">
                  {member.role}
                  {member.emailVerified ? "" : " · unverified"}
                </span>
              </li>
            ))}
          </ul>
          {workspace.pendingInvitations > 0 ? (
            <p className="mt-2 text-xs text-muted-foreground">
              {workspace.pendingInvitations} pending invitation(s)
            </p>
          ) : null}
        </Panel>

        <Panel title="CREDIT PACKS">
          {workspace.credits.length === 0 ? (
            <p className="text-sm text-muted-foreground">No pack bought or granted.</p>
          ) : (
            <ul className="space-y-1.5 font-mono text-xs">
              {workspace.credits.map((pack, index) => (
                <li
                  key={`${pack.kind}-${pack.purchasedAt}-${index}`}
                  className="flex justify-between gap-2"
                >
                  <span>
                    {pack.kind === "ai" ? "AI" : "E-MAIL"} · {pack.granted ? "granted" : "bought"}{" "}
                    {formatDate(pack.purchasedAt)}
                  </span>
                  <span className="text-muted-foreground">
                    {formatCount(pack.remaining)}/{formatCount(pack.amount)} · until{" "}
                    {formatDate(pack.expiresAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="PLATFORM ACTIONS">
          <AuditEntries entries={workspace.auditLog} showWorkspace={false} />
        </Panel>
      </div>

      {action ? (
        <ActionDialog kind={action} workspace={workspace} onClose={() => setAction(null)} />
      ) : null}
    </div>
  );
}
