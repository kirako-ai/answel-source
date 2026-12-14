"use client";

import { useState } from "react";
import { Button, Input, Tooltip, TooltipContent, TooltipTrigger, cn } from "@answel/ui";
import { ChevronsUpDown, Layers, Plus, Check } from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import { useAuth } from "@/contexts/AuthContext";
import { useWorkspaceSelectorConvex } from "@/components/hooks/useWorkspaceSelectorConvex";

const ROLE_LABELS: Record<string, string> = {
  owner: "Owner",
  admin: "Admin",
  agent: "Agent",
  viewer: "Viewer",
};

function WorkspaceIconBadge({
  size = "md",
  logoUrl,
  name,
}: {
  size?: "sm" | "md";
  logoUrl?: string;
  name?: string;
}): React.JSX.Element {
  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-surface-2 text-muted-foreground shadow-[inset_0_1px_0_var(--card-highlight)]",
        size === "md" ? "h-8 w-8" : "h-6 w-6 rounded-md"
      )}
      aria-hidden={logoUrl ? undefined : "true"}
    >
      {logoUrl ? (
        <img
          src={logoUrl}
          alt={name ?? "Workspace"}
          className="h-full w-full rounded-lg object-cover"
        />
      ) : (
        <Layers className={size === "md" ? "h-4 w-4" : "h-3.5 w-3.5"} />
      )}
    </span>
  );
}

interface WorkspaceSelectorProps {
  /** Icon rail mode: only the monogram, with the name in a tooltip. */
  collapsed?: boolean;
}

export function WorkspaceSelector({
  collapsed = false,
}: WorkspaceSelectorProps): React.JSX.Element | null {
  const { workspaces, activeWorkspace, switchWorkspace } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newWorkspaceName, setNewWorkspaceName] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const { createWorkspace } = useWorkspaceSelectorConvex();
  const handleSelect = async (workspaceId: Id<"workspaces">) => {
    if (workspaceId !== activeWorkspace?._id) {
      await switchWorkspace(workspaceId);
    }
    setIsOpen(false);
  };

  const handleCreateWorkspace = async () => {
    if (!newWorkspaceName.trim()) return;

    setIsCreating(true);
    try {
      const workspaceId = await createWorkspace({ name: newWorkspaceName.trim() });
      await switchWorkspace(workspaceId);
      setNewWorkspaceName("");
      setShowCreateForm(false);
      setIsOpen(false);
      window.location.reload();
    } catch (error) {
      console.error("Failed to create workspace:", error);
    } finally {
      setIsCreating(false);
    }
  };

  if (!activeWorkspace) {
    return null;
  }

  const roleLabel = ROLE_LABELS[activeWorkspace.role] ?? "Member";

  const trigger = (
    <button
      type="button"
      onClick={() => setIsOpen(!isOpen)}
      aria-expanded={isOpen}
      aria-label={collapsed ? `Workspace: ${activeWorkspace.name}` : undefined}
      data-testid="workspace-selector-trigger"
      className={cn(
        "group flex items-center rounded-lg text-left transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
        collapsed
          ? "mx-auto justify-center p-1 hover:bg-surface-2"
          : "w-full gap-2.5 p-1.5 hover:bg-surface-2",
        isOpen && "bg-surface-2"
      )}
    >
      <WorkspaceIconBadge logoUrl={activeWorkspace.logoUrl} name={activeWorkspace.name} />
      {!collapsed && (
        <>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-[13px] font-medium leading-tight text-foreground">
              {activeWorkspace.name}
            </span>
            <span className="truncate text-[11px] leading-tight text-muted-foreground">
              {roleLabel}
            </span>
          </span>
          <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground" />
        </>
      )}
    </button>
  );

  return (
    <div className="relative">
      {collapsed ? (
        <Tooltip>
          <TooltipTrigger asChild>{trigger}</TooltipTrigger>
          <TooltipContent side="right">{activeWorkspace.name}</TooltipContent>
        </Tooltip>
      ) : (
        trigger
      )}

      {isOpen && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => {
              setIsOpen(false);
              setShowCreateForm(false);
            }}
          />
          <div className="absolute left-0 top-full z-50 mt-1.5 w-64 rounded-xl border border-border bg-popover shadow-[var(--elevated-shadow)]">
            <div className="p-2">
              <p className="label-mono px-2 py-1 text-muted-foreground">Workspaces</p>
              {workspaces.map((workspace) => (
                <button
                  key={workspace._id}
                  type="button"
                  aria-current={workspace._id === activeWorkspace._id ? "true" : undefined}
                  onClick={() => handleSelect(workspace._id)}
                  className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm hover:bg-surface-2"
                >
                  <WorkspaceIconBadge size="sm" logoUrl={workspace.logoUrl} name={workspace.name} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate">{workspace.name}</p>
                    <p className="truncate font-mono text-[10px] text-muted-foreground">
                      {workspace._id}
                    </p>
                  </div>
                  {workspace._id === activeWorkspace._id && (
                    <Check className="h-4 w-4 text-primary flex-shrink-0" />
                  )}
                </button>
              ))}
            </div>

            <div className="border-t border-border p-2">
              {showCreateForm ? (
                <div className="space-y-2">
                  <Input
                    value={newWorkspaceName}
                    onChange={(e) => setNewWorkspaceName(e.target.value)}
                    placeholder="Workspace name"
                    className="h-8 text-sm"
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        handleCreateWorkspace();
                      }
                    }}
                  />
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      className="flex-1"
                      onClick={handleCreateWorkspace}
                      disabled={isCreating || !newWorkspaceName.trim()}
                    >
                      {isCreating ? "Creating..." : "Create"}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setShowCreateForm(false);
                        setNewWorkspaceName("");
                      }}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowCreateForm(true)}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-muted-foreground hover:bg-surface-2 hover:text-foreground"
                >
                  <Plus className="h-4 w-4" />
                  <span>Create workspace</span>
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
