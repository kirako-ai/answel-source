"use client";

import { Button, Input } from "@answel/ui";
import { Plus, Trash2 } from "lucide-react";
import {
  AUTO_EVENT_OPTIONS,
  CONTACT_FIELD_OPTIONS,
  MAX_ENTRY_TRIGGERS,
  TRIGGER_SOURCE_OPTIONS,
  changeTriggerSource,
  createTriggerDraft,
  describeTrigger,
  toEntryTriggers,
  validateTriggerDrafts,
  type SeriesTriggerSource,
  type TriggerDraft,
} from "./seriesTriggers";

interface SeriesEntryTriggersEditorProps {
  triggers: TriggerDraft[];
  onChange: (triggers: TriggerDraft[]) => void;
  /** Errors by trigger id, shown once the user tried to save. */
  errors: Record<string, string>;
  /** Custom event names already tracked in the workspace, offered as suggestions. */
  eventNames: string[];
}

const SELECT_CLASS = "w-full rounded-md border bg-background px-3 py-2 text-sm";
const LABEL_CLASS = "block text-xs font-medium text-gray-600 mb-1";

export function SeriesEntryTriggersEditor({
  triggers,
  onChange,
  errors,
  eventNames,
}: SeriesEntryTriggersEditorProps): React.JSX.Element {
  const autoEventNames = new Set(AUTO_EVENT_OPTIONS.map((option) => option.value));
  const customEventNames = eventNames.filter((name) => !autoEventNames.has(name));

  const update = (id: string, patch: Partial<TriggerDraft>) => {
    onChange(triggers.map((trigger) => (trigger.id === id ? { ...trigger, ...patch } : trigger)));
  };

  const liveErrors = validateTriggerDrafts(triggers);
  const valid = toEntryTriggers(triggers.filter((trigger) => !liveErrors[trigger.id]));

  return (
    <div className="space-y-3" data-testid="series-entry-triggers">
      {triggers.length === 0 && (
        <p className="text-sm text-gray-500">
          No trigger: contacts who match the entry rules enter on their next event or contact
          change.
        </p>
      )}

      {triggers.map((trigger, index) => {
        const error = errors[trigger.id];
        const fieldId = (name: string) => `${trigger.id}-${name}`;
        return (
          <div
            key={trigger.id}
            className={`space-y-3 rounded-lg border p-3 ${error ? "border-red-300" : ""}`}
            data-testid="series-entry-trigger"
          >
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs text-gray-500">{index + 1}</span>
              <select
                aria-label={`Trigger ${index + 1} type`}
                value={trigger.source}
                onChange={(event) =>
                  onChange(
                    triggers.map((item) =>
                      item.id === trigger.id
                        ? changeTriggerSource(item, event.target.value as SeriesTriggerSource)
                        : item
                    )
                  )
                }
                className={SELECT_CLASS}
              >
                {TRIGGER_SOURCE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Remove trigger ${index + 1}`}
                onClick={() => onChange(triggers.filter((item) => item.id !== trigger.id))}
                className="text-red-600 hover:text-red-700"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>

            {trigger.source === "event" && (
              <div>
                <label htmlFor={fieldId("event")} className={LABEL_CLASS}>
                  Event name
                </label>
                <Input
                  id={fieldId("event")}
                  list={fieldId("event-names")}
                  value={trigger.eventName}
                  onChange={(event) => update(trigger.id, { eventName: event.target.value })}
                  placeholder="e.g. trial_started"
                />
                <datalist id={fieldId("event-names")}>
                  {customEventNames.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
                <p className="mt-1 text-xs text-gray-500">
                  Sent by your code with track(). Leave empty for any custom event.
                </p>
              </div>
            )}

            {trigger.source === "auto_event" && (
              <div>
                <label htmlFor={fieldId("auto-event")} className={LABEL_CLASS}>
                  Event
                </label>
                <select
                  id={fieldId("auto-event")}
                  value={trigger.eventName}
                  onChange={(event) => update(trigger.id, { eventName: event.target.value })}
                  className={SELECT_CLASS}
                >
                  <option value="">Any automatic event</option>
                  {AUTO_EVENT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {(trigger.source === "visitor_attribute_changed" ||
              trigger.source === "visitor_state_changed") && (
              <>
                {trigger.source === "visitor_attribute_changed" ? (
                  <div>
                    <label htmlFor={fieldId("attribute")} className={LABEL_CLASS}>
                      Custom attribute
                    </label>
                    <Input
                      id={fieldId("attribute")}
                      value={trigger.attributeKey}
                      onChange={(event) => update(trigger.id, { attributeKey: event.target.value })}
                      placeholder="e.g. plan"
                    />
                  </div>
                ) : (
                  <div>
                    <label htmlFor={fieldId("field")} className={LABEL_CLASS}>
                      Contact field
                    </label>
                    <select
                      id={fieldId("field")}
                      value={trigger.attributeKey}
                      onChange={(event) => update(trigger.id, { attributeKey: event.target.value })}
                      className={SELECT_CLASS}
                    >
                      {CONTACT_FIELD_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor={fieldId("from")} className={LABEL_CLASS}>
                      From
                    </label>
                    <Input
                      id={fieldId("from")}
                      value={trigger.fromValue}
                      onChange={(event) => update(trigger.id, { fromValue: event.target.value })}
                      placeholder="any value"
                    />
                  </div>
                  <div>
                    <label htmlFor={fieldId("to")} className={LABEL_CLASS}>
                      To
                    </label>
                    <Input
                      id={fieldId("to")}
                      value={trigger.toValue}
                      onChange={(event) => update(trigger.id, { toValue: event.target.value })}
                      placeholder="any value"
                    />
                  </div>
                </div>
                <p className="text-xs text-gray-500">Values are compared as text, case included.</p>
              </>
            )}

            {error && (
              <p className="text-xs text-red-700" role="alert">
                {error}
              </p>
            )}
          </div>
        );
      })}

      <Button
        variant="outline"
        size="sm"
        onClick={() => onChange([...triggers, createTriggerDraft()])}
        disabled={triggers.length >= MAX_ENTRY_TRIGGERS}
      >
        <Plus className="h-4 w-4 mr-1" />
        Add trigger
      </Button>

      {valid.length > 0 && (
        <p className="text-xs text-gray-500" data-testid="series-entry-triggers-summary">
          A contact enters when {valid.map(describeTrigger).join(", or when ")}.
        </p>
      )}
    </div>
  );
}
