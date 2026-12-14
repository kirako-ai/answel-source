"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Edit2, Layers, Plus, Trash2, Users } from "lucide-react";
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Card,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Input,
} from "@answel/ui";
import type { Id } from "@answel/convex/dataModel";
import { getErrorMessage } from "@answel/web-shared";
import { useAuth } from "@/contexts/AuthContext";
import { AudienceRuleBuilder, type AudienceRule } from "@/components/AudienceRuleBuilder";
import {
  toInlineAudienceRule,
  toInlineAudienceRuleFromBuilder,
  type InlineAudienceRule,
} from "@/lib/audienceRules";
import {
  useDeleteSegmentConvex,
  useSegmentCardConvex,
  useSegmentModalConvex,
  useSegmentsListConvex,
} from "./hooks/useSegmentsPageConvex";

type SegmentAudienceRulesInput = InlineAudienceRule;

/** Segment list with create, edit and delete dialogs. Shared by /segments and /contacts. */
export function SegmentsWorkspace(): React.JSX.Element {
  const { activeWorkspace } = useAuth();
  const workspaceId = activeWorkspace?._id;
  const { segments } = useSegmentsListConvex(workspaceId);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingSegment, setEditingSegment] = useState<Id<"segments"> | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<Id<"segments"> | null>(null);

  return (
    <div className="space-y-4" data-testid="segment-list">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Reusable audience segments for targeting across features.
        </p>
        <Button onClick={() => setIsCreateOpen(true)}>
          <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
          Create Segment
        </Button>
      </div>

      {segments === undefined ? (
        <p className="py-8 text-center text-sm text-muted-foreground">Loading...</p>
      ) : segments.length === 0 ? (
        <EmptyState
          icon={<Layers />}
          title="No segments yet"
          description="Create your first segment to reuse targeting rules across tours, surveys, and messages."
        />
      ) : (
        <div className="grid gap-3">
          {workspaceId
            ? segments.map((segment) => (
                <SegmentCard
                  key={segment._id}
                  segment={segment}
                  workspaceId={workspaceId}
                  onEdit={() => setEditingSegment(segment._id)}
                  onDelete={() => setDeleteConfirmId(segment._id)}
                />
              ))
            : null}
        </div>
      )}

      {workspaceId ? (
        <SegmentDialog
          key={editingSegment ?? "create"}
          workspaceId={workspaceId}
          segmentId={editingSegment ?? undefined}
          open={isCreateOpen || editingSegment !== null}
          onClose={() => {
            setIsCreateOpen(false);
            setEditingSegment(null);
          }}
        />
      ) : null}

      {deleteConfirmId ? (
        <DeleteSegmentDialog segmentId={deleteConfirmId} onClose={() => setDeleteConfirmId(null)} />
      ) : null}
    </div>
  );
}

function SegmentCard({
  segment,
  workspaceId,
  onEdit,
  onDelete,
}: {
  segment: { _id: Id<"segments">; name: string; description?: string; audienceRules: unknown };
  workspaceId: Id<"workspaces">;
  onEdit: () => void;
  onDelete: () => void;
}): React.JSX.Element {
  const parsedAudienceRules = toInlineAudienceRule(segment.audienceRules);
  const { preview, usage } = useSegmentCardConvex(
    workspaceId,
    segment._id,
    parsedAudienceRules as SegmentAudienceRulesInput | null
  );

  return (
    <Card data-testid="segment-card" className="terminal-card-interactive p-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-medium">{segment.name}</h3>
          {segment.description ? (
            <p className="mt-1 text-sm text-muted-foreground">{segment.description}</p>
          ) : null}
          <div className="mt-3 flex flex-wrap items-center gap-3">
            {preview ? (
              <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                <Users className="h-4 w-4" aria-hidden="true" />
                <span className="font-mono tabular-nums text-foreground">{preview.matching}</span>
                of
                <span className="font-mono tabular-nums text-foreground">{preview.total}</span>
                contacts
              </span>
            ) : null}
            {usage && usage.length > 0 ? (
              <Badge variant="status" dotColor="open">
                {usage.length} {usage.length === 1 ? "feature" : "features"}
              </Badge>
            ) : null}
          </div>
        </div>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" onClick={onEdit} aria-label={`Edit ${segment.name}`}>
            <Edit2 className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={onDelete}
            aria-label={`Delete ${segment.name}`}
            className="text-status-error hover:text-status-error"
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </Card>
  );
}

