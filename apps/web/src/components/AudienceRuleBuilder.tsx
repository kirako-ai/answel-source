"use client";

import { useEffect, useState } from "react";
import {
  Badge,
  Button,
  Checkbox,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  cn,
} from "@answel/ui";
import { Plus, Trash2, ChevronDown, GripVertical, Users, Layers } from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import type {
  AudienceCondition,
  AudienceGroup,
  AudienceNestedGroup,
  AudienceRuleWithSegment as SharedAudienceRule,
  AudienceSegmentReference,
  ConditionOperator,
  PropertyReference,
} from "@answel/types";
import { isAudienceSegmentReference } from "@answel/types";
import { useAudienceRuleBuilderConvex } from "@/components/hooks/useAudienceRuleBuilderConvex";

const EMPTY_OPTION_VALUE = "__none__";

/** Radix Select with a flat option list. An empty `value` maps to the placeholder. */
function RuleSelect({
  value,
  onValueChange,
  options,
  placeholder,
  className,
  ariaLabel,
}: {
  value: string;
  onValueChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <Select
      value={value === "" ? EMPTY_OPTION_VALUE : value}
      onValueChange={(next) => onValueChange(next === EMPTY_OPTION_VALUE ? "" : next)}
    >
      <SelectTrigger className={cn("h-9 w-auto min-w-[8rem]", className)} aria-label={ariaLabel}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {placeholder ? <SelectItem value={EMPTY_OPTION_VALUE}>{placeholder}</SelectItem> : null}
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export type SegmentReference = AudienceSegmentReference<Id<"segments">>;
export type AudienceRule = SharedAudienceRule<Id<"segments">>;

interface AudienceRuleBuilderProps {
  value: AudienceRule | null;
  onChange: (rule: AudienceRule | null) => void;
  eventNames?: string[];
  workspaceId?: Id<"workspaces">;
  showSegmentSelector?: boolean;
  /** Label of the checkbox that turns the rules on. */
  toggleLabel?: string;
  /** False when the rules are stored without nested groups (series rule blocks). */
  allowNestedGroups?: boolean;
  /** Render the configured rule in read-only mode (e.g. for sent campaigns). */
  readOnly?: boolean;
}

const SYSTEM_PROPERTIES = [
  { key: "email", label: "Email", type: "string" },
  { key: "name", label: "Name", type: "string" },
  { key: "externalUserId", label: "External User ID", type: "string" },
  { key: "firstSeenAt", label: "First Seen", type: "date" },
  { key: "lastSeenAt", label: "Last Seen", type: "date" },
  { key: "browser", label: "Browser", type: "string" },
  { key: "os", label: "Operating System", type: "string" },
  { key: "device", label: "Device Type", type: "string" },
  { key: "referrer", label: "Referrer", type: "string" },
  { key: "country", label: "Country", type: "string" },
  { key: "city", label: "City", type: "string" },
];

const STRING_OPERATORS: { value: ConditionOperator; label: string }[] = [
  { value: "equals", label: "equals" },
  { value: "not_equals", label: "does not equal" },
  { value: "contains", label: "contains" },
  { value: "not_contains", label: "does not contain" },
  { value: "starts_with", label: "starts with" },
  { value: "ends_with", label: "ends with" },
  { value: "is_set", label: "is set" },
  { value: "is_not_set", label: "is not set" },
];

const NUMBER_OPERATORS: { value: ConditionOperator; label: string }[] = [
  { value: "equals", label: "equals" },
  { value: "not_equals", label: "does not equal" },
  { value: "greater_than", label: "greater than" },
  { value: "less_than", label: "less than" },
  { value: "greater_than_or_equals", label: "greater than or equals" },
  { value: "less_than_or_equals", label: "less than or equals" },
  { value: "is_set", label: "is set" },
  { value: "is_not_set", label: "is not set" },
];

function createEmptyCondition(): AudienceCondition {
  return {
    type: "condition",
    property: { source: "system", key: "email" },
    operator: "is_set",
  };
}

function createEmptyGroup(): AudienceGroup {
  return {
    type: "group",
    operator: "and",
    conditions: [createEmptyCondition()],
  };
}

function createEmptyNestedGroup(): AudienceNestedGroup {
  return {
    type: "group",
    operator: "and",
    conditions: [createEmptyCondition()],
  };
}

interface ConditionEditorProps {
  condition: AudienceCondition;
  onChange: (condition: AudienceCondition) => void;
  onRemove: () => void;
  eventNames?: string[];
}

function ConditionEditor({ condition, onChange, onRemove, eventNames = [] }: ConditionEditorProps) {
  const { property, operator, value } = condition;

  const handlePropertySourceChange = (source: "system" | "custom" | "event") => {
    if (source === "event") {
      onChange({
        ...condition,
        property: {
          source: "event",
          key: "event",
          eventFilter: { name: eventNames[0] || "", countOperator: "at_least", count: 1 },
        },
        operator: "is_set",
        value: undefined,
      });
    } else if (source === "custom") {
      onChange({
        ...condition,
        property: { source: "custom", key: "" },
        operator: "is_set",
        value: undefined,
      });
    } else {
      onChange({
        ...condition,
        property: { source: "system", key: "email" },
        operator: "is_set",
        value: undefined,
      });
    }
  };

  const handleSystemPropertyChange = (key: string) => {
    onChange({
      ...condition,
      property: { ...property, key },
    });
  };

  const handleCustomKeyChange = (key: string) => {
    onChange({
      ...condition,
      property: { ...property, key },
    });
  };

  const handleOperatorChange = (op: ConditionOperator) => {
    const needsValue = !["is_set", "is_not_set"].includes(op);
    onChange({
      ...condition,
      operator: op,
      value: needsValue ? (value ?? "") : undefined,
    });
  };

  const handleValueChange = (val: string) => {
    onChange({
      ...condition,
      value: val,
    });
  };

  const handleEventNameChange = (name: string) => {
    onChange({
      ...condition,
      property: {
        ...property,
        eventFilter: { ...property.eventFilter, name } as PropertyReference["eventFilter"],
      },
    });
  };

  const handleEventCountOperatorChange = (countOperator: "at_least" | "at_most" | "exactly") => {
    onChange({
      ...condition,
      property: {
        ...property,
        eventFilter: { ...property.eventFilter, countOperator } as PropertyReference["eventFilter"],
      },
    });
  };

  const handleEventCountChange = (count: number) => {
    onChange({
      ...condition,
      property: {
        ...property,
        eventFilter: { ...property.eventFilter, count } as PropertyReference["eventFilter"],
      },
    });
  };

  const handleEventWithinDaysChange = (withinDays: number | undefined) => {
    onChange({
      ...condition,
      property: {
        ...property,
        eventFilter: { ...property.eventFilter, withinDays } as PropertyReference["eventFilter"],
      },
    });
  };

  const operators =
    property.source === "system"
      ? SYSTEM_PROPERTIES.find((p) => p.key === property.key)?.type === "date"
        ? NUMBER_OPERATORS
        : STRING_OPERATORS
      : STRING_OPERATORS;

  const needsValue = !["is_set", "is_not_set"].includes(operator);

  return (
    <div className="flex items-start gap-2 rounded-xl border border-border bg-surface p-3">
      <div className="flex-1 flex flex-wrap items-center gap-2">
        <RuleSelect
          value={property.source}
          onValueChange={(next) =>
            handlePropertySourceChange(next as "system" | "custom" | "event")
          }
          options={[
            { value: "system", label: "User Property" },
            { value: "custom", label: "Custom Attribute" },
            { value: "event", label: "Event" },
          ]}
          ariaLabel="Property source"
        />

        {property.source === "system" && (
          <RuleSelect
            value={property.key}
            onValueChange={handleSystemPropertyChange}
            options={SYSTEM_PROPERTIES.map((prop) => ({ value: prop.key, label: prop.label }))}
            ariaLabel="Property"
          />
        )}

        {property.source === "custom" && (
          <Input
            value={property.key}
            onChange={(e) => handleCustomKeyChange(e.target.value)}
            placeholder="attribute_name"
            className="w-40 text-sm"
          />
        )}

        {property.source === "event" && (
          <>
            <RuleSelect
              value={property.eventFilter?.name || ""}
              onValueChange={handleEventNameChange}
              placeholder="Select event..."
              options={eventNames.map((name) => ({ value: name, label: name }))}
              ariaLabel="Event"
            />
            <RuleSelect
              value={property.eventFilter?.countOperator || "at_least"}
              onValueChange={(next) =>
                handleEventCountOperatorChange(next as "at_least" | "at_most" | "exactly")
              }
              options={[
                { value: "at_least", label: "at least" },
                { value: "at_most", label: "at most" },
                { value: "exactly", label: "exactly" },
              ]}
              ariaLabel="Count operator"
            />
            <Input
              type="number"
              value={property.eventFilter?.count ?? 1}
              onChange={(e) => handleEventCountChange(parseInt(e.target.value) || 1)}
              className="w-16 text-sm"
              min={0}
            />
            <span className="text-sm text-muted-foreground">times</span>
            <RuleSelect
              value={
                property.eventFilter?.withinDays ? String(property.eventFilter.withinDays) : ""
              }
              onValueChange={(next) =>
                handleEventWithinDaysChange(next ? parseInt(next) : undefined)
              }
              placeholder="all time"
              options={[
                { value: "1", label: "last 1 day" },
                { value: "7", label: "last 7 days" },
                { value: "30", label: "last 30 days" },
                { value: "90", label: "last 90 days" },
              ]}
              ariaLabel="Time window"
            />
          </>
        )}

        {property.source !== "event" && (
          <>
            <RuleSelect
              value={operator}
              onValueChange={(next) => handleOperatorChange(next as ConditionOperator)}
              options={operators}
              ariaLabel="Operator"
            />

            {needsValue && (
              <Input
                value={String(value ?? "")}
                onChange={(e) => handleValueChange(e.target.value)}
                placeholder="value"
                className="w-40 text-sm"
              />
            )}
          </>
        )}
      </div>

      <Button
        variant="ghost"
        size="sm"
        onClick={onRemove}
        aria-label="Remove condition"
        className="text-status-error hover:text-status-error"
      >
        <Trash2 className="h-4 w-4" />
      </Button>
    </div>
  );
}

interface GroupEditorProps {
  group: AudienceGroup | AudienceNestedGroup;
  onChange: (group: AudienceGroup | AudienceNestedGroup) => void;
  onRemove?: () => void;
  depth?: number;
  eventNames?: string[];
  allowNestedGroups?: boolean;
}

function GroupEditor({
  group,
  onChange,
  onRemove,
  depth = 0,
  eventNames = [],
  allowNestedGroups = true,
}: GroupEditorProps) {
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const handleDragStart = (index: number) => {
    setDraggedIndex(index);
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (draggedIndex !== null && draggedIndex !== index) {
      setDragOverIndex(index);
    }
  };

  const handleDragLeave = () => {
    setDragOverIndex(null);
  };

  const handleDrop = (e: React.DragEvent, targetIndex: number) => {
    e.preventDefault();
    if (draggedIndex === null || draggedIndex === targetIndex) {
      setDraggedIndex(null);
      setDragOverIndex(null);
      return;
    }

    const newConditions = [...group.conditions];
    const [removed] = newConditions.splice(draggedIndex, 1);
    newConditions.splice(targetIndex, 0, removed);
    onChange({ ...group, conditions: newConditions });

    setDraggedIndex(null);
    setDragOverIndex(null);
  };

  const handleDragEnd = () => {
    setDraggedIndex(null);
    setDragOverIndex(null);
  };

  const handleOperatorToggle = () => {
    onChange({
      ...group,
      operator: group.operator === "and" ? "or" : "and",
    });
  };

  const handleConditionChange = (index: number, rule: AudienceCondition | AudienceNestedGroup) => {
    const newConditions = [...group.conditions];
    newConditions[index] = rule;
    onChange({ ...group, conditions: newConditions });
  };

  const handleRemoveCondition = (index: number) => {
    const newConditions = group.conditions.filter((_, i) => i !== index);
    if (newConditions.length === 0) {
      onRemove?.();
    } else {
      onChange({ ...group, conditions: newConditions });
    }
  };

  const handleAddCondition = () => {
    onChange({
      ...group,
      conditions: [...group.conditions, createEmptyCondition()],
    });
  };

  const handleAddGroup = () => {
    onChange({
      ...group,
      conditions: [...group.conditions, createEmptyNestedGroup()],
    });
  };

  return (
    <div
      className={cn(
        "rounded-2xl border border-border p-4",
        depth > 0 ? "bg-surface" : "bg-background"
      )}
    >
      <div className="flex items-center gap-2 mb-3">
        <span className="label-mono text-muted-foreground">Match</span>
        <button
          type="button"
          onClick={handleOperatorToggle}
          className="label-mono inline-flex items-center gap-1 rounded-sm border border-border-strong bg-surface-2 px-2 py-1 text-foreground transition-colors hover:bg-surface"
        >
          {group.operator.toUpperCase()}
          <ChevronDown className="h-3 w-3" />
        </button>
        <span className="text-sm text-muted-foreground">of the following conditions</span>
        {onRemove && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onRemove}
            aria-label="Remove group"
            className="ml-auto text-status-error hover:text-status-error"
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        )}
      </div>

      <div className="space-y-2">
        {group.conditions.map((rule, index) => (
          <div
            key={index}
            draggable
            onDragStart={() => handleDragStart(index)}
            onDragOver={(e) => handleDragOver(e, index)}
            onDragLeave={handleDragLeave}
            onDrop={(e) => handleDrop(e, index)}
            onDragEnd={handleDragEnd}
            className={`flex items-start gap-2 transition-all ${
              draggedIndex === index ? "opacity-50" : ""
            } ${dragOverIndex === index ? "border-t-2 border-primary" : ""}`}
          >
            <div className="cursor-grab p-2 text-muted-foreground hover:text-foreground active:cursor-grabbing">
              <GripVertical className="h-4 w-4" />
            </div>
            <div className="flex-1">
              {rule.type === "condition" ? (
                <ConditionEditor
                  condition={rule}
                  onChange={(c) => handleConditionChange(index, c)}
                  onRemove={() => handleRemoveCondition(index)}
                  eventNames={eventNames}
                />
              ) : rule.type === "group" ? (
                <GroupEditor
                  group={rule}
                  onChange={(g) => handleConditionChange(index, g as AudienceNestedGroup)}
                  onRemove={() => handleRemoveCondition(index)}
                  depth={depth + 1}
                  eventNames={eventNames}
                />
              ) : null}
            </div>
          </div>
        ))}
      </div>

      <div className="flex gap-2 mt-3">
        <Button variant="outline" size="sm" onClick={handleAddCondition}>
          <Plus className="h-4 w-4 mr-1" />
          Add Condition
        </Button>
        {allowNestedGroups && depth < 1 && (
          <Button variant="outline" size="sm" onClick={handleAddGroup}>
            <Plus className="h-4 w-4 mr-1" />
            Add Group
          </Button>
        )}
      </div>
    </div>
  );
}

