"use client";

import { useState } from "react";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  EmptyState,
  Input,
  SettingGroup,
  toast,
  type BadgeDotColor,
} from "@answel/ui";
import { Check, Copy, Webhook } from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import { getErrorMessage } from "@answel/web-shared";
import { NativeSelect } from "@/app/ai-agent/NativeSelect";
import { appConfirm } from "@/lib/appConfirm";
import {
  useWebhookDeliveries,
  useWebhookDelivery,
  useWebhooksConvex,
  type DeliveryStatus,
  type WebhookDelivery,
  type WebhookEndpoint,
} from "./hooks/useWebhooksConvex";

const ALL_EVENTS = "*";

const STATUS_LABELS: Record<DeliveryStatus, string> = {
  pending: "Retrying",
  succeeded: "Delivered",
  failed: "Failed",
  canceled: "Canceled",
};

const STATUS_DOTS: Record<DeliveryStatus, BadgeDotColor> = {
  pending: "snoozed",
  succeeded: "open",
  failed: "error",
  canceled: "neutral",
};

function endpointDot(endpoint: WebhookEndpoint): BadgeDotColor {
  if (endpoint.status !== "enabled") return "neutral";
  return endpoint.failingSince ? "snoozed" : "open";
}

// A pending delivery overdue by this much is stuck and may be sent again (webhooks/catalog.ts)
const STUCK_AFTER_MS = 10 * 60_000;

