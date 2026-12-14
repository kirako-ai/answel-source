import { Doc, Id } from "./_generated/dataModel";
import { QueryCtx } from "./_generated/server";
import { createError } from "./utils/errors";

export type TriggerType =
  | "immediate"
  | "page_visit"
  | "time_on_page"
  | "scroll_depth"
  | "event"
  | "exit_intent";

export type TriggerConfig = {
  type: TriggerType;
  pageUrl?: string;
  pageUrlMatch?: "exact" | "contains" | "regex";
  delaySeconds?: number;
  scrollPercent?: number;
  eventName?: string;
  eventProperties?: Record<string, unknown>;
};

export type TriggerContext = {
  currentUrl?: string;
  timeOnPageSeconds?: number;
  scrollPercent?: number;
  firedEventName?: string;
  firedEventProperties?: Record<string, unknown>;
  isExitIntent?: boolean;
};

export type ConditionOperator =
  | "equals"
  | "not_equals"
  | "contains"
  | "not_contains"
  | "starts_with"
  | "ends_with"
  | "greater_than"
  | "less_than"
  | "greater_than_or_equals"
  | "less_than_or_equals"
  | "is_set"
  | "is_not_set";

export type PropertyReference = {
  source: "system" | "custom" | "event";
  key: string;
  eventFilter?: {
    name: string;
    countOperator?: "at_least" | "at_most" | "exactly";
    count?: number;
    withinDays?: number;
  };
};

export type AudienceCondition = {
  type: "condition";
  property: PropertyReference;
  operator: ConditionOperator;
  value?: string | number | boolean;
};

export type AudienceGroup = {
  type: "group";
  operator: "and" | "or";
  conditions: AudienceRule[];
};

export type AudienceRule = AudienceGroup | AudienceCondition;

export type BoundedEventCount = {
  /** Exact event count when `exact` is true; otherwise a lower bound (`actual >= count`). */
  count: number;
  exact: boolean;
};

export interface EvaluationContext {
  visitor: Doc<"visitors">;
  eventCounts: Map<string, BoundedEventCount>;
}

type EventCountFilter = NonNullable<PropertyReference["eventFilter"]>;

type EventCountPlan =
  | { kind: "constant"; matches: boolean }
  | { kind: "bounded"; limit: number; evaluate: (count: number) => boolean };

/**
 * Computes the smallest number of matching events we need to read to decide an event-count rule
 * with the exact same semantics as counting every event:
 * - `at_least N` (default): `actual >= N`, so reading at most `ceil(N)` decides it;
 * - `at_most N`: `actual <= N`, so reading at most `floor(N) + 1` decides it;
 * - `exactly N`: `actual === N`, so reading at most `N + 1` decides it.
 * Degenerate thresholds (`<= 0`, negative, fractional for `exactly`, `NaN`, `±Infinity`) are
 * decided without querying the database.
 */
function planEventCountCheck(eventFilter: EventCountFilter): EventCountPlan {
  const targetCount = eventFilter.count ?? 1;

  switch (eventFilter.countOperator) {
    case "at_most": {
      if (Number.isNaN(targetCount) || targetCount < 0) {
        return { kind: "constant", matches: false };
      }
      if (!Number.isFinite(targetCount) || targetCount >= Number.MAX_SAFE_INTEGER) {
        return { kind: "constant", matches: true };
      }
      const maxAllowed = Math.floor(targetCount);
      return {
        kind: "bounded",
        limit: maxAllowed + 1,
        evaluate: (count) => count <= maxAllowed,
      };
    }

    case "exactly": {
      if (
        !Number.isInteger(targetCount) ||
        targetCount < 0 ||
        targetCount >= Number.MAX_SAFE_INTEGER
      ) {
        return { kind: "constant", matches: false };
      }
      return {
        kind: "bounded",
        limit: targetCount + 1,
        evaluate: (count) => count === targetCount,
      };
    }

    case "at_least":
    default: {
      if (Number.isNaN(targetCount) || targetCount === Infinity) {
        return { kind: "constant", matches: false };
      }
      if (targetCount <= 0) {
        return { kind: "constant", matches: true };
      }
      const minRequired = Math.ceil(targetCount);
      if (minRequired > Number.MAX_SAFE_INTEGER) {
        return { kind: "constant", matches: false };
      }
      return {
        kind: "bounded",
        limit: minRequired,
        evaluate: (count) => count >= minRequired,
      };
    }
  }
}