function SegmentDialog({
  workspaceId,
  segmentId,
  open,
  onClose,
}: {
  workspaceId: Id<"workspaces">;
  segmentId?: Id<"segments">;
  open: boolean;
  onClose: () => void;
}): React.JSX.Element {
  const { createSegment, eventNames, existingSegment, updateSegment } = useSegmentModalConvex(
    workspaceId,
    segmentId
  );

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [audienceRules, setAudienceRules] = useState<InlineAudienceRule | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (existingSegment) {
      setName(existingSegment.name);
      setDescription(existingSegment.description ?? "");
      setAudienceRules(toInlineAudienceRule(existingSegment.audienceRules));
    }
  }, [existingSegment]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setError("Name is required");
      return;
    }
    if (!audienceRules) {
      setError("Audience rules are required");
      return;
    }

    setIsSubmitting(true);
    setError(null);
    const mutationAudienceRules = audienceRules as Parameters<
      typeof createSegment
    >[0]["audienceRules"];

    try {
      if (segmentId) {
        await updateSegment({
          id: segmentId,
          name: name.trim(),
          description: description.trim() || undefined,
          audienceRules: mutationAudienceRules,
        });
      } else {
        await createSegment({
          workspaceId,
          name: name.trim(),
          description: description.trim() || undefined,
          audienceRules: mutationAudienceRules,
        });
      }
      onClose();
    } catch (err) {
      setError(getErrorMessage(err, "Failed to save segment"));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent className="max-w-2xl">
        <form onSubmit={handleSubmit} className="grid gap-5">
          <DialogHeader>
            <DialogTitle>{segmentId ? "Edit Segment" : "Create Segment"}</DialogTitle>
            <DialogDescription>
              Contacts matching these rules can be targeted from tours, surveys and messages.
            </DialogDescription>
          </DialogHeader>

          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          <div className="grid gap-2">
            <label htmlFor="segment-name" className="label-mono text-muted-foreground">
              Name
            </label>
            <Input
              id="segment-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g., Power Users, Trial Users"
              required
            />
          </div>

          <div className="grid gap-2">
            <label htmlFor="segment-description" className="label-mono text-muted-foreground">
              Description (optional)
            </label>
            <Input
              id="segment-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Describe who this segment includes"
            />
          </div>

          <div className="grid gap-2">
            <span className="label-mono text-muted-foreground">Audience Rules</span>
            <AudienceRuleBuilder
              value={audienceRules}
              onChange={(rule: AudienceRule | null) =>
                setAudienceRules(toInlineAudienceRuleFromBuilder(rule))
              }
              workspaceId={workspaceId}
              eventNames={eventNames || []}
              showSegmentSelector={false}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Saving..." : segmentId ? "Save Changes" : "Create Segment"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DeleteSegmentDialog({
  segmentId,
  onClose,
}: {
  segmentId: Id<"segments">;
  onClose: () => void;
}): React.JSX.Element {
  const { deleteSegment, segment, usage } = useDeleteSegmentConvex(segmentId);
  const [isDeleting, setIsDeleting] = useState(false);

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      await deleteSegment({ id: segmentId });
      onClose();
    } catch (err) {
      console.error("Failed to delete segment:", err);
    } finally {
      setIsDeleting(false);
    }
  };

  const hasUsage = Boolean(usage && usage.length > 0);

  return (
    <Dialog open onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Delete Segment</DialogTitle>
          <DialogDescription>
            {hasUsage
              ? "This segment is in use."
              : `Are you sure you want to delete "${segment?.name ?? "this segment"}"? This action cannot be undone.`}
          </DialogDescription>
        </DialogHeader>

        {hasUsage ? (
          <Alert variant="warning">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            <AlertDescription>
              Deleting it will affect the following features:
              <ul className="mt-2 space-y-1">
                {usage?.map((item, index) => (
                  <li key={index}>
                    <span className="font-mono text-xs">{item.type}</span>: {item.name}
                  </li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        ) : null}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={handleDelete} disabled={isDeleting}>
            {isDeleting ? "Deleting..." : "Delete Segment"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