function canResend(delivery: WebhookDelivery, now: number): boolean {
  if (delivery.status !== "pending") {
    return true;
  }
  return (
    delivery.nextAttemptAt !== null && now - Date.parse(delivery.nextAttemptAt) >= STUCK_AFTER_MS
  );
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function describeEvents(events: string[]): string {
  if (events.includes(ALL_EVENTS)) return "All events";
  return events.length === 1 ? events[0] : `${events.length} events`;
}

function endpointStatus(endpoint: WebhookEndpoint): string {
  if (endpoint.status === "enabled") {
    return endpoint.failingSince
      ? `Enabled, failing since ${formatDateTime(endpoint.failingSince)}`
      : "Enabled";
  }
  return endpoint.disabledReason === "failing"
    ? "Disabled after 3 days of failed deliveries"
    : "Disabled";
}

/** Webhooks of the workspace (#34): endpoints, their signing secret and their delivery log. */
export function WebhooksSection({
  workspaceId,
}: {
  workspaceId: Id<"workspaces">;
}): React.JSX.Element {
  const {
    settings,
    createEndpoint,
    updateEndpoint,
    removeEndpoint,
    rotateSecret,
    sendTest,
    resendDelivery,
  } = useWebhooksConvex(workspaceId);
  const [url, setUrl] = useState("");
  const [description, setDescription] = useState("");
  const [allEvents, setAllEvents] = useState(true);
  const [selected, setSelected] = useState<string[]>([]);
  const [secret, setSecret] = useState<{ secret: string; url: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [logFor, setLogFor] = useState<string | null>(null);

  const run = async (busyKey: string, task: () => Promise<void>) => {
    setBusy(busyKey);
    setError(null);
    setNotice(null);
    try {
      await task();
    } catch (caught) {
      setError(getErrorMessage(caught, "Something went wrong. Try again."));
    } finally {
      setBusy(null);
    }
  };

  const showSecret = (value: string, endpointUrl: string) => {
    setSecret({ secret: value, url: endpointUrl });
    setCopied(false);
  };

  const handleCreate = () =>
    run("create", async () => {
      const created = await createEndpoint({
        workspaceId,
        url: url.trim(),
        ...(description.trim() ? { description: description.trim() } : {}),
        events: allEvents ? [ALL_EVENTS] : selected,
      });
      showSecret(created.secret, created.endpoint.url);
      setUrl("");
      setDescription("");
      setAllEvents(true);
      setSelected([]);
      toast.success("Webhook created");
    });

  const endpointId = (endpoint: WebhookEndpoint) => endpoint.id as Id<"webhookEndpoints">;

  const handleToggle = (endpoint: WebhookEndpoint) =>
    run(`toggle:${endpoint.id}`, async () => {
      await updateEndpoint({
        workspaceId,
        endpointId: endpointId(endpoint),
        enabled: endpoint.status !== "enabled",
      });
    });

  const handleTest = (endpoint: WebhookEndpoint) =>
    run(`test:${endpoint.id}`, async () => {
      await sendTest({ workspaceId, endpointId: endpointId(endpoint) });
      setNotice(`Test event sent to ${endpoint.url}. Its result appears in the delivery log.`);
      setLogFor(endpoint.id);
    });

  const handleRotate = async (endpoint: WebhookEndpoint) => {
    const confirmed = await appConfirm({
      title: "Replace the signing secret?",
      message:
        "For 24 hours, deliveries are signed with both the old and the new secret, so you can switch your server without losing any.",
      confirmText: "Replace",
    });
    if (confirmed) {
      await run(`rotate:${endpoint.id}`, async () => {
        const rotated = await rotateSecret({ workspaceId, endpointId: endpointId(endpoint) });
        showSecret(rotated.secret, endpoint.url);
      });
    }
  };

  const handleDelete = async (endpoint: WebhookEndpoint) => {
    const confirmed = await appConfirm({
      title: `Delete the webhook ${endpoint.url}?`,
      message: "No more events are sent to it, including the ones being retried.",
      confirmText: "Delete",
      destructive: true,
    });
    if (confirmed) {
      await run(`delete:${endpoint.id}`, async () => {
        await removeEndpoint({ workspaceId, endpointId: endpointId(endpoint) });
        if (logFor === endpoint.id) setLogFor(null);
        toast.success("Webhook deleted");
      });
    }
  };

  const handleResend = (delivery: WebhookDelivery) =>
    run(`resend:${delivery.id}`, async () => {
      await resendDelivery({
        workspaceId,
        deliveryId: delivery.id as Id<"webhookDeliveries">,
      });
      toast.success("Delivery resent");
    });

  const toggleEvent = (type: string) =>
    setSelected((current) =>
      current.includes(type) ? current.filter((value) => value !== type) : [...current, type]
    );

  if (settings === null) {
    return (
      <SettingGroup icon={<Webhook />} title="Webhooks">
        <div className="px-5 py-4">
          <Alert variant="warning" role="status">
            <AlertDescription className="text-foreground" data-testid="webhooks-denied">
              Permission denied: managing webhooks needs the integrations settings permission.
            </AlertDescription>
          </Alert>
        </div>
      </SettingGroup>
    );
  }

  const endpoints = settings?.endpoints;
  const eventTypes = settings?.eventTypes ?? [];
  const canCreate = busy === null && url.trim().length > 0 && (allEvents || selected.length > 0);

  return (
    <SettingGroup
      icon={<Webhook />}
      title="Webhooks"
      description={
        <>
          answel sends each event to your server as an HTTPS POST, with the same objects as the API.
          Every request is signed as{" "}
          <a
            href="https://www.standardwebhooks.com"
            target="_blank"
            rel="noreferrer"
            className="text-foreground underline underline-offset-4 hover:text-primary"
          >
            Standard Webhooks
          </a>{" "}
          describes: verify the{" "}
          <code className="font-mono text-xs text-foreground">webhook-signature</code> header with
          the endpoint&apos;s secret. Failed deliveries are retried for about 45 hours.
        </>
      }
    >
      {(error || notice) && (
        <div className="space-y-2 px-5 py-4">
          {error && (
            <Alert variant="destructive">
              <AlertDescription className="text-foreground">{error}</AlertDescription>
            </Alert>
          )}
          {notice && (
            <Alert role="status">
              <AlertDescription className="text-foreground">{notice}</AlertDescription>
            </Alert>
          )}
        </div>
      )}

      {secret && (
        <div className="px-5 py-4">
          <Alert variant="warning" role="status">
            <AlertTitle className="break-all">
              Copy the signing secret of {secret.url} now. It will not be shown again.
            </AlertTitle>
            <div className="mt-3 flex items-center gap-2">
              <code
                className="flex-1 break-all rounded-lg border border-border bg-surface px-3 py-2 font-mono text-sm text-foreground"
                data-testid="new-webhook-secret"
              >
                {secret.secret}
              </code>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  void navigator.clipboard.writeText(secret.secret).then(() => setCopied(true));
                }}
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                <span>{copied ? "Copied" : "Copy"}</span>
              </Button>
            </div>
            <Button className="mt-3" size="sm" variant="outline" onClick={() => setSecret(null)}>
              Done
            </Button>
          </Alert>
        </div>
      )}

      {endpoints === undefined ? (
        <p className="px-5 py-4 text-sm text-muted-foreground">Loading...</p>
      ) : endpoints.length === 0 ? (
        <EmptyState
          icon={<Webhook />}
          title="No webhook endpoints yet."
          description="Add an endpoint below to receive events on your server."
          className="border-0"
        />
      ) : (
        <ul className="divide-y divide-border">
          {endpoints.map((endpoint) => (
            <li
              key={endpoint.id}
              className="px-5 py-4 transition-colors hover:bg-foreground/[0.02]"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className={
                        endpointDot(endpoint) === "open"
                          ? "glow-dot-open"
                          : endpointDot(endpoint) === "snoozed"
                            ? "glow-dot-snoozed"
                            : "h-1.5 w-1.5 shrink-0 rounded-full bg-muted-foreground/70"
                      }
                    />
                    <p className="break-all font-mono text-sm text-foreground">{endpoint.url}</p>
                  </div>
                  {endpoint.description && (
                    <p className="mt-0.5 text-sm text-muted-foreground">{endpoint.description}</p>
                  )}
                  <p className="mt-1 text-xs text-muted-foreground">
                    {describeEvents(endpoint.events)} · {endpointStatus(endpoint)}
                    {endpoint.previousSecretExpiresAt &&
                      ` · previous secret valid until ${formatDateTime(endpoint.previousSecretExpiresAt)}`}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy !== null}
                    onClick={() => void handleTest(endpoint)}
                  >
                    {busy === `test:${endpoint.id}` ? "Sending..." : "Send test"}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setLogFor(logFor === endpoint.id ? null : endpoint.id)}
                  >
                    {logFor === endpoint.id ? "Hide log" : "Delivery log"}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy !== null}
                    onClick={() => void handleToggle(endpoint)}
                  >
                    {endpoint.status === "enabled" ? "Disable" : "Enable"}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy !== null}
                    onClick={() => void handleRotate(endpoint)}
                  >
                    Replace secret
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy !== null}
                    aria-label={`Delete ${endpoint.url}`}
                    onClick={() => void handleDelete(endpoint)}
                  >
                    Delete
                  </Button>
                </div>
              </div>
              {logFor === endpoint.id && (
                <DeliveryLog
                  workspaceId={workspaceId}
                  endpointId={endpointId(endpoint)}
                  eventTypes={eventTypes.map((event) => event.type)}
                  busy={busy}
                  onResend={(delivery) => void handleResend(delivery)}
                />
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="space-y-3 px-5 py-4">
        <h3 className="text-sm font-medium text-foreground">New endpoint</h3>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="https://example.com/webhooks/answel"
            aria-label="Endpoint URL"
            maxLength={2048}
            className="flex-1"
          />
          <Input
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Description (optional)"
            aria-label="Description"
            maxLength={200}
            className="sm:w-56"
          />
        </div>
        <fieldset className="space-y-2">
          <legend className="label-mono mb-1 text-muted-foreground">Events</legend>
          <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
            <input
              type="radio"
              className="h-4 w-4 accent-primary"
              name="webhook-events"
              checked={allEvents}
              onChange={() => setAllEvents(true)}
            />
            All events, including future ones
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
            <input
              type="radio"
              className="h-4 w-4 accent-primary"
              name="webhook-events"
              checked={!allEvents}
              onChange={() => setAllEvents(false)}
            />
            Selected events
          </label>
          {!allEvents && (
            <div className="grid gap-1 rounded-lg border border-border bg-surface-2/40 p-3 sm:grid-cols-2">
              {eventTypes.map((event) => (
                <label
                  key={event.type}
                  className="flex cursor-pointer items-start gap-2 rounded-md p-1.5 text-sm transition-colors hover:bg-foreground/[0.03]"
                  title={event.description}
                >
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 accent-primary"
                    checked={selected.includes(event.type)}
                    onChange={() => toggleEvent(event.type)}
                  />
                  <span>
                    <span className="font-mono text-xs text-foreground">{event.type}</span>
                    <span className="block text-xs text-muted-foreground">{event.description}</span>
                  </span>
                </label>
              ))}
            </div>
          )}
        </fieldset>
        <p className="text-xs text-muted-foreground">
          HTTPS on a public address only. Up to 10 endpoints per workspace.
        </p>
        <Button onClick={() => void handleCreate()} disabled={!canCreate}>
          {busy === "create" ? "Adding..." : "Add endpoint"}
        </Button>
      </div>
    </SettingGroup>
  );
}

function DeliveryLog({
  workspaceId,
  endpointId,
  eventTypes,
  busy,
  onResend,
}: {
  workspaceId: Id<"workspaces">;
  endpointId: Id<"webhookEndpoints">;
  eventTypes: string[];
  busy: string | null;
  onResend: (delivery: WebhookDelivery) => void;
}): React.JSX.Element {
  const [status, setStatus] = useState<DeliveryStatus | "">("");
  const [eventType, setEventType] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const {
    results,
    status: pageStatus,
    loadMore,
  } = useWebhookDeliveries({
    workspaceId,
    endpointId,
    ...(status ? { status } : {}),
    ...(eventType ? { eventType } : {}),
  });

  return (
    <div className="mt-3 rounded-xl border border-border bg-surface-2/40 p-3">
      <div className="mb-3 flex flex-col gap-2 sm:flex-row">
        <NativeSelect
          aria-label="Delivery status"
          value={status}
          onChange={(event) => setStatus(event.target.value as DeliveryStatus | "")}
          wrapperClassName="sm:w-44"
        >
          <option value="">All statuses</option>
          {(Object.keys(STATUS_LABELS) as DeliveryStatus[]).map((value) => (
            <option key={value} value={value}>
              {STATUS_LABELS[value]}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label="Event type"
          value={eventType}
          onChange={(event) => setEventType(event.target.value)}
          wrapperClassName="sm:w-56"
        >
          <option value="">All events</option>
          {[...eventTypes, "webhook.test"].map((type) => (
            <option key={type} value={type}>
              {type}
            </option>
          ))}
        </NativeSelect>
      </div>
      {pageStatus === "LoadingFirstPage" ? (
        <p className="text-sm text-muted-foreground">Loading...</p>
      ) : results.length === 0 ? (
        <p className="text-sm text-muted-foreground italic">No deliveries in the last 30 days.</p>
      ) : (
        <ul className="space-y-1">
          {results.map((delivery) => {
            const last = delivery.attempts[delivery.attempts.length - 1];
            return (
              <li
                key={delivery.id}
                className="rounded-lg border border-border bg-surface p-2 text-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    className="flex flex-wrap items-center gap-3 text-left"
                    onClick={() => setOpenId(openId === delivery.id ? null : delivery.id)}
                    aria-expanded={openId === delivery.id}
                  >
                    <span className="font-mono text-xs text-foreground">{delivery.eventType}</span>
                    <Badge variant="status" dotColor={STATUS_DOTS[delivery.status]}>
                      {STATUS_LABELS[delivery.status]}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      {last?.statusCode ? `HTTP ${last.statusCode} · ` : ""}
                      {delivery.attempts.length} attempt{delivery.attempts.length === 1 ? "" : "s"}{" "}
                      · {formatDateTime(delivery.createdAt)}
                    </span>
                  </button>
                  {canResend(delivery, Date.now()) && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy !== null}
                      onClick={() => onResend(delivery)}
                    >
                      {busy === `resend:${delivery.id}` ? "Sending..." : "Resend"}
                    </Button>
                  )}
                </div>
                {openId === delivery.id && (
                  <DeliveryDetail workspaceId={workspaceId} delivery={delivery} />
                )}
              </li>
            );
          })}
        </ul>
      )}
      {pageStatus === "CanLoadMore" && (
        <Button className="mt-2" variant="outline" size="sm" onClick={() => loadMore(25)}>
          Older deliveries
        </Button>
      )}
    </div>
  );
}

function DeliveryDetail({
  workspaceId,
  delivery,
}: {
  workspaceId: Id<"workspaces">;
  delivery: WebhookDelivery;
}): React.JSX.Element {
  const detail = useWebhookDelivery({
    workspaceId,
    deliveryId: delivery.id as Id<"webhookDeliveries">,
  });
  return (
    <div className="mt-2 space-y-2 border-t border-border pt-2">
      {delivery.attempts.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          {delivery.canceledReason ? `Canceled: ${delivery.canceledReason}` : "Not attempted yet."}
        </p>
      ) : (
        <ol className="space-y-1 text-xs">
          {delivery.attempts.map((attempt, index) => (
            <li key={attempt.attemptedAt + index}>
              <span className="font-medium">#{index + 1}</span>{" "}
              {formatDateTime(attempt.attemptedAt)} ·{" "}
              {attempt.statusCode ? `HTTP ${attempt.statusCode}` : "no response"} ·{" "}
              {attempt.durationMs} ms{attempt.error ? ` · ${attempt.error}` : ""}
              {attempt.responseBody && (
                <pre className="mt-1 max-h-24 overflow-auto whitespace-pre-wrap break-all rounded-md border border-border bg-surface-2/60 p-2 font-mono text-foreground">
                  {attempt.responseBody}
                </pre>
              )}
            </li>
          ))}
        </ol>
      )}
      {delivery.nextAttemptAt && (
        <p className="text-xs text-muted-foreground">
          Next attempt {formatDateTime(delivery.nextAttemptAt)}
        </p>
      )}
      <p className="text-xs font-medium">Sent body</p>
      {detail === undefined ? (
        <p className="text-xs text-muted-foreground">Loading...</p>
      ) : detail?.body ? (
        <pre className="max-h-64 overflow-auto rounded-md border border-border bg-surface-2/60 p-2 font-mono text-xs text-foreground">
          {detail.body}
        </pre>
      ) : (
        <p className="text-xs text-muted-foreground">The event is older than 30 days.</p>
      )}
    </div>
  );
}