function eventCacheKey(eventName: string, withinDays: number | undefined): string {
  const normalizedWindow =
    withinDays === undefined || withinDays === Infinity ? "all" : String(withinDays);
  return JSON.stringify([eventName, normalizedWindow]);
}

async function getBoundedEventCount(
  ctx: QueryCtx,
  visitorId: Id<"visitors">,
  eventName: string,
  limit: number,
  withinDays?: number
): Promise<BoundedEventCount> {
  if (withinDays !== undefined) {
    if (Number.isNaN(withinDays) || withinDays === -Infinity) {
      return { count: 0, exact: true };
    }
    if (Number.isFinite(withinDays)) {
      const cutoff = Date.now() - withinDays * 24 * 60 * 60 * 1000;
      const events = await ctx.db
        .query("events")
        .withIndex("by_visitor_name_timestamp", (q) =>
          q.eq("visitorId", visitorId).eq("name", eventName).gte("timestamp", cutoff)
        )
        .take(limit);
      return { count: events.length, exact: events.length < limit };
    }
    // withinDays === Infinity: cutoff is -Infinity, so every finite timestamp matches.
  }

  const events = await ctx.db
    .query("events")
    .withIndex("by_visitor_name_timestamp", (q) =>
      q.eq("visitorId", visitorId).eq("name", eventName)
    )
    .take(limit);
  return { count: events.length, exact: events.length < limit };
}

function getSystemPropertyValue(visitor: Doc<"visitors">, key: string): unknown {
  switch (key) {
    case "email":
      return visitor.email;
    case "name":
      return visitor.name;
    case "firstSeenAt":
      return visitor.firstSeenAt;
    case "lastSeenAt":
      return visitor.lastSeenAt;
    case "device":
      return visitor.device?.deviceType;
    case "browser":
      return visitor.device?.browser;
    case "os":
      return visitor.device?.os;
    case "referrer":
      return visitor.referrer;
    case "country":
      return visitor.location?.country;
    case "countryCode":
      return visitor.location?.countryCode;
    case "city":
      return visitor.location?.city;
    case "region":
      return visitor.location?.region;
    case "externalUserId":
      return visitor.externalUserId;
    default:
      return undefined;
  }
}

function getCustomAttributeValue(visitor: Doc<"visitors">, key: string): unknown {
  const attrs = visitor.customAttributes as Record<string, unknown> | undefined;
  return attrs?.[key];
}

/**
 * A number to compare: a number, a numeric string ("42") or a date string ("2026-12-01"). The rule
 * editors save every value as text, so "greater than 3" must still compare with the number 3.
 */
function toComparableNumber(value: unknown): number | undefined {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : undefined;
  }
  if (typeof value !== "string" || value.trim() === "") {
    return undefined;
  }
  const asNumber = Number(value);
  if (Number.isFinite(asNumber)) {
    return asNumber;
  }
  const asDate = Date.parse(value);
  return Number.isFinite(asDate) ? asDate : undefined;
}

function isPrimitive(value: unknown): value is string | number | boolean {
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean";
}

/** Same value, or the same text when the editor saved "9" or "true" for a number or a boolean. */
function valuesEqual(actualValue: unknown, expectedValue: unknown): boolean {
  if (actualValue === expectedValue) {
    return true;
  }
  if (isPrimitive(actualValue) && isPrimitive(expectedValue)) {
    return (
      typeof actualValue !== typeof expectedValue && String(actualValue) === String(expectedValue)
    );
  }
  return false;
}

function compareNumbers(
  actualValue: unknown,
  expectedValue: unknown,
  compare: (actual: number, expected: number) => boolean
): boolean {
  const actual = toComparableNumber(actualValue);
  const expected = toComparableNumber(expectedValue);
  return actual !== undefined && expected !== undefined && compare(actual, expected);
}