interface ConditionEditorProps {
  condition: AudienceCondition;
  onChange: (condition: AudienceCondition) => void;
  onRemove: () => void;
  eventNames?: string[];
}

const EVENT_COUNT_OPERATOR_LABELS: Record<string, string> = {
  at_least: "at least",
  at_most: "at most",
  exactly: "exactly",
};

function formatConditionSummary(condition: AudienceCondition): string {
  const { property, operator, value } = condition;
  if (property.source === "event") {
    const filter = property.eventFilter;
    const eventName = filter?.name || "(any event)";
    const countOp = EVENT_COUNT_OPERATOR_LABELS[filter?.countOperator ?? "at_least"] ?? "at least";
    const count = filter?.count ?? 1;
    const windowText = filter?.withinDays ? ` in the last ${filter.withinDays} days` : " (all time)";
    return `Event "${eventName}" ${countOp} ${count} ${count === 1 ? "time" : "times"}${windowText}`;
  }

  const propLabel =
    property.source === "system"
      ? (SYSTEM_PROPERTIES.find((prop) => prop.key === property.key)?.label ?? property.key)
      : `Custom attribute "${property.key}"`;
  const operatorLabel =
    [...STRING_OPERATORS, ...NUMBER_OPERATORS].find((op) => op.value === operator)?.label ??
    operator;
  const needsValue = !["is_set", "is_not_set"].includes(operator);
  if (!needsValue) {
    return `${propLabel} ${operatorLabel}`;
  }
  return `${propLabel} ${operatorLabel} "${String(value ?? "")}"`;
}

