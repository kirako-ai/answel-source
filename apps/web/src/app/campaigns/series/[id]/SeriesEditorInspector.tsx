"use client";

import { useEffect, useRef, useState } from "react";
import { Button, Input, Textarea } from "@answel/ui";
import { ArrowLeft, Trash2 } from "lucide-react";
import { AudienceRuleBuilder, type AudienceRule } from "@/components/AudienceRuleBuilder";
import { describeRuleProblems, toBuilderRule } from "./seriesTriggers";
import {
  fromLocalDateTimeInput,
  toLocalDateTimeInput,
  type ConnectionCondition,
  type SeriesBlock,
  type SeriesConnection,
} from "./seriesEditorTypes";

interface SeriesEditorInspectorProps {
  selectedConnection: SeriesConnection | undefined;
  selectedBlock: SeriesBlock | undefined;
  selectedBlockConnections: SeriesConnection[];
  blockMap: Map<string, SeriesBlock>;
  onDeleteConnection: (connectionId: string) => void;
  onUpdateConnectionCondition: (
    connection: SeriesConnection,
    condition: ConnectionCondition
  ) => void;
  onDeleteBlock: (blockId: string) => void;
  onUpdateBlockConfig: (blockId: string, config: Record<string, unknown>) => void;
  onSelectConnection: (connectionId: string) => void;
  onSelectBlock: (blockId: string | null) => void;
  /** Back to the series settings, shown when nothing is selected. */
  onShowSettings: () => void;
  settingsPanel: React.ReactNode;
  eventNames: string[];
}

/** Yes/no condition of a rule block, saved on each change (blocks have no Save button). */
function RuleBlockEditor({
  block,
  eventNames,
  onUpdateBlockConfig,
}: {
  block: SeriesBlock;
  eventNames: string[];
  onUpdateBlockConfig: (blockId: string, config: Record<string, unknown>) => void;
}) {
  const [rule, setRule] = useState<AudienceRule | null>(() => toBuilderRule(block.config.rules));
  const problems = describeRuleProblems(rule, "Condition");

  return (
    <div className="space-y-2" data-testid="series-rule-block-editor">
      <p className="text-sm text-muted-foreground">
        Contacts who match go down the yes branch, the others down the no branch.
      </p>
      <AudienceRuleBuilder
        value={rule}
        onChange={(next) => {
          setRule(next);
          onUpdateBlockConfig(block._id, { ...block.config, rules: next ?? undefined });
        }}
        eventNames={eventNames}
        showSegmentSelector={false}
        allowNestedGroups={false}
        toggleLabel="Check conditions"
      />
      {!rule && (
        <p className="text-xs text-status-error" role="alert">
          Add at least one condition: a rule block without condition blocks activation.
        </p>
      )}
      {problems.map((problem) => (
        <p key={problem} className="text-xs text-status-error" role="alert">
          {problem}
        </p>
      ))}
    </div>
  );
}

export const BLOCK_CONFIG_SAVE_DEBOUNCE_MS = 300;

/**
 * Editable config form for non-rule blocks.
 * Keeps a local draft per block (keyed by block._id) and debounces text/number saves
 * so fast typing is never overwritten by in-flight Convex query snapshots.
 */