/** Compares one value with the operators of the audience rule builder. */
export function evaluateOperator(
  operator: ConditionOperator,
  actualValue: unknown,
  expectedValue: unknown
): boolean {
  switch (operator) {
    case "is_set":
      return actualValue !== undefined && actualValue !== null && actualValue !== "";

    case "is_not_set":
      return actualValue === undefined || actualValue === null || actualValue === "";

    case "equals":
      return valuesEqual(actualValue, expectedValue);

    case "not_equals":
      return !valuesEqual(actualValue, expectedValue);

    case "contains":
      if (typeof actualValue === "string" && typeof expectedValue === "string") {
        return actualValue.toLowerCase().includes(expectedValue.toLowerCase());
      }
      return false;

    case "not_contains":
      if (typeof actualValue === "string" && typeof expectedValue === "string") {
        return !actualValue.toLowerCase().includes(expectedValue.toLowerCase());
      }
      return true;

    case "starts_with":
      if (typeof actualValue === "string" && typeof expectedValue === "string") {
        return actualValue.toLowerCase().startsWith(expectedValue.toLowerCase());
      }
      return false;

    case "ends_with":
      if (typeof actualValue === "string" && typeof expectedValue === "string") {
        return actualValue.toLowerCase().endsWith(expectedValue.toLowerCase());
      }
      return false;

    case "greater_than":
      return compareNumbers(actualValue, expectedValue, (a, b) => a > b);

    case "less_than":
      return compareNumbers(actualValue, expectedValue, (a, b) => a < b);

    case "greater_than_or_equals":
      return compareNumbers(actualValue, expectedValue, (a, b) => a >= b);

    case "less_than_or_equals":
      return compareNumbers(actualValue, expectedValue, (a, b) => a <= b);

    default:
      return false;
  }
}

export const CONDITION_OPERATORS: readonly ConditionOperator[] = [
  "equals",
  "not_equals",
  "contains",
  "not_contains",
  "starts_with",
  "ends_with",
  "greater_than",
  "less_than",
  "greater_than_or_equals",
  "less_than_or_equals",
  "is_set",
  "is_not_set",
];

export function isConditionOperator(value: unknown): value is ConditionOperator {
  return CONDITION_OPERATORS.includes(value as ConditionOperator);
}

async function evaluateCondition(
  ctx: QueryCtx,
  condition: AudienceCondition,
  evalContext: EvaluationContext
): Promise<boolean> {
  const { property, operator, value } = condition;
  const { visitor } = evalContext;

  if (property.source === "event") {
    const eventFilter = property.eventFilter;
    if (!eventFilter) {
      return false;
    }

    const plan = planEventCountCheck(eventFilter);
    if (plan.kind === "constant") {
      return plan.matches;
    }

    const cacheKey = eventCacheKey(eventFilter.name, eventFilter.withinDays);
    let cached = evalContext.eventCounts.get(cacheKey);

    // Re-query only when we do not yet know the exact count and our proven lower bound is still
    // below the threshold needed to decide this rule.
    if (!cached || (!cached.exact && cached.count < plan.limit)) {
      cached = await getBoundedEventCount(
        ctx,
        visitor._id,
        eventFilter.name,
        plan.limit,
        eventFilter.withinDays
      );
      evalContext.eventCounts.set(cacheKey, cached);
    }

    return plan.evaluate(cached.count);
  }

  let actualValue: unknown;

  if (property.source === "system") {
    actualValue = getSystemPropertyValue(visitor, property.key);
  } else if (property.source === "custom") {
    actualValue = getCustomAttributeValue(visitor, property.key);
  } else {
    return false;
  }

  return evaluateOperator(operator, actualValue, value);
}

async function evaluateGroup(
  ctx: QueryCtx,
  group: AudienceGroup,
  evalContext: EvaluationContext
): Promise<boolean> {
  const { operator, conditions } = group;

  if (conditions.length === 0) {
    return true;
  }

  if (operator === "and") {
    for (const condition of conditions) {
      const result = await evaluateRuleInternal(ctx, condition, evalContext);
      if (!result) {
        return false;
      }
    }
    return true;
  } else {
    for (const condition of conditions) {
      const result = await evaluateRuleInternal(ctx, condition, evalContext);
      if (result) {
        return true;
      }
    }
    return false;
  }
}

