"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { appConfirm } from "@/lib/appConfirm";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout, AppPageShell } from "@/components/AppLayout";
import { PermissionGate } from "@/components/PermissionGate";
import {
  Badge,
  Button,
  DataTableShell,
  EmptyState,
  Input,
  PageHeader,
  type BadgeDotColor,
} from "@answel/ui";
import { Plus, Pencil, Trash2, Copy, Play, Pause, Search, ClipboardList } from "lucide-react";
import Link from "next/link";
import type { Id } from "@answel/convex/dataModel";
import { useSurveysPageConvex } from "./hooks/useSurveysConvex";

const SELECT_CLASS =
  "h-9 rounded-lg border border-border bg-surface px-3 text-sm text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function statusDot(status: string): BadgeDotColor {
  switch (status) {
    case "active":
      return "open";
    case "paused":
      return "snoozed";
    case "archived":
      return "error";
    default:
      return "neutral";
  }
}

function SurveysContent() {
  const router = useRouter();
  const { activeWorkspace } = useAuth();
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "draft" | "active" | "paused" | "archived"
  >("all");
  const { activateSurvey, createSurvey, deleteSurvey, duplicateSurvey, pauseSurvey, surveys } =
    useSurveysPageConvex(
      activeWorkspace?._id,
      statusFilter === "all" ? undefined : statusFilter
    );

  const handleCreate = async () => {
    if (!activeWorkspace?._id) return;
    const surveyId = await createSurvey({
      workspaceId: activeWorkspace._id,
      name: "New Survey",
      format: "small",
    });
    router.push(`/surveys/${surveyId}`);
  };

  const handleDelete = async (id: Id<"surveys">) => {
    if (
      await appConfirm(
        "Are you sure you want to delete this survey? This will also delete all responses."
      )
    ) {
      await deleteSurvey({ id });
    }
  };

  const handleToggleStatus = async (survey: NonNullable<typeof surveys>[number]) => {
    if (survey.status === "active") {
      await pauseSurvey({ id: survey._id });
    } else {
      await activateSurvey({ id: survey._id });
    }
  };

  const handleDuplicate = async (id: Id<"surveys">) => {
    await duplicateSurvey({ id });
  };

  const filteredSurveys = surveys?.filter(
    (survey: NonNullable<typeof surveys>[number]) =>
      survey.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (survey.description && survey.description.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  return (
    <AppPageShell className="h-full overflow-y-auto">
      <PageHeader
        ambient
        eyebrow="ENGAGE"
        title="Surveys"
        description="Collect feedback and measure customer sentiment."
        actions={
          <Button onClick={handleCreate}>
            <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
            New Survey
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
            placeholder="Search surveys..."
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
          <option value="paused">Paused</option>
          <option value="archived">Archived</option>
        </select>
      </div>

      <div className="mt-6">
        {filteredSurveys?.length === 0 ? (
          <EmptyState
            icon={<ClipboardList />}
            title="No surveys yet"
            description="Create your first survey to collect customer feedback."
            action={
              <Button onClick={handleCreate}>
                <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
                Create Survey
              </Button>
            }
          />
        ) : (
          <DataTableShell>
            <table>
              <thead>
                <tr>
                  <th className="text-left">Name</th>
                  <th className="text-left">Format</th>
                  <th className="text-left">Questions</th>
                  <th className="text-left">Status</th>
                  <th className="text-left">Created</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredSurveys?.map((survey: NonNullable<typeof surveys>[number]) => (
                  <tr key={survey._id}>
                    <td>
                      <Link href={`/surveys/${survey._id}`} className="group block min-w-0">
                        <div className="font-medium text-foreground group-hover:text-primary">
                          {survey.name}
                        </div>
                        {survey.description && (
                          <div className="max-w-md truncate text-sm text-muted-foreground">
                            {survey.description}
                          </div>
                        )}
                      </Link>
                    </td>
                    <td>
                      <Badge variant={survey.format === "small" ? "secondary" : "outline"}>
                        {survey.format}
                      </Badge>
                    </td>
                    <td className="text-sm text-muted-foreground">
                      {survey.questions.length} question{survey.questions.length !== 1 ? "s" : ""}
                    </td>
                    <td>
                      <Badge variant="status" dotColor={statusDot(survey.status)}>
                        {survey.status}
                      </Badge>
                    </td>
                    <td className="font-mono text-xs tabular-nums text-muted-foreground">
                      {new Date(survey.createdAt).toLocaleDateString()}
                    </td>
                    <td>
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleToggleStatus(survey)}
                          title={survey.status === "active" ? "Pause" : "Activate"}
                        >
                          {survey.status === "active" ? (
                            <Pause className="h-4 w-4" />
                          ) : (
                            <Play className="h-4 w-4" />
                          )}
                        </Button>
                        <Link href={`/surveys/${survey._id}`}>
                          <Button variant="ghost" size="sm" title="Edit">
                            <Pencil className="h-4 w-4" />
                          </Button>
                        </Link>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDuplicate(survey._id)}
                          title="Duplicate"
                        >
                          <Copy className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDelete(survey._id)}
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
    </AppPageShell>
  );
}

export default function SurveysPage() {
  return (
    <AppLayout>
      <PermissionGate permission="settings.workspace" feature="surveys">
        <SurveysContent />
      </PermissionGate>
    </AppLayout>
  );
}
