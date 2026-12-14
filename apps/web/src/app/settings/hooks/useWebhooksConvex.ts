"use client";

import type { Id } from "@answel/convex/dataModel";
import {
  useWebAction,
  useWebMutation,
  useWebPaginatedQuery,
  useWebQuery,
  webActionRef,
  webMutationRef,
  webQueryRef,
  type WebPage,
} from "@/lib/convex/hooks";

export type WebhookEndpoint = {
  object: "webhook_endpoint";
  id: string;
  url: string;
  description: string | null;
  events: string[];
  status: "enabled" | "disabled";
  disabledReason: "manual" | "failing" | null;
  disabledAt: string | null;
  failingSince: string | null;
  previousSecretExpiresAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type WebhookSettings = {
  endpoints: WebhookEndpoint[];
  eventTypes: Array<{ type: string; description: string }>;
};

export type DeliveryStatus = "pending" | "succeeded" | "failed" | "canceled";

export type WebhookDelivery = {
  object: "webhook_delivery";
  id: string;
  endpointId: string;
  eventId: string;
  eventType: string;
  status: DeliveryStatus;
  attempts: Array<{
    attemptedAt: string;
    statusCode: number | null;
    durationMs: number;
    error: string | null;
    responseBody: string | null;
  }>;
  nextAttemptAt: string | null;
  canceledReason: string | null;
  manual: boolean;
  createdAt: string;
  updatedAt: string;
};

type WorkspaceArgs = { workspaceId: Id<"workspaces"> };
type EndpointArgs = WorkspaceArgs & { endpointId: Id<"webhookEndpoints"> };
type DeliveryArgs = WorkspaceArgs & { deliveryId: Id<"webhookDeliveries"> };
type DeliveryFilter = EndpointArgs & { status?: DeliveryStatus; eventType?: string };

// null when the member lacks settings.integrations
const LIST_REF = webQueryRef<WorkspaceArgs, WebhookSettings | null>("webhooks/endpoints:list");
const CREATE_REF = webActionRef<
  WorkspaceArgs & { url: string; description?: string; events: string[] },
  { endpoint: WebhookEndpoint; secret: string }
>("webhooks/endpoints:create");
const UPDATE_REF = webMutationRef<
  EndpointArgs & { url?: string; description?: string; events?: string[]; enabled?: boolean },
  WebhookEndpoint
>("webhooks/endpoints:update");
const REMOVE_REF = webMutationRef<EndpointArgs, null>("webhooks/endpoints:remove");
const ROTATE_REF = webActionRef<EndpointArgs, { secret: string }>(
  "webhooks/endpoints:rotateSecret"
);
const SEND_TEST_REF = webMutationRef<EndpointArgs, Id<"webhookEvents">>(
  "webhooks/endpoints:sendTest"
);
const LIST_DELIVERIES_REF = webQueryRef<
  DeliveryFilter & { paginationOpts: { numItems: number; cursor: string | null } },
  WebPage<WebhookDelivery>
>("webhooks/endpoints:listDeliveries");
const GET_DELIVERY_REF = webQueryRef<
  DeliveryArgs,
  { delivery: WebhookDelivery; body: string | null } | null
>("webhooks/endpoints:getDelivery");
const RESEND_REF = webMutationRef<DeliveryArgs, WebhookDelivery>(
  "webhooks/endpoints:resendDelivery"
);

/** Webhook endpoints of a workspace (#34). */
export function useWebhooksConvex(workspaceId: Id<"workspaces">) {
  return {
    settings: useWebQuery(LIST_REF, { workspaceId }),
    createEndpoint: useWebAction(CREATE_REF),
    updateEndpoint: useWebMutation(UPDATE_REF),
    removeEndpoint: useWebMutation(REMOVE_REF),
    rotateSecret: useWebAction(ROTATE_REF),
    sendTest: useWebMutation(SEND_TEST_REF),
    resendDelivery: useWebMutation(RESEND_REF),
  };
}

/** The delivery log of an endpoint, newest first. */
export function useWebhookDeliveries(filter: DeliveryFilter | null) {
  return useWebPaginatedQuery(LIST_DELIVERIES_REF, filter ?? "skip", { initialNumItems: 25 });
}

/** One delivery, with the body that was sent. */
export function useWebhookDelivery(args: DeliveryArgs | null) {
  return useWebQuery(GET_DELIVERY_REF, args ?? "skip");
}