async function evaluateRuleInternal(
  ctx: QueryCtx,
  rule: AudienceRule,
  evalContext: EvaluationContext
): Promise<boolean> {
  if (rule.type === "group") {
    return evaluateGroup(ctx, rule, evalContext);
  } else {
    return evaluateCondition(ctx, rule, evalContext);
  }
}

/**
 * The single audience check for every message type (tours, surveys, checklists, in-app messages,
 * carousels, tooltips, campaigns, series, articles). It takes what the message stores: nothing
 * (everyone matches), inline rules, or a reference to a segment of the same workspace. A segment
 * that no longer exists, belongs to another workspace, or rules that cannot be read match nobody:
 * a broken audience must never widen to every visitor.
 */
export async function evaluateRule(
  ctx: QueryCtx,
  rulesOrSegmentRef: unknown,
  visitor: Doc<"visitors">
): Promise<boolean> {
  const matches = await prepareAudience(ctx, rulesOrSegmentRef, visitor.workspaceId);
  return matches(visitor);
}

function usesEventQuery(rule: AudienceRule): boolean {
  if (rule.type === "condition") {
    return rule.property.source === "event";
  }
  return rule.conditions.some(usesEventQuery);
}

/**
 * Orders in-memory conditions (system/custom attributes) ahead of event-count conditions in each
 * group so AND/OR short-circuiting skips database reads whenever the visitor is already decided.
 */
function orderRuleForEvaluation(rule: AudienceRule): AudienceRule {
  if (rule.type !== "group") {
    return rule;
  }
  const ordered = rule.conditions.map(orderRuleForEvaluation);
  const inMemory: AudienceRule[] = [];
  const withEvents: AudienceRule[] = [];
  for (const child of ordered) {
    if (usesEventQuery(child)) {
      withEvents.push(child);
    } else {
      inMemory.push(child);
    }
  }
  return { ...rule, conditions: [...inMemory, ...withEvents] };
}

/**
 * `evaluateRule` for many visitors of one workspace (campaign audiences): the segment is read and
 * the rules are checked once, then each visitor is evaluated against them. Same result as calling
 * `evaluateRule` for each visitor.
 */
export async function prepareAudience(
  ctx: QueryCtx,
  rulesOrSegmentRef: unknown,
  workspaceId: Id<"workspaces">
): Promise<(visitor: Doc<"visitors">) => Promise<boolean>> {
  if (rulesOrSegmentRef === undefined || rulesOrSegmentRef === null) {
    return async () => true;
  }

  const rule = await resolveSegmentRules(ctx, rulesOrSegmentRef, workspaceId);
  if (!rule) {
    return async () => false;
  }

  const orderedRule = orderRuleForEvaluation(rule);

  return async (visitor) =>
    visitor.workspaceId === workspaceId &&
    (await evaluateRuleInternal(ctx, orderedRule, { visitor, eventCounts: new Map() }));
}

export async function countMatchingVisitors(
  ctx: QueryCtx,
  workspaceId: Id<"workspaces">,
  rulesOrSegmentRef: unknown
): Promise<{ total: number; matching: number }> {
  const visitors = await ctx.db
    .query("visitors")
    .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
    .collect();

  if (rulesOrSegmentRef === undefined || rulesOrSegmentRef === null) {
    return { total: visitors.length, matching: visitors.length };
  }

  const matchesAudience = await prepareAudience(ctx, rulesOrSegmentRef, workspaceId);
  let matching = 0;
  for (const visitor of visitors) {
    if (await matchesAudience(visitor)) {
      matching++;
    }
  }

  return { total: visitors.length, matching };
}

export function validateAudienceRule(rule: unknown): rule is AudienceRule {
  if (!rule || typeof rule !== "object") {
    return false;
  }

  const r = rule as Record<string, unknown>;

  if (r.type === "group") {
    if (r.operator !== "and" && r.operator !== "or") {
      return false;
    }
    if (!Array.isArray(r.conditions)) {
      return false;
    }
    return r.conditions.every(validateAudienceRule);
  }

  if (r.type === "condition") {
    if (!r.property || typeof r.property !== "object") {
      return false;
    }
    const prop = r.property as Record<string, unknown>;
    if (!["system", "custom", "event"].includes(prop.source as string)) {
      return false;
    }
    if (typeof prop.key !== "string") {
      return false;
    }
    if (!isConditionOperator(r.operator)) {
      return false;
    }
    return true;
  }

  return false;
}