function BlockConfigEditor({
  block,
  onUpdateBlockConfig,
}: {
  block: SeriesBlock;
  onUpdateBlockConfig: (blockId: string, config: Record<string, unknown>) => void;
}) {
  const [draftConfig, setDraftConfig] = useState<Record<string, unknown>>(() => ({
    ...block.config,
  }));
  const [waitDurationInput, setWaitDurationInput] = useState<string>(() =>
    String((block.config.waitDuration as number | undefined) ?? 1)
  );
  const draftConfigRef = useRef<Record<string, unknown>>(draftConfig);
  const pendingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onUpdateBlockConfigRef = useRef(onUpdateBlockConfig);
  const blockIdRef = useRef(block._id);

  useEffect(() => {
    onUpdateBlockConfigRef.current = onUpdateBlockConfig;
  }, [onUpdateBlockConfig]);

  useEffect(() => {
    return () => {
      if (pendingTimerRef.current !== null) {
        clearTimeout(pendingTimerRef.current);
        pendingTimerRef.current = null;
        onUpdateBlockConfigRef.current(blockIdRef.current, draftConfigRef.current);
      }
    };
  }, []);

  const flushPendingConfig = () => {
    if (pendingTimerRef.current === null) {
      return;
    }
    clearTimeout(pendingTimerRef.current);
    pendingTimerRef.current = null;
    onUpdateBlockConfigRef.current(blockIdRef.current, draftConfigRef.current);
  };

  const commitImmediately = (patch: Record<string, unknown>) => {
    if (pendingTimerRef.current !== null) {
      clearTimeout(pendingTimerRef.current);
      pendingTimerRef.current = null;
    }
    const nextConfig = { ...draftConfigRef.current, ...patch };
    draftConfigRef.current = nextConfig;
    setDraftConfig(nextConfig);
    onUpdateBlockConfigRef.current(blockIdRef.current, nextConfig);
  };

  const updateFieldDebounced = (patch: Record<string, unknown>) => {
    const nextConfig = { ...draftConfigRef.current, ...patch };
    draftConfigRef.current = nextConfig;
    setDraftConfig(nextConfig);
    if (pendingTimerRef.current !== null) {
      clearTimeout(pendingTimerRef.current);
    }
    pendingTimerRef.current = setTimeout(() => {
      pendingTimerRef.current = null;
      onUpdateBlockConfigRef.current(blockIdRef.current, draftConfigRef.current);
    }, BLOCK_CONFIG_SAVE_DEBOUNCE_MS);
  };

  if (block.type === "wait") {
    return (
      <div className="space-y-4">
        <div>
          <label
            htmlFor="series-block-wait-type"
            className="mb-1 block text-sm font-medium text-foreground"
          >
            Wait Type
          </label>
          <select
            id="series-block-wait-type"
            value={(draftConfig.waitType as string) || "duration"}
            onChange={(event) => commitImmediately({ waitType: event.target.value })}
            className="h-9 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            <option value="duration">Duration</option>
            <option value="until_date">Until Date</option>
            <option value="until_event">Until Event</option>
          </select>
        </div>
        {draftConfig.waitType === "duration" && (
          <div className="flex gap-2">
            <Input
              type="number"
              aria-label="Wait Duration"
              value={waitDurationInput}
              onChange={(event) => {
                const raw = event.target.value;
                setWaitDurationInput(raw);
                const parsed = Number.parseInt(raw, 10);
                if (!Number.isNaN(parsed)) {
                  updateFieldDebounced({ waitDuration: parsed });
                }
              }}
              onBlur={() => {
                const parsed = Number.parseInt(waitDurationInput, 10);
                if (Number.isNaN(parsed)) {
                  setWaitDurationInput(
                    String((draftConfigRef.current.waitDuration as number | undefined) ?? 1)
                  );
                }
                flushPendingConfig();
              }}
              className="flex-1"
            />
            <select
              aria-label="Wait Unit"
              value={(draftConfig.waitUnit as string) || "days"}
              onChange={(event) => commitImmediately({ waitUnit: event.target.value })}
              className="h-9 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <option value="minutes">Minutes</option>
              <option value="hours">Hours</option>
              <option value="days">Days</option>
            </select>
          </div>
        )}
        {draftConfig.waitType === "until_date" && (
          <div>
            <label
              htmlFor="series-block-wait-until-date"
              className="mb-1 block text-sm font-medium text-foreground"
            >
              Resume At
            </label>
            <Input
              id="series-block-wait-until-date"
              type="datetime-local"
              value={toLocalDateTimeInput(draftConfig.waitUntilDate as number | undefined)}
              onChange={(event) =>
                commitImmediately({
                  waitUntilDate: fromLocalDateTimeInput(event.target.value),
                })
              }
              className="h-9 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            />
          </div>
        )}
        {draftConfig.waitType === "until_event" && (
          <div>
            <label
              htmlFor="series-block-wait-until-event"
              className="mb-1 block text-sm font-medium text-foreground"
            >
              Event Name
            </label>
            <Input
              id="series-block-wait-until-event"
              value={(draftConfig.waitUntilEvent as string) || ""}
              onChange={(event) => updateFieldDebounced({ waitUntilEvent: event.target.value })}
              onBlur={flushPendingConfig}
              placeholder="e.g., checkout_completed"
            />
          </div>
        )}
      </div>
    );
  }

  if (
    block.type === "email" ||
    block.type === "push" ||
    block.type === "chat" ||
    block.type === "post" ||
    block.type === "carousel"
  ) {
    return (
      <div className="space-y-4">
        {block.type === "email" && (
          <div>
            <label
              htmlFor="series-block-subject"
              className="mb-1 block text-sm font-medium text-foreground"
            >
              Subject
            </label>
            <Input
              id="series-block-subject"
              value={(draftConfig.subject as string) || ""}
              onChange={(event) => updateFieldDebounced({ subject: event.target.value })}
              onBlur={flushPendingConfig}
              placeholder="Email subject"
            />
          </div>
        )}
        {block.type === "push" && (
          <div>
            <label
              htmlFor="series-block-title"
              className="mb-1 block text-sm font-medium text-foreground"
            >
              Title
            </label>
            <Input
              id="series-block-title"
              value={(draftConfig.title as string) || ""}
              onChange={(event) => updateFieldDebounced({ title: event.target.value })}
              onBlur={flushPendingConfig}
              placeholder="Push title"
            />
          </div>
        )}
        <div>
          <label
            htmlFor="series-block-body"
            className="mb-1 block text-sm font-medium text-foreground"
          >
            Body
          </label>
          <Textarea
            id="series-block-body"
            value={(draftConfig.body as string) || ""}
            onChange={(event) => updateFieldDebounced({ body: event.target.value })}
            onBlur={flushPendingConfig}
            className="h-32 resize-none"
            placeholder="Message content"
          />
        </div>
      </div>
    );
  }

  if (block.type === "tag") {
    return (
      <div className="space-y-4" data-testid="series-tag-block-editor">
        <p className="rounded-lg border border-border bg-surface-2 px-3 py-2 text-xs text-muted-foreground">
          Tags apply to the contact&apos;s latest conversation. If a contact has no conversation
          yet, this step fails and is counted under Failed instead of Completed.
        </p>
        <div>
          <label
            htmlFor="series-block-tag-action"
            className="mb-1 block text-sm font-medium text-foreground"
          >
            Action
          </label>
          <select
            id="series-block-tag-action"
            value={(draftConfig.tagAction as string) || "add"}
            onChange={(event) => commitImmediately({ tagAction: event.target.value })}
            className="h-9 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            <option value="add">Add Tag</option>
            <option value="remove">Remove Tag</option>
          </select>
        </div>
        <div>
          <label
            htmlFor="series-block-tag-name"
            className="mb-1 block text-sm font-medium text-foreground"
          >
            Tag Name
          </label>
          <Input
            id="series-block-tag-name"
            value={(draftConfig.tagName as string) || ""}
            onChange={(event) => updateFieldDebounced({ tagName: event.target.value })}
            onBlur={flushPendingConfig}
            placeholder="e.g., onboarded, premium"
          />
        </div>
      </div>
    );
  }

  return null;
}