function ReadOnlyGroup({
  group,
  depth = 0,
}: {
  group: AudienceGroup | AudienceNestedGroup;
  depth?: number;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border border-border p-4 space-y-2",
        depth > 0 ? "bg-surface" : "bg-background"
      )}
    >
      <div className="flex items-center gap-2 text-sm">
        <span className="label-mono text-muted-foreground">Match</span>
        <Badge variant="secondary" className="font-mono uppercase">
          {group.operator}
        </Badge>
        <span className="text-muted-foreground">of the following conditions</span>
      </div>
      <div className="space-y-2">
        {group.conditions.map((rule, index) => (
          <div key={index}>
            {rule.type === "condition" ? (
              <div className="rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground">
                {formatConditionSummary(rule)}
              </div>
            ) : (
              <ReadOnlyGroup group={rule} depth={depth + 1} />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function AudienceRuleBuilder({
  value,
  onChange,
  eventNames = [],
  workspaceId,
  showSegmentSelector = true,
  toggleLabel = "Enable audience targeting",
  allowNestedGroups = true,
  readOnly = false,
}: AudienceRuleBuilderProps) {
  const isSegmentRule = (rule: AudienceRule | null): rule is SegmentReference =>
    isAudienceSegmentReference<Id<"segments">>(rule);

  const [isEnabled, setIsEnabled] = useState(value !== null);
  const [targetingMode, setTargetingMode] = useState<"custom" | "segment">(
    isSegmentRule(value) ? "segment" : "custom"
  );

  // Sync local toggle/mode when an existing rule loads asynchronously from the backend.
  useEffect(() => {
    if (value !== null) {
      setIsEnabled(true);
      setTargetingMode(isSegmentRule(value) ? "segment" : "custom");
    }
  }, [value]);

  const { preview, segments } = useAudienceRuleBuilderConvex(
    workspaceId,
    !readOnly && isEnabled ? value : null
  );

  if (readOnly) {
    if (!value) {
      return (
        <div
          data-testid="audience-targeting-readonly"
          className="rounded-xl border border-border bg-surface px-4 py-3 text-sm text-muted-foreground"
        >
          All contacts with an e-mail address (no targeting rules)
        </div>
      );
    }

    if (isSegmentRule(value)) {
      const segmentName = segments?.find((segment) => segment._id === value.segmentId)?.name;
      return (
        <div
          data-testid="audience-targeting-readonly"
          className="flex items-center gap-2 rounded-xl border border-border bg-surface px-4 py-3 text-sm text-foreground"
        >
          <Layers className="h-4 w-4 text-muted-foreground" />
          <span>
            Saved segment: <strong>{segmentName ?? value.segmentId}</strong>
          </span>
        </div>
      );
    }

    if ("type" in value && value.type === "condition") {
      return (
        <div data-testid="audience-targeting-readonly">
          <div className="rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground">
            {formatConditionSummary(value)}
          </div>
        </div>
      );
    }

    if ("type" in value && value.type === "group") {
      return (
        <div data-testid="audience-targeting-readonly">
          <ReadOnlyGroup group={value} />
        </div>
      );
    }

    return null;
  }

  const handleToggle = () => {
    if (isEnabled) {
      onChange(null);
      setIsEnabled(false);
    } else {
      onChange(createEmptyGroup());
      setIsEnabled(true);
      setTargetingMode("custom");
    }
  };

  const handleChange = (rule: AudienceGroup | AudienceNestedGroup) => {
    onChange(rule);
  };

  const handleModeChange = (mode: "custom" | "segment") => {
    setTargetingMode(mode);
    if (mode === "custom") {
      onChange(createEmptyGroup());
    } else {
      onChange(null);
    }
  };

  const handleSegmentSelect = (segmentId: string) => {
    if (segmentId) {
      onChange({
        segmentId: segmentId as Id<"segments">,
      });
    } else {
      onChange(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <label className="flex cursor-pointer items-center gap-2">
          <Checkbox checked={isEnabled} onCheckedChange={handleToggle} />
          <span className="text-sm font-medium">{toggleLabel}</span>
        </label>
      </div>

      {isEnabled && showSegmentSelector && segments && segments.length > 0 && (
        <div className="flex gap-2">
          <Button
            type="button"
            variant={targetingMode === "custom" ? "secondary" : "outline"}
            size="sm"
            onClick={() => handleModeChange("custom")}
          >
            <Users className="mr-2 h-4 w-4" />
            Custom Rules
          </Button>
          <Button
            type="button"
            variant={targetingMode === "segment" ? "secondary" : "outline"}
            size="sm"
            onClick={() => handleModeChange("segment")}
          >
            <Layers className="mr-2 h-4 w-4" />
            Saved Segment
          </Button>
        </div>
      )}

      {isEnabled && targetingMode === "segment" && (
        <div className="space-y-3">
          <RuleSelect
            value={isSegmentRule(value) ? value.segmentId : ""}
            onValueChange={handleSegmentSelect}
            placeholder="Select a segment..."
            options={(segments ?? []).map((segment) => ({
              value: segment._id,
              label: segment.name,
            }))}
            className="w-full"
            ariaLabel="Segment"
          />
          {isSegmentRule(value) && preview && (
            <div className="flex items-center gap-2 rounded-xl border border-border bg-surface p-3 text-sm">
              <Layers className="h-4 w-4 text-muted-foreground" />
              <span className="text-foreground">
                <strong>{preview.matching}</strong> of <strong>{preview.total}</strong> contacts in
                this segment
              </span>
              {preview.total > 0 && (
                <span className="text-muted-foreground">
                  ({Math.round((preview.matching / preview.total) * 100)}%)
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {isEnabled &&
        targetingMode === "custom" &&
        value &&
        "type" in value &&
        value.type === "group" && (
          <>
            <GroupEditor
              group={value}
              onChange={handleChange}
              eventNames={eventNames}
              allowNestedGroups={allowNestedGroups}
            />
            {preview && (
              <div className="flex items-center gap-2 rounded-xl border border-border bg-surface p-3 text-sm">
                <Users className="h-4 w-4 text-muted-foreground" />
                <span className="text-foreground">
                  <strong>{preview.matching}</strong> of <strong>{preview.total}</strong> contacts
                  match these rules
                </span>
                {preview.total > 0 && (
                  <span className="text-muted-foreground">
                    ({Math.round((preview.matching / preview.total) * 100)}%)
                  </span>
                )}
              </div>
            )}
          </>
        )}

      {isEnabled && targetingMode === "custom" && !value && (
        <Button variant="outline" onClick={() => onChange(createEmptyGroup())}>
          <Plus className="h-4 w-4 mr-2" />
          Add Targeting Rules
        </Button>
      )}
    </div>
  );
}