function matchUrl(
  url: string,
  pattern: string,
  matchType: "exact" | "contains" | "regex"
): boolean {
  switch (matchType) {
    case "exact":
      return url === pattern;
    case "contains":
      return url.includes(pattern);
    case "regex":
      try {
        return new RegExp(pattern).test(url);
      } catch {
        return false;
      }
    default:
      return false;
  }
}

export function evaluateTrigger(
  trigger: TriggerConfig | undefined | null,
  context: TriggerContext
): boolean {
  if (!trigger) {
    return true;
  }

  switch (trigger.type) {
    case "immediate":
      return true;

    case "page_visit":
      if (!trigger.pageUrl || !context.currentUrl) {
        return false;
      }
      return matchUrl(context.currentUrl, trigger.pageUrl, trigger.pageUrlMatch ?? "contains");

    case "time_on_page":
      if (trigger.delaySeconds === undefined || context.timeOnPageSeconds === undefined) {
        return false;
      }
      return context.timeOnPageSeconds >= trigger.delaySeconds;

    case "scroll_depth":
      if (trigger.scrollPercent === undefined || context.scrollPercent === undefined) {
        return false;
      }
      return context.scrollPercent >= trigger.scrollPercent;

    case "event":
      if (!trigger.eventName || !context.firedEventName) {
        return false;
      }
      if (trigger.eventName !== context.firedEventName) {
        return false;
      }
      if (trigger.eventProperties && context.firedEventProperties) {
        for (const [key, value] of Object.entries(trigger.eventProperties)) {
          if (context.firedEventProperties[key] !== value) {
            return false;
          }
        }
      }
      return true;

    case "exit_intent":
      return context.isExitIntent === true;

    default:
      return false;
  }
}

export function isSegmentReference(value: unknown): value is { segmentId: Id<"segments"> } {
  return (
    !!value &&
    typeof value === "object" &&
    typeof (value as Record<string, unknown>).segmentId === "string"
  );
}

/** Inline rules or a segment reference, as message editors save them. */
export function validateAudienceRuleOrSegment(value: unknown): boolean {
  return isSegmentReference(value) || validateAudienceRule(value);
}

/**
 * Checks an audience sent by an editor: inline rules, or a segment of the same workspace. Null and
 * undefined pass (no targeting).
 */
export async function assertValidAudience(
  ctx: QueryCtx,
  value: unknown,
  workspaceId: Id<"workspaces">
): Promise<void> {
  if (value === undefined || value === null) {
    return;
  }
  if (isSegmentReference(value)) {
    const segmentId = ctx.db.normalizeId("segments", value.segmentId);
    const segment = segmentId ? await ctx.db.get(segmentId) : null;
    if (!segment || segment.workspaceId !== workspaceId) {
      throw createError("INVALID_INPUT", "Segment not found in workspace");
    }
    return;
  }
  if (!validateAudienceRule(value)) {
    throw createError("INVALID_INPUT", "Invalid audience rules");
  }
}

/**
 * Turns what a message stores into rules to evaluate. Null when the rules cannot be used: unknown
 * shape, missing segment, or a segment of another workspace.
 */
export async function resolveSegmentRules(
  ctx: QueryCtx,
  audienceRulesOrSegmentRef: unknown,
  workspaceId: Id<"workspaces">
): Promise<AudienceRule | null> {
  if (isSegmentReference(audienceRulesOrSegmentRef)) {
    const segmentId = ctx.db.normalizeId("segments", audienceRulesOrSegmentRef.segmentId);
    const segment = segmentId ? await ctx.db.get(segmentId) : null;
    if (!segment || segment.workspaceId !== workspaceId) {
      return null;
    }
    return validateAudienceRule(segment.audienceRules) ? segment.audienceRules : null;
  }

  if (validateAudienceRule(audienceRulesOrSegmentRef)) {
    return audienceRulesOrSegmentRef;
  }

  return null;
}
