"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { appConfirm } from "@/lib/appConfirm";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout, AppPageShell } from "@/components/AppLayout";
import { PermissionGate } from "@/components/PermissionGate";
import { NameDialog } from "@/components/NameDialog";
import {
  Badge,
  Button,
  DataTableShell,
  EmptyState,
  Input,
  PageHeader,
  type BadgeDotColor,
} from "@answel/ui";
import { Pencil, Trash2, Play, Pause, Search, CheckSquare } from "lucide-react";
import Link from "next/link";
import type { Id } from "@answel/convex/dataModel";
import type { ChecklistStatus } from "./checklistTypes";
import { useChecklistsPageConvex } from "./hooks/useChecklistsPageConvex";

const SELECT_CLASS =
  "h-9 rounded-lg border border-border bg-surface px-3 text-sm text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function statusDot(status: string): BadgeDotColor {
  switch (status) {
    case "active":
      return "open";
    case "archived":
      return "error";
    default:
      return "neutral";
  }
}

function ChecklistsContent() {
  const router = useRouter();
  const { activeWorkspace } = useAuth();
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | ChecklistStatus>("all");
  const [isNameDialogOpen, setIsNameDialogOpen] = useState(false);
  const { checklists, createChecklist, deleteChecklist, updateChecklist } =
    useChecklistsPageConvex({
      workspaceId: activeWorkspace?._id,
      statusFilter,
    });

  const handleCreate = async (name: string) => {
    if (!activeWorkspace?._id) return;
    const checklistId = await createChecklist({
      workspaceId: activeWorkspace._id,
      name,
      tasks: [
        {
          id: crypto.randomUUID(),
          title: "First task",
          completionType: "manual",
        },
      ],
    });
    router.push(`/checklists/${checklistId}`);
  };

  const handleDelete = async (id: Id<"checklists">) => {
    if (await appConfirm("Are you sure you want to delete this checklist?")) {
      await deleteChecklist({ id });
    }
  };

  const handleToggleStatus = async (checklist: NonNullable<typeof checklists>[number]) => {
    if (checklist.status === "active") {
      await updateChecklist({ id: checklist._id, status: "draft" });
    } else {
      await updateChecklist({ id: checklist._id, status: "active" });
    }
  };

  const filteredChecklists = checklists?.filter((cl: NonNullable<typeof checklists>[number]) =>
    cl.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <AppPageShell className="h-full overflow-y-auto">
      <PageHeader
        ambient
        eyebrow="ENGAGE"
        title="Checklists"
        description="Guide users through onboarding with task lists."
        actions={
          <Button onClick={() => setIsNameDialogOpen(true)}>
            <CheckSquare className="mr-2 h-4 w-4" aria-hidden="true" />
            New Checklist
          </Button>
        }
      />

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            placeholder="Search checklists..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
          className={SELECT_CLASS}
          aria-label="Filter by status"
        >
          <option value="all">All Status</option>
          <option value="draft">Draft</option>
          <option value="active">Active</option>
          <option value="archived">Archived</option>
        </select>
      </div>

      <div className="mt-6">
        {filteredChecklists?.length === 0 ? (
          <EmptyState
            icon={<CheckSquare />}
            title="No checklists yet"
            description="Create your first checklist to guide users through onboarding."
            action={
              <Button onClick={() => setIsNameDialogOpen(true)}>
                <CheckSquare className="mr-2 h-4 w-4" aria-hidden="true" />
                Create Checklist
              </Button>
            }
          />
        ) : (
          <DataTableShell>
            <table>
              <thead>
                <tr>
                  <th className="text-left">Name</th>
                  <th className="text-left">Tasks</th>
                  <th className="text-left">Status</th>
                  <th className="text-left">Created</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredChecklists?.map((checklist: NonNullable<typeof checklists>[number]) => (
                  <tr key={checklist._id}>
                    <td>
                      <Link href={`/checklists/${checklist._id}`} className="group block min-w-0">
                        <div className="font-medium text-foreground group-hover:text-primary">
                          {checklist.name}
                        </div>
                        {checklist.description && (
                          <div className="max-w-md truncate text-sm text-muted-foreground">
                            {checklist.description}
                          </div>
                        )}
                      </Link>
                    </td>
                    <td className="text-sm text-muted-foreground">
                      {checklist.tasks.length} task{checklist.tasks.length !== 1 ? "s" : ""}
                    </td>
                    <td>
                      <Badge variant="status" dotColor={statusDot(checklist.status)}>
                        {checklist.status}
                      </Badge>
                    </td>
                    <td className="font-mono text-xs tabular-nums text-muted-foreground">
                      {new Date(checklist.createdAt).toLocaleDateString()}
                    </td>
                    <td>
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleToggleStatus(checklist)}
                          title={checklist.status === "active" ? "Deactivate" : "Activate"}
                        >
                          {checklist.status === "active" ? (
                            <Pause className="h-4 w-4" />
                          ) : (
                            <Play className="h-4 w-4" />
                          )}
                        </Button>
                        <Link href={`/checklists/${checklist._id}`}>
                          <Button variant="ghost" size="sm" title="Edit">
                            <Pencil className="h-4 w-4" />
                          </Button>
                        </Link>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDelete(checklist._id)}
                          className="text-status-error hover:text-status-error"
                          title="Delete"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DataTableShell>
        )}
      </div>

      {isNameDialogOpen && (
        <NameDialog
          title="New Checklist"
          placeholder="e.g., Onboarding checklist"
          submitLabel="Create Checklist"
          onSubmit={handleCreate}
          onClose={() => setIsNameDialogOpen(false)}
        />
      )}
    </AppPageShell>
  );
}

export default function ChecklistsPage() {
  return (
    <AppLayout>
      <PermissionGate permission="checklists.manage" feature="checklists">
        <ChecklistsContent />
      </PermissionGate>
    </AppLayout>
  );
}
