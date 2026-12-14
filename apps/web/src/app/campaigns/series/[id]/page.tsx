"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { appConfirm } from "@/lib/appConfirm";
import { AppLayout } from "@/components/AppLayout";
import { PermissionGate } from "@/components/PermissionGate";
import { useAuth } from "@/contexts/AuthContext";
import type { AudienceRule } from "@/components/AudienceRuleBuilder";
import { Alert, AlertDescription, Badge, Button, Input } from "@answel/ui";
import { AlertTriangle, ArrowLeft, Pause, Play, Save } from "lucide-react";
import Link from "next/link";
import type { Id } from "@answel/convex/dataModel";
import { SeriesEditorSidebar } from "./SeriesEditorSidebar";
import { SeriesEditorCanvas } from "./SeriesEditorCanvas";
import { SeriesEditorInspector } from "./SeriesEditorInspector";
import { SERIES_RULE_LABELS, SeriesSettingsPanel, type SeriesRuleKey } from "./SeriesSettingsPanel";
import {
  describeRuleProblems,
  toBuilderRule,
  toEntryTriggers,
  toTriggerDrafts,
  validateTriggerDrafts,
  type TriggerDraft,
} from "./seriesTriggers";
import {
  getDefaultConfig,
  tryParseActivationError,
  type BlockType,
  type ConnectionCondition,
  type ReadinessIssue,
  type ReadinessResult,
  type SeriesConnection,
} from "./seriesEditorTypes";
import { useSeriesEditorConvex } from "../../hooks/useSeriesEditorConvex";
import { getErrorMessage } from "@answel/web-shared";

