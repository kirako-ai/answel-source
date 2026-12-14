import type { Id } from "@answel/convex/dataModel";
import type { AudienceRule } from "@/components/AudienceRuleBuilder";

/** Operators of an attribute task, the same as in the audience rules. */
export const ATTRIBUTE_OPERATORS = [
  { value: "is_set", label: "Is set" },
  { value: "equals", label: "Equals" },
  { value: "not_equals", label: "Does not equal" },
  { value: "contains", label: "Contains" },
  { value: "greater_than", label: "Greater than" },
  { value: "greater_than_or_equals", label: "Greater than or equals" },
  { value: "less_than", label: "Less than" },
  { value: "less_than_or_equals", label: "Less than or equals" },
] as const;

export function attributeOperatorNeedsValue(operator: string | undefined): boolean {
  return Boolean(operator) && operator !== "is_set" && operator !== "is_not_set";
}

export type ChecklistStatus = "draft" | "active" | "archived";

type JsonPrimitive = string | number | boolean | null;
type JsonObject = Record<string, JsonPrimitive>;
export type JsonValue = JsonPrimitive | JsonPrimitive[] | JsonObject;

export interface ChecklistTask {
  id: string;
  title: string;
  description?: string;
  action?: {
    type: "tour" | "url" | "event";
    tourId?: Id<"tours">;
    url?: string;
    eventName?: string;
  };
  completionType: "manual" | "auto_event" | "auto_attribute";
  completionEvent?: string;
  completionAttribute?: {
    key: string;
    operator: string;
    value?: JsonValue;
  };
}

export type ChecklistListItem = {
  _id: Id<"checklists">;
  name: string;
  description?: string;
  tasks: ChecklistTask[];
  status: ChecklistStatus;
  createdAt: number;
};

export type ChecklistDetailRecord = {
  _id: Id<"checklists">;
  name: string;
  description?: string;
  tasks: ChecklistTask[];
  status: ChecklistStatus;
  audienceRules?: AudienceRule | null;
  targeting?: AudienceRule | null;
};
