import type { AudienceCondition, AudienceGroup, AudienceNestedGroup } from "@answel/types";
import type { AudienceRule } from "@/components/AudienceRuleBuilder";

/**
 * Entry triggers of a series, as the backend matches them (`series/runtimeEnrollment.ts`):
 * a custom event, an automatic event, a custom attribute change or a contact field change.
 */
export type SeriesTriggerSource =
  | "event"
  | "auto_event"
  | "visitor_attribute_changed"
  | "visitor_state_changed";

export interface SeriesEntryTrigger {
  source: SeriesTriggerSource;
  eventName?: string;
  attributeKey?: string;
  fromValue?: string;
  toValue?: string;
}

/** One trigger row of the editor. Empty strings mean "any". */
export interface TriggerDraft {
  id: string;
  source: SeriesTriggerSource;
  eventName: string;
  attributeKey: string;
  fromValue: string;
  toValue: string;
}

export const MAX_ENTRY_TRIGGERS = 20;
export const MAX_TRIGGER_TEXT_LENGTH = 200;

export const TRIGGER_SOURCE_OPTIONS: { value: SeriesTriggerSource; label: string }[] = [
  { value: "event", label: "Custom event is tracked" },
  { value: "auto_event", label: "Automatic event happens" },
  { value: "visitor_attribute_changed", label: "Custom attribute changes" },
  { value: "visitor_state_changed", label: "Contact field changes" },
];

/** Sent by the widget (web) and the mobile SDKs. */
export const AUTO_EVENT_OPTIONS: { value: string; label: string }[] = [
  { value: "page_view", label: "Page view (web)" },
  { value: "screen_view", label: "Screen view (mobile)" },
  { value: "session_start", label: "Session start" },
  { value: "session_end", label: "Session end" },
];

/** Contact fields whose change is tracked (`collectStateChanges`). */
export const CONTACT_FIELD_OPTIONS: { value: string; label: string }[] = [
  { value: "email", label: "Email" },
  { value: "name", label: "Name" },
  { value: "externalUserId", label: "User ID" },
];

const AUTO_EVENT_NAMES = new Set(AUTO_EVENT_OPTIONS.map((option) => option.value));

let draftCounter = 0;
function nextDraftId(): string {
  draftCounter += 1;
  return `trigger-${draftCounter}`;
}

export function createTriggerDraft(source: SeriesTriggerSource = "event"): TriggerDraft {
  return {
    id: nextDraftId(),
    source,
    eventName: "",
    attributeKey: source === "visitor_state_changed" ? "email" : "",
    fromValue: "",
    toValue: "",
  };
}

/** Changing the kind of trigger keeps nothing that the new kind cannot use. */
export function changeTriggerSource(
  draft: TriggerDraft,
  source: SeriesTriggerSource
): TriggerDraft {
  return { ...createTriggerDraft(source), id: draft.id };
}

export function toTriggerDrafts(triggers: SeriesEntryTrigger[] | undefined): TriggerDraft[] {
  return (triggers ?? []).map((trigger) => ({
    id: nextDraftId(),
    source: trigger.source,
    eventName: trigger.eventName ?? "",
    attributeKey: trigger.attributeKey ?? "",
    fromValue: trigger.fromValue ?? "",
    toValue: trigger.toValue ?? "",
  }));
}

function isAttributeSource(source: SeriesTriggerSource): boolean {
  return source === "visitor_attribute_changed" || source === "visitor_state_changed";
}

/** What the backend stores: trimmed texts, empty fields left out. */
export function toEntryTriggers(drafts: TriggerDraft[]): SeriesEntryTrigger[] {
  return drafts.map((draft) => {
    if (!isAttributeSource(draft.source)) {
      const eventName = draft.eventName.trim();
      return { source: draft.source, ...(eventName && { eventName }) };
    }
    const fromValue = draft.fromValue.trim();
    const toValue = draft.toValue.trim();
    return {
      source: draft.source,
      attributeKey: draft.attributeKey.trim(),
      ...(fromValue && { fromValue }),
      ...(toValue && { toValue }),
    };
  });
}

function triggerKey(trigger: SeriesEntryTrigger): string {
  return [
    trigger.source,
    trigger.eventName ?? "",
    trigger.attributeKey ?? "",
    trigger.fromValue ?? "",
    trigger.toValue ?? "",
  ].join("|");
}

