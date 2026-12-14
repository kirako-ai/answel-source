"use client";

import { useEffect, useState, type FormEvent } from "react";
import { appConfirm } from "@/lib/appConfirm";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout, AppPageShell } from "@/components/AppLayout";
import { PermissionGate } from "@/components/PermissionGate";
import {
  Alert,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Input,
  PageHeader,
  Textarea,
  toast,
  type BadgeDotColor,
} from "@answel/ui";
import { scoreSelectorQuality, type SelectorQualityMetadata, getErrorMessage } from "@answel/web-shared";
import {
  Plus,
  Pencil,
  Trash2,
  Search,
  Info,
  MousePointer2,
  ExternalLink,
  Play,
  Pause,
} from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import {
  type TooltipListItem,
  type TriggerType,
  useTooltipsConvex,
} from "./hooks/useTooltipsConvex";

const SELECT_CLASS =
  "h-9 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function statusDot(status: string | undefined): BadgeDotColor {
  return status === "active" ? "open" : "neutral";
}

interface TooltipFormData {
  name: string;
  elementSelector: string;
  content: string;
  triggerType: TriggerType;
}

function TooltipsContent() {
  const { activeWorkspace } = useAuth();
  const [searchQuery, setSearchQuery] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<Id<"tooltips"> | null>(null);
  const [formData, setFormData] = useState<TooltipFormData>({
    name: "",
    elementSelector: "",
    content: "",
    triggerType: "hover",
  });
  const [isPickerModalOpen, setIsPickerModalOpen] = useState(false);
  const [pickerUrl, setPickerUrl] = useState("");
  const [isPollingSession, setIsPollingSession] = useState(false);
  const [activeSessionToken, setActiveSessionToken] = useState<string | null>(null);
  const [pendingSelectorQuality, setPendingSelectorQuality] =
    useState<SelectorQualityMetadata | null>(null);
  const {
    authoringSession,
    createAuthoringSession,
    createTooltip,
    deleteTooltip,
    tooltips,
    updateTooltip,
  } = useTooltipsConvex({
    workspaceId: activeWorkspace?._id,
    activeSessionToken,
  });

  const handleOpenModal = (tooltip?: TooltipListItem) => {
    if (tooltip) {
      setEditingId(tooltip._id);
      setFormData({
        name: tooltip.name,
        elementSelector: tooltip.elementSelector,
        content: tooltip.content,
        triggerType: tooltip.triggerType,
      });
      setPendingSelectorQuality(tooltip.selectorQuality ?? null);
    } else {
      setEditingId(null);
      setFormData({
        name: "",
        elementSelector: "",
        content: "",
        triggerType: "hover",
      });
      setPendingSelectorQuality(null);
    }
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setEditingId(null);
    setFormData({
      name: "",
      elementSelector: "",
      content: "",
      triggerType: "hover",
    });
    setPendingSelectorQuality(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace?._id) return;

    const selectorQuality =
      pendingSelectorQuality ?? scoreSelectorQuality(formData.elementSelector);

    try {
      if (editingId) {
        await updateTooltip({
          id: editingId,
          name: formData.name,
          elementSelector: formData.elementSelector,
          selectorQuality,
          content: formData.content,
          triggerType: formData.triggerType,
        });
      } else {
        await createTooltip({
          workspaceId: activeWorkspace._id,
          name: formData.name,
          elementSelector: formData.elementSelector,
          selectorQuality,
          content: formData.content,
          triggerType: formData.triggerType,
        });
      }
      handleCloseModal();
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to save tooltip"));
    }
  };

  const handleToggleStatus = async (tooltip: TooltipListItem) => {
    try {
      await updateTooltip({
        id: tooltip._id,
        status: tooltip.status === "draft" ? "active" : "draft",
      });
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to update tooltip"));
    }
  };

  const handleDelete = async (id: Id<"tooltips">) => {
    if (await appConfirm("Are you sure you want to delete this tooltip?")) {
      await deleteTooltip({ id });
    }
  };

  const handleOpenVisualPicker = () => {
    const defaultUrl = activeWorkspace?.allowedOrigins?.[0] || "";
    setPickerUrl(defaultUrl.replace(/^\*\./, "https://"));
    setIsPickerModalOpen(true);
  };

  const handleStartVisualPicker = async () => {
    if (!activeWorkspace?._id || !pickerUrl) return;

    try {
      const { token } = await createAuthoringSession({
        workspaceId: activeWorkspace._id,
        tooltipId: editingId || undefined,
      });

      setActiveSessionToken(token);
      setIsPollingSession(true);
      setIsPickerModalOpen(false);

      // Open the customer site with the authoring token
      const url = new URL(pickerUrl);
      url.searchParams.set("answel_tooltip_authoring", token);
      window.open(url.toString(), "_blank");
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to start visual picker"));
    }
  };

  // Poll for session completion
  useEffect(() => {
    if (!isPollingSession || !authoringSession) return;

    if (authoringSession.status === "completed" && authoringSession.selectedSelector) {
      setFormData((prev) => ({
        ...prev,
        elementSelector: authoringSession.selectedSelector || "",
      }));
      setPendingSelectorQuality(authoringSession.selectedSelectorQuality ?? null);
      setIsPollingSession(false);
      setActiveSessionToken(null);
    }
    if (authoringSession.status === "expired") {
      setIsPollingSession(false);
      setActiveSessionToken(null);
      toast.info("Visual picker session expired. Please start a new picker session.");
    }
  }, [authoringSession, isPollingSession]);

  const currentSelectorQuality =
    formData.elementSelector.trim().length > 0
      ? (pendingSelectorQuality ?? scoreSelectorQuality(formData.elementSelector))
      : null;

  const filteredTooltips = tooltips?.filter(
    (tooltip: TooltipListItem) =>
      tooltip.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      tooltip.content.toLowerCase().includes(searchQuery.toLowerCase()) ||
      tooltip.elementSelector.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const getTriggerLabel = (trigger: TriggerType) => {
    switch (trigger) {
      case "hover":
        return "On Hover";
      case "click":
        return "On Click (Beacon)";
      case "auto":
        return "Auto Show";
    }
  };

  return (
    <AppPageShell className="h-full overflow-y-auto">
      <PageHeader
        ambient
        eyebrow="ENGAGE"
        title={<span data-testid="tooltips-page-heading">Tooltips</span>}
        description="Contextual hints attached to the elements of your product."
        actions={
          <Button data-testid="tooltips-new-button" onClick={() => handleOpenModal()}>
            <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
            New Tooltip
          </Button>
        }
      />

      <div className="mt-6 flex items-center gap-3">
        <div className="relative w-full max-w-xs">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            data-testid="tooltips-search-input"
            placeholder="Search tooltips..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9"
          />
        </div>
      </div>

      <div className="mt-6">
        {filteredTooltips?.length === 0 ? (
          <EmptyState
            icon={<Info />}
            title="No tooltips yet"
            description="Create tooltips to provide contextual help on your pages."
            action={
              <Button onClick={() => handleOpenModal()}>
                <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
                Create Tooltip
              </Button>
            }
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {filteredTooltips?.map((tooltip: TooltipListItem) => (
              <div
                key={tooltip._id}
                data-testid={`tooltip-card-${tooltip._id}`}
                className="terminal-card-interactive rounded-2xl border border-border p-4"
              >
                <div className="mb-3 flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-2">
                    <h3 className="truncate font-medium text-foreground">{tooltip.name}</h3>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant="status"
                        dotColor={statusDot(tooltip.status)}
                        data-testid={`tooltip-status-${tooltip._id}`}
                      >
                        {tooltip.status === "draft" ? "draft" : "active"}
                      </Badge>
                      <Badge variant="outline">{getTriggerLabel(tooltip.triggerType)}</Badge>
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <Button
                      data-testid={`tooltip-toggle-status-${tooltip._id}`}
                      variant="ghost"
                      size="sm"
                      onClick={() => handleToggleStatus(tooltip)}
                      title={tooltip.status === "draft" ? "Activate" : "Deactivate"}
                    >
                      {tooltip.status === "draft" ? (
                        <Play className="h-4 w-4" />
                      ) : (
                        <Pause className="h-4 w-4" />
                      )}
                    </Button>
                    <Button
                      data-testid={`tooltip-edit-${tooltip._id}`}
                      variant="ghost"
                      size="sm"
                      onClick={() => handleOpenModal(tooltip)}
                      title="Edit"
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      data-testid={`tooltip-delete-${tooltip._id}`}
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDelete(tooltip._id)}
                      className="text-status-error hover:text-status-error"
                      title="Delete"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
                <p className="mb-2 line-clamp-2 text-sm text-muted-foreground">{tooltip.content}</p>
                <p className="truncate font-mono text-xs text-muted-foreground/80">
                  {tooltip.elementSelector}
                </p>
                {tooltip.selectorQuality && (
                  <div
                    className="mt-3 text-xs text-muted-foreground"
                    data-testid={`tooltip-quality-${tooltip._id}`}
                  >
                    Quality:{" "}
                    <span className="font-medium text-foreground">
                      {tooltip.selectorQuality.grade} ({tooltip.selectorQuality.score})
                    </span>
                    {tooltip.selectorQuality.warnings.length > 0 && (
                      <span className="ml-2 text-status-snoozed">
                        {tooltip.selectorQuality.warnings.length} warning
                        {tooltip.selectorQuality.warnings.length > 1 ? "s" : ""}
                      </span>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <Dialog
        open={isModalOpen}
        onOpenChange={(open) => {
          if (!open) handleCloseModal();
        }}
      >
        <DialogContent className="max-w-lg" data-testid="tooltip-modal" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>{editingId ? "Edit Tooltip" : "New Tooltip"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="grid gap-4" data-testid="tooltip-form">
            <div className="grid gap-1.5">
              <label className="text-sm font-medium text-foreground">Name</label>
              <Input
                data-testid="tooltip-name-input"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="e.g., Dashboard Help"
                required
              />
            </div>
            <div className="grid gap-1.5">
              <label className="text-sm font-medium text-foreground">Element Selector</label>
              <div className="flex gap-2">
                <Input
                  data-testid="tooltip-selector-input"
                  value={formData.elementSelector}
                  onChange={(e) => {
                    setFormData({ ...formData, elementSelector: e.target.value });
                    setPendingSelectorQuality(null);
                  }}
                  placeholder="#help-button or .nav-item"
                  className="flex-1 font-mono"
                  required
                />
                <Button
                  data-testid="tooltip-pick-element-button"
                  type="button"
                  variant="outline"
                  onClick={handleOpenVisualPicker}
                  className="shrink-0"
                >
                  <MousePointer2 className="mr-2 h-4 w-4" aria-hidden="true" />
                  Pick Element
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                CSS selector for the element to attach the tooltip to, or use the visual picker
              </p>
              {isPollingSession && (
                <Alert
                  className="mt-1 flex items-center gap-2 py-2.5 text-sm"
                  data-testid="tooltip-picker-pending"
                >
                  <span
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-primary border-t-transparent"
                  />
                  Waiting for element selection... Complete the selection in the opened tab.
                </Alert>
              )}
              {currentSelectorQuality && (
                <Alert
                  variant={
                    currentSelectorQuality.grade === "poor" || currentSelectorQuality.grade === "fair"
                      ? "warning"
                      : "success"
                  }
                  className="mt-1 py-2.5 text-xs"
                  data-testid="tooltip-selector-quality-warning"
                >
                  <div className="font-medium text-foreground">
                    Selector quality: {currentSelectorQuality.grade} (
                    {currentSelectorQuality.score})
                  </div>
                  {currentSelectorQuality.warnings.length > 0 && (
                    <ul className="mt-1 list-disc space-y-1 pl-4 text-muted-foreground">
                      {currentSelectorQuality.warnings.map((warning) => (
                        <li key={warning}>{warning}</li>
                      ))}
                    </ul>
                  )}
                </Alert>
              )}
            </div>
            <div className="grid gap-1.5">
              <label className="text-sm font-medium text-foreground">Content</label>
              <Textarea
                data-testid="tooltip-content-input"
                value={formData.content}
                onChange={(e) => setFormData({ ...formData, content: e.target.value })}
                placeholder="Helpful information about this feature..."
                rows={3}
                required
              />
            </div>
            <div className="grid gap-1.5">
              <label className="text-sm font-medium text-foreground">Trigger Type</label>
              <select
                data-testid="tooltip-trigger-select"
                value={formData.triggerType}
                onChange={(e) =>
                  setFormData({ ...formData, triggerType: e.target.value as TriggerType })
                }
                className={SELECT_CLASS}
              >
                <option value="hover">On Hover</option>
                <option value="click">On Click (Beacon)</option>
                <option value="auto">Auto Show</option>
              </select>
              <p className="text-xs text-muted-foreground">
                {formData.triggerType === "hover" &&
                  "Tooltip appears when user hovers over the element"}
                {formData.triggerType === "click" &&
                  "A beacon animation draws attention; clicking shows the tooltip"}
                {formData.triggerType === "auto" &&
                  "Tooltip appears automatically when the element is visible"}
              </p>
            </div>
            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={handleCloseModal}>
                Cancel
              </Button>
              <Button data-testid="tooltip-save-button" type="submit">
                {editingId ? "Save Changes" : "Create Tooltip"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={isPickerModalOpen} onOpenChange={setIsPickerModalOpen}>
        <DialogContent className="max-w-md" data-testid="tooltip-picker-modal">
          <DialogHeader>
            <DialogTitle>Pick Element Visually</DialogTitle>
            <DialogDescription>
              Enter the URL of your website where you want to pick an element. The page will open
              in a new tab with the visual picker enabled.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <div className="grid gap-1.5">
              <label className="text-sm font-medium text-foreground">Website URL</label>
              <Input
                data-testid="tooltip-picker-url-input"
                value={pickerUrl}
                onChange={(e) => setPickerUrl(e.target.value)}
                placeholder="https://your-website.com"
                type="url"
              />
            </div>
            <Alert variant="warning" className="text-sm">
              <strong className="text-foreground">Note:</strong> Make sure the answel widget is
              installed on this page for the visual picker to work.
            </Alert>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIsPickerModalOpen(false)}>
                Cancel
              </Button>
              <Button
                data-testid="tooltip-picker-open-button"
                onClick={handleStartVisualPicker}
                disabled={!pickerUrl}
              >
                <ExternalLink className="mr-2 h-4 w-4" aria-hidden="true" />
                Open Visual Picker
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>
    </AppPageShell>
  );
}

export default function TooltipsPage() {
  return (
    <AppLayout>
      <PermissionGate permission="settings.workspace" feature="tooltips">
        <TooltipsContent />
      </PermissionGate>
    </AppLayout>
  );
}