export function SeriesEditorInspector({
  selectedConnection,
  selectedBlock,
  selectedBlockConnections,
  blockMap,
  onDeleteConnection,
  onUpdateConnectionCondition,
  onDeleteBlock,
  onUpdateBlockConfig,
  onSelectConnection,
  onSelectBlock,
  onShowSettings,
  settingsPanel,
  eventNames,
}: SeriesEditorInspectorProps): React.JSX.Element {
  return (
    <div className="w-[28rem] shrink-0 overflow-auto border-l border-border bg-surface p-6">
      {(selectedBlock || selectedConnection) && (
        <button
          type="button"
          onClick={onShowSettings}
          className="mb-4 flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          Series settings
        </button>
      )}

      {selectedConnection && (
        <div className="mb-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-medium text-foreground">Connection</h3>
            <Button
              variant="ghost"
              size="sm"
              className="text-status-error hover:text-status-error/80"
              onClick={() => onDeleteConnection(selectedConnection._id)}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">
            {(blockMap.get(selectedConnection.fromBlockId)?.type ?? "?") +
              " -> " +
              (blockMap.get(selectedConnection.toBlockId)?.type ?? "?")}
          </p>
          <div>
            <label className="mb-1 block text-sm font-medium text-foreground">Condition</label>
            <select
              value={selectedConnection.condition ?? "default"}
              onChange={(event) =>
                onUpdateConnectionCondition(selectedConnection, event.target.value as ConnectionCondition)
              }
              className="h-9 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <option value="default">default</option>
              <option value="yes">yes</option>
              <option value="no">no</option>
            </select>
          </div>
        </div>
      )}

      {selectedBlock && (
        <div className="space-y-4">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="font-medium capitalize text-foreground">{selectedBlock.type} Block</h3>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onDeleteBlock(selectedBlock._id)}
              className="text-status-error hover:text-status-error/80"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>

          {selectedBlock.type === "rule" ? (
            <RuleBlockEditor
              key={selectedBlock._id}
              block={selectedBlock}
              eventNames={eventNames}
              onUpdateBlockConfig={onUpdateBlockConfig}
            />
          ) : (
            <BlockConfigEditor
              key={selectedBlock._id}
              block={selectedBlock}
              onUpdateBlockConfig={onUpdateBlockConfig}
            />
          )}

          {selectedBlockConnections.length > 0 && (
            <div className="space-y-2 border-t border-border pt-4">
              <p className="text-sm font-medium text-foreground">Outgoing Connections</p>
              {selectedBlockConnections.map((connection) => (
                <button
                  type="button"
                  key={`selected-${connection._id}`}
                  onClick={() => {
                    onSelectConnection(connection._id);
                    onSelectBlock(null);
                  }}
                  className="w-full rounded-lg border border-border bg-surface px-2 py-2 text-left text-xs text-foreground hover:bg-surface-2"
                >
                  <span className="font-medium">{connection.condition ?? "default"}</span>
                  {" -> "}
                  {blockMap.get(connection.toBlockId)?.type ?? "?"}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {!selectedBlock && !selectedConnection && settingsPanel}
    </div>
  );
}