function SeriesEditor() {
  const params = useParams();
  const seriesId = params.id as Id<"series">;
  const { activeWorkspace } = useAuth();
  const {
    activateSeries,
    addBlock,
    addConnection,
    eventNames,
    pauseSeries,
    readiness,
    removeBlock,
    removeConnection,
    seriesData,
    stats,
    updateBlock,
    updateSeries,
  } = useSeriesEditorConvex({ seriesId, workspaceId: activeWorkspace?._id });

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [selectedConnectionId, setSelectedConnectionId] = useState<string | null>(null);
  const [connectionFromId, setConnectionFromId] = useState("");
  const [connectionToId, setConnectionToId] = useState("");
  const [connectionCondition, setConnectionCondition] = useState<ConnectionCondition>("default");
  const [triggers, setTriggers] = useState<TriggerDraft[]>([]);
  const [rules, setRules] = useState<Record<SeriesRuleKey, AudienceRule | null>>({
    entryRules: null,
    exitRules: null,
    goalRules: null,
  });
  // The settings are copied from the server once: later updates (a block edit) must not
  // overwrite what the user is typing.
  const hydratedSeriesId = useRef<string | null>(null);
  const [isHydrated, setIsHydrated] = useState(false);
  const [showSettingsErrors, setShowSettingsErrors] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [activationError, setActivationError] = useState<string | null>(null);
  const [activationIssues, setActivationIssues] = useState<ReadinessResult | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);

  const blocks = useMemo(() => seriesData?.blocks ?? [], [seriesData]);
  const connections = useMemo(() => seriesData?.connections ?? [], [seriesData]);
  const blockMap = useMemo(
    () => new Map(blocks.map((block) => [block._id, block] as const)),
    [blocks]
  );
  const selectedBlock = useMemo(
    () => blocks.find((block) => block._id === selectedBlockId),
    [blocks, selectedBlockId]
  );
  const selectedConnection = useMemo(
    () => connections.find((connection) => connection._id === selectedConnectionId),
    [connections, selectedConnectionId]
  );
  const selectedBlockConnections = useMemo(() => {
    if (!selectedBlock) return [];
    return connections.filter((connection) => connection.fromBlockId === selectedBlock._id);
  }, [connections, selectedBlock]);
  const readinessResult = activationIssues ?? readiness ?? null;

  useEffect(() => {
    if (seriesData && hydratedSeriesId.current !== seriesData._id) {
      hydratedSeriesId.current = seriesData._id;
      setName(seriesData.name);
      setDescription(seriesData.description || "");
      setTriggers(toTriggerDrafts(seriesData.entryTriggers));
      setRules({
        entryRules: toBuilderRule(seriesData.entryRules),
        exitRules: toBuilderRule(seriesData.exitRules),
        goalRules: toBuilderRule(seriesData.goalRules),
      });
      setIsHydrated(true);
    }
  }, [seriesData]);

  const triggerErrors = useMemo(() => validateTriggerDrafts(triggers), [triggers]);

  useEffect(() => {
    if (blocks.length === 0) {
      setConnectionFromId("");
      setConnectionToId("");
      return;
    }

    const hasFrom = blocks.some((block) => block._id === connectionFromId);
    const nextFromId = hasFrom ? connectionFromId : blocks[0]._id;
    if (!hasFrom) {
      setConnectionFromId(nextFromId);
    }

    const hasTo = blocks.some((block) => block._id === connectionToId);
    let nextToId = hasTo ? connectionToId : blocks[Math.min(1, blocks.length - 1)]._id;

    if (blocks.length > 1 && nextToId === nextFromId) {
      const alternateTargetId = blocks.find((block) => block._id !== nextFromId)?._id;
      if (alternateTargetId) {
        nextToId = alternateTargetId;
      }
    }

    if (nextToId !== connectionToId) {
      setConnectionToId(nextToId);
    }

    if (
      selectedConnectionId &&
      !connections.some((connection) => connection._id === selectedConnectionId)
    ) {
      setSelectedConnectionId(null);
    }
    if (selectedBlockId && !blocks.some((block) => block._id === selectedBlockId)) {
      setSelectedBlockId(null);
    }
  }, [
    blocks,
    connections,
    connectionFromId,
    connectionToId,
    selectedBlockId,
    selectedConnectionId,
  ]);

  /** Saves the name and the series settings. False when nothing was saved. */
  const handleSave = async (): Promise<boolean> => {
    const ruleProblems = (Object.keys(SERIES_RULE_LABELS) as SeriesRuleKey[]).flatMap((key) =>
      describeRuleProblems(rules[key], SERIES_RULE_LABELS[key])
    );
    const triggerErrorCount = Object.keys(triggerErrors).length;
    if (triggerErrorCount > 0 || ruleProblems.length > 0) {
      setShowSettingsErrors(true);
      setSelectedBlockId(null);
      setSelectedConnectionId(null);
      setSettingsError(
        triggerErrorCount > 0
          ? "Fix the entry triggers marked in red in Series settings before saving."
          : `Fix the rules before saving. ${ruleProblems[0]}`
      );
      return false;
    }

    setShowSettingsErrors(false);
    setSettingsError(null);
    setSaveError(null);
    setIsSaving(true);
    try {
      await updateSeries({
        id: seriesId,
        name,
        description: description || undefined,
        entryTriggers: toEntryTriggers(triggers),
        entryRules: rules.entryRules ?? null,
        exitRules: rules.exitRules ?? null,
        goalRules: rules.goalRules ?? null,
      });
      return true;
    } catch (error) {
      setSaveError(getErrorMessage(error, "Failed to save series"));
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleStatus = async () => {
    if (seriesData?.status === "active") {
      setActivationError(null);
      setActivationIssues(null);
      await pauseSeries({ id: seriesId });
      return;
    }

    setActivationError(null);
    setActivationIssues(null);
    if (readinessResult && readinessResult.blockers.length > 0) {
      setActivationIssues(readinessResult);
      setActivationError("Activation blocked. Resolve readiness blockers before activating.");
      return;
    }

    try {
      // Activate what is on screen
      if (!(await handleSave())) {
        return;
      }
      await activateSeries({ id: seriesId });
    } catch (error) {
      const parsed = tryParseActivationError(error);
      setActivationError(parsed.message);
      if (parsed.blockers || parsed.warnings) {
        setActivationIssues({
          blockers: parsed.blockers || [],
          warnings: parsed.warnings || [],
          isReady: (parsed.blockers || []).length === 0,
        });
      }
    }
  };

  const handleCreateConnection = async () => {
    if (!connectionFromId || !connectionToId) {
      setConnectionError("Select both source and destination blocks.");
      return;
    }
    if (connectionFromId === connectionToId) {
      setConnectionError("Connection source and destination must be different blocks.");
      return;
    }

    setConnectionError(null);
    await addConnection({
      seriesId,
      fromBlockId: connectionFromId as Id<"seriesBlocks">,
      toBlockId: connectionToId as Id<"seriesBlocks">,
      condition: connectionCondition,
    });
  };

  const handleDeleteConnection = async (connectionId: string) => {
    await removeConnection({ id: connectionId as Id<"seriesConnections"> });
    setSelectedConnectionId(null);
  };

  const handleUpdateConnectionCondition = async (
    connection: SeriesConnection,
    condition: ConnectionCondition
  ) => {
    await addConnection({
      seriesId,
      fromBlockId: connection.fromBlockId as Id<"seriesBlocks">,
      toBlockId: connection.toBlockId as Id<"seriesBlocks">,
      condition,
    });
    await removeConnection({ id: connection._id as Id<"seriesConnections"> });
    setSelectedConnectionId(null);
  };

  const focusIssue = (issue: ReadinessIssue) => {
    if (issue.blockId) {
      setSelectedConnectionId(null);
      setSelectedBlockId(issue.blockId);
    } else {
      setSelectedBlockId(null);
      setSelectedConnectionId(issue.connectionId || null);
    }
  };

  const handleAddBlock = async (type: BlockType) => {
    const blocks = seriesData?.blocks || [];
    const maxY = blocks.reduce((max: number, block) => Math.max(max, block.position.y), 0);

    await addBlock({
      seriesId,
      type,
      position: { x: 200, y: maxY + 150 },
      config: getDefaultConfig(type),
    });
  };

  const handleDeleteBlock = async (blockId: string) => {
    if (!(await appConfirm("Delete this block?"))) return;
    await removeBlock({ id: blockId as Id<"seriesBlocks"> });
    setSelectedBlockId(null);
  };

  const handleUpdateBlockConfig = async (blockId: string, config: Record<string, unknown>) => {
    await updateBlock({
      id: blockId as Id<"seriesBlocks">,
      config,
    });
  };

  if (!seriesData) {
    return (
      <div className="p-8">
        <div className="animate-pulse">
          <div className="h-8 bg-surface-2 rounded w-1/4 mb-4"></div>
          <div className="h-64 bg-surface-2 rounded"></div>
        </div>
      </div>
    );
  }

  const readinessBlockers = readinessResult?.blockers ?? [];
  const readinessWarnings = readinessResult?.warnings ?? [];
  const isReadyForActivation = readinessBlockers.length === 0;

  return (
    <div className="h-full flex flex-col">
      <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-border bg-background/85 px-6 py-4 backdrop-blur">
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/campaigns">
            <Button variant="ghost" size="sm">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div className="min-w-0">
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-auto border-none bg-transparent p-0 text-lg font-semibold shadow-none focus-visible:ring-0"
              placeholder="Series name"
            />
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <Badge
                variant="status"
                dotColor={
                  seriesData.status === "active"
                    ? "open"
                    : seriesData.status === "paused"
                      ? "snoozed"
                      : "neutral"
                }
              >
                {seriesData.status}
              </Badge>
              <span className="label-mono text-muted-foreground">{blocks.length} blocks</span>
              {!isReadyForActivation && (
                <Badge variant="destructive">
                  <AlertTriangle className="h-3 w-3" />
                  {readinessBlockers.length} blocker{readinessBlockers.length === 1 ? "" : "s"}
                </Badge>
              )}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            onClick={() => {
              void handleSave();
            }}
            disabled={isSaving}
          >
            <Save className="h-4 w-4 mr-2" />
            {isSaving ? "Saving..." : "Save"}
          </Button>
          <Button
            variant="outline"
            onClick={handleToggleStatus}
            disabled={seriesData.status !== "active" && !isReadyForActivation}
            title={
              seriesData.status !== "active" && !isReadyForActivation
                ? "Resolve readiness blockers before activation"
                : undefined
            }
          >
            {seriesData.status === "active" ? (
              <>
                <Pause className="h-4 w-4 mr-2" />
                Pause
              </>
            ) : (
              <>
                <Play className="h-4 w-4 mr-2" />
                Activate
              </>
            )}
          </Button>
        </div>
      </div>

      {(saveError || settingsError || activationError || connectionError) && (
        <div className="border-b border-border px-6 py-3">
          <Alert variant="destructive" className="space-y-1">
            <AlertDescription className="space-y-1 text-foreground">
              {saveError && <p>{saveError}</p>}
              {settingsError && <p>{settingsError}</p>}
              {activationError && <p>{activationError}</p>}
              {connectionError && <p>{connectionError}</p>}
            </AlertDescription>
          </Alert>
        </div>
      )}

      <div className="flex-1 flex overflow-hidden">
        <SeriesEditorSidebar
          blocks={blocks}
          connections={connections}
          blockMap={blockMap}
          selectedConnectionId={selectedConnectionId}
          connectionFromId={connectionFromId}
          connectionToId={connectionToId}
          connectionCondition={connectionCondition}
          readinessResult={readinessResult}
          readinessBlockers={readinessBlockers}
          readinessWarnings={readinessWarnings}
          stats={stats ?? undefined}
          onAddBlock={(type) => {
            void handleAddBlock(type);
          }}
          onConnectionFromIdChange={setConnectionFromId}
          onConnectionToIdChange={setConnectionToId}
          onConnectionConditionChange={setConnectionCondition}
          onCreateConnection={() => {
            void handleCreateConnection();
          }}
          onSelectConnection={(connectionId) => {
            setSelectedConnectionId(connectionId);
            setSelectedBlockId(null);
          }}
          onDeleteConnection={(connectionId) => {
            void handleDeleteConnection(connectionId);
          }}
          onFocusIssue={focusIssue}
        />
        <SeriesEditorCanvas
          blocks={blocks}
          connections={connections}
          blockMap={blockMap}
          selectedBlockId={selectedBlockId}
          selectedConnectionId={selectedConnectionId}
          readinessBlockers={readinessBlockers}
          readinessWarnings={readinessWarnings}
          onSelectBlock={(blockId) => {
            setSelectedBlockId(blockId);
            setSelectedConnectionId(null);
          }}
        />
        <SeriesEditorInspector
          selectedConnection={selectedConnection}
          selectedBlock={selectedBlock}
          selectedBlockConnections={selectedBlockConnections}
          blockMap={blockMap}
          onDeleteConnection={(connectionId) => {
            void handleDeleteConnection(connectionId);
          }}
          onUpdateConnectionCondition={(connection, condition) => {
            void handleUpdateConnectionCondition(connection, condition);
          }}
          onDeleteBlock={(blockId) => {
            void handleDeleteBlock(blockId);
          }}
          onUpdateBlockConfig={(blockId, config) => {
            void handleUpdateBlockConfig(blockId, config);
          }}
          onSelectConnection={setSelectedConnectionId}
          onSelectBlock={setSelectedBlockId}
          onShowSettings={() => {
            setSelectedBlockId(null);
            setSelectedConnectionId(null);
          }}
          eventNames={eventNames ?? []}
          settingsPanel={
            isHydrated ? (
              <SeriesSettingsPanel
                triggers={triggers}
                onTriggersChange={setTriggers}
                triggerErrors={triggerErrors}
                rules={rules}
                onRuleChange={(key, rule) => setRules((current) => ({ ...current, [key]: rule }))}
                showErrors={showSettingsErrors}
                eventNames={eventNames ?? []}
                workspaceId={activeWorkspace?._id}
              />
            ) : null
          }
        />
      </div>
    </div>
  );
}

export default function SeriesPage() {
  return (
    <AppLayout>
      <PermissionGate permission="settings.workspace" feature="campaigns">
        <SeriesEditor />
      </PermissionGate>
    </AppLayout>
  );
}
