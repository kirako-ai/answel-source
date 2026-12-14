// Every route of the public API v1 (#33), and how a request finds its route.

import type { ApiRoute, HttpMethod } from "../route";
import { contactRoutes } from "./contacts";
import { conversationRoutes } from "./conversations";
import { helpCenterRoutes } from "./helpCenter";
import { outboundRoutes } from "./outbound";
import { tagRoutes } from "./tags";
import { ticketRoutes } from "./tickets";
import { webhookRoutes } from "./webhooks";
import { workspaceRoutes } from "./workspace";

export const API_ROUTES: ApiRoute[] = [
  ...workspaceRoutes,
  ...contactRoutes,
  ...conversationRoutes,
  ...ticketRoutes,
  ...helpCenterRoutes,
  ...tagRoutes,
  ...outboundRoutes,
  ...webhookRoutes,
];

const BY_OPERATION = new Map(API_ROUTES.map((route) => [route.operationId, route]));

export function getRoute(operationId: string): ApiRoute | undefined {
  return BY_OPERATION.get(operationId);
}

type CompiledRoute = { route: ApiRoute; segments: string[]; literals: number };

// Routes with more literal segments first: /v1/contacts/search before /v1/contacts/{contactId}
const COMPILED: CompiledRoute[] = API_ROUTES.map((route) => {
  const segments = route.path.split("/").filter(Boolean);
  return { route, segments, literals: segments.filter((s) => !s.startsWith("{")).length };
}).sort((left, right) => right.literals - left.literals);

function matchSegments(template: string[], actual: string[]): Record<string, string> | null {
  if (template.length !== actual.length) {
    return null;
  }
  const params: Record<string, string> = {};
  for (let index = 0; index < template.length; index += 1) {
    const expected = template[index];
    if (expected.startsWith("{")) {
      let value: string;
      try {
        value = decodeURIComponent(actual[index]);
      } catch {
        return null;
      }
      params[expected.slice(1, -1)] = value;
    } else if (expected !== actual[index]) {
      return null;
    }
  }
  return params;
}

export type RouteMatch =
  | { kind: "found"; route: ApiRoute; params: Record<string, string> }
  | { kind: "method_not_allowed"; allowed: HttpMethod[] }
  | { kind: "not_found" };

export function matchRoute(method: string, pathname: string): RouteMatch {
  const actual = pathname.split("/").filter(Boolean);
  const allowed: HttpMethod[] = [];
  for (const compiled of COMPILED) {
    const params = matchSegments(compiled.segments, actual);
    if (!params) {
      continue;
    }
    if (compiled.route.method === method) {
      return { kind: "found", route: compiled.route, params };
    }
    if (!allowed.includes(compiled.route.method)) {
      allowed.push(compiled.route.method);
    }
  }
  return allowed.length > 0 ? { kind: "method_not_allowed", allowed } : { kind: "not_found" };
}