/** Errors by draft id. Empty when the triggers can be saved. */
export function validateTriggerDrafts(drafts: TriggerDraft[]): Record<string, string> {
  const errors: Record<string, string> = {};
  const seen = new Map<string, number>();

  drafts.forEach((draft, index) => {
    const trigger = toEntryTriggers([draft])[0];
    const texts = [draft.eventName, draft.attributeKey, draft.fromValue, draft.toValue];

    if (texts.some((text) => text.trim().length > MAX_TRIGGER_TEXT_LENGTH)) {
      errors[draft.id] = `Keep each field under ${MAX_TRIGGER_TEXT_LENGTH} characters.`;
    } else if (
      draft.source === "auto_event" &&
      trigger.eventName &&
      !AUTO_EVENT_NAMES.has(trigger.eventName)
    ) {
      errors[draft.id] = "Choose an automatic event from the list.";
    } else if (draft.source === "visitor_attribute_changed" && !trigger.attributeKey) {
      errors[draft.id] = "Enter the custom attribute that must change.";
    } else if (
      draft.source === "visitor_state_changed" &&
      !CONTACT_FIELD_OPTIONS.some((option) => option.value === trigger.attributeKey)
    ) {
      errors[draft.id] = "Choose the contact field that must change.";
    } else if (trigger.fromValue && trigger.fromValue === trigger.toValue) {
      errors[draft.id] = "The old and new values are the same, so this change never happens.";
    } else {
      const key = triggerKey(trigger);
      const first = seen.get(key);
      if (first !== undefined) {
        errors[draft.id] = `Same trigger as trigger ${first + 1}.`;
      } else {
        seen.set(key, index);
      }
    }
  });

  return errors;
}

/** A short sentence for a trigger, used under the trigger list. */
export function describeTrigger(trigger: SeriesEntryTrigger): string {
  switch (trigger.source) {
    case "event":
      return trigger.eventName
        ? `the event "${trigger.eventName}" is tracked`
        : "any custom event is tracked";
    case "auto_event": {
      const label = AUTO_EVENT_OPTIONS.find((option) => option.value === trigger.eventName)?.label;
      return label ? `${label.toLowerCase()} happens` : "any automatic event happens";
    }
    default: {
      const field =
        trigger.source === "visitor_state_changed"
          ? (CONTACT_FIELD_OPTIONS.find((option) => option.value === trigger.attributeKey)?.label ??
            trigger.attributeKey ??
            "")
          : `"${trigger.attributeKey ?? ""}"`;
      const from = trigger.fromValue ? ` from "${trigger.fromValue}"` : "";
      const to = trigger.toValue ? ` to "${trigger.toValue}"` : "";
      return `${field} changes${from}${to}`;
    }
  }
}

/**
 * The rule builder edits groups only: a single condition saved earlier is shown as a group of one.
 */
export function toBuilderRule(value: unknown): AudienceRule | null {
  if (!value || typeof value !== "object") {
    return null;
  }
  const rule = value as AudienceRule;
  if ("type" in rule && rule.type === "condition") {
    return { type: "group", operator: "and", conditions: [rule] };
  }
  return rule;
}

const OPERATORS_WITHOUT_VALUE = new Set(["is_set", "is_not_set"]);

function conditionProblem(condition: AudienceCondition): string | null {
  const { property } = condition;
  if (property.source === "custom" && !property.key.trim()) {
    return "a custom attribute condition has no attribute name";
  }
  if (property.source === "event") {
    return property.eventFilter?.name?.trim() ? null : "an event condition has no event selected";
  }
  if (
    !OPERATORS_WITHOUT_VALUE.has(condition.operator) &&
    (condition.value === undefined || String(condition.value).trim() === "")
  ) {
    return "a condition has no value";
  }
  return null;
}

/** Messages for conditions that cannot match as the user expects ("Entry rules: ..."). */
export function describeRuleProblems(rule: AudienceRule | null, label: string): string[] {
  if (!rule || !("type" in rule)) {
    return [];
  }
  const problems = new Set<string>();
  const visit = (node: AudienceCondition | AudienceGroup | AudienceNestedGroup) => {
    if (node.type === "group") {
      if (node.conditions.length === 0) {
        problems.add("a group has no condition");
      }
      node.conditions.forEach(visit);
      return;
    }
    const problem = conditionProblem(node);
    if (problem) {
      problems.add(problem);
    }
  };
  visit(rule);
  return [...problems].map((problem) => `${label}: ${problem}.`);
}
