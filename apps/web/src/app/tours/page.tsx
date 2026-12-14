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
import { Plus, Pencil, Trash2, Copy, Play, Pause, Search, Route } from "lucide-react";
import Link from "next/link";
import type { Id } from "@answel/convex/dataModel";
import { useToursPageConvex } from "./hooks/useToursConvex";

type TourRecord = {
  _id: Id<"tours">;
  name: string;
  description?: string;
  status: "draft" | "active" | "archived";
  createdAt: number;
};

type TourStatsRow = { started: number; completed: number; dismissed: number; capped: boolean };

const SELECT_CLASS =
  "h-9 rounded-lg border border-border bg-surface px-3 text-sm text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function formatCount(row: TourStatsRow | undefined, key: "started" | "completed" | "dismissed") {
  if (!row) return "-";
  return row.capped ? `${row[key]}+` : String(row[key]);
}

function statusDot(status: string): BadgeDotColor {
  switch (status) {
    case "active":
      return "open";
    case "archived":
      return "snoozed";
    default:
      return "neutral";
  }
}

function ToursContent() {
  const router = useRouter();
  const { activeWorkspace } = useAuth();
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "draft" | "active" | "archived">("all");
  const [isNameDialogOpen, setIsNameDialogOpen] = useState(false);
  const { activateTour, createTour, deactivateTour, deleteTour, duplicateTour, stats, tours } =
    useToursPageConvex(
      activeWorkspace?._id,
      statusFilter === "all" ? undefined : statusFilter
    );

  const handleCreate = async (name: string) => {
    if (!activeWorkspace?._id) return;
    const tourId = await createTour({
      workspaceId: activeWorkspace._id,
      name,
    });
    router.push(`/tours/${tourId}`);
  };

  const statsByTour = new Map(stats?.map((row) => [row.tourId, row]));

  const handleDelete = async (id: Id<"tours">) => {
    if (
      await appConfirm(
        "Are you sure you want to delete this tour? This will also delete all steps."
      )
    ) {
      await deleteTour({ id });
    }
  };

  const handleToggleStatus = async (tour: TourRecord) => {
    if (tour.status === "active") {
      await deactivateTour({ id: tour._id });
    } else {
      await activateTour({ id: tour._id });
    }
  };

  const handleDuplicate = async (id: Id<"tours">) => {
    await duplicateTour({ id });
  };

  const filteredTours = tours?.filter(
    (tour: TourRecord) =>
      tour.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (tour.description && tour.description.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  return (
    <AppPageShell className="h-full overflow-y-auto">
      <PageHeader
        ambient
        eyebrow="ENGAGE"
        title="Product Tours"
        description="Guide users through your product with interactive walkthroughs."
        actions={
          <Button onClick={() => setIsNameDialogOpen(true)}>
            <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
            New Tour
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
            placeholder="Search tours..."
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
        {filteredTours?.length === 0 ? (
          <EmptyState
            icon={<Route />}
            title="No tours yet"
            description="Create your first product tour to guide users through your app."
            action={
              <Button onClick={() => setIsNameDialogOpen(true)}>
                <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
                Create Tour
              </Button>
            }
          />
        ) : (
          <DataTableShell>
            <table>
              <thead>
                <tr>
                  <th className="text-left">Name</th>
                  <th className="text-left">Status</th>
                  <th className="text-right">Views</th>
                  <th className="text-right">Completed</th>
                  <th className="text-right">Dismissed</th>
                  <th className="text-left">Created</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredTours?.map((tour: TourRecord) => (
                  <tr key={tour._id}>
                    <td>
                      <Link href={`/tours/${tour._id}`} className="group block min-w-0">
                        <div className="font-medium text-foreground group-hover:text-primary">
                          {tour.name}
                        </div>
                        {tour.description && (
                          <div className="max-w-md truncate text-sm text-muted-foreground">
                            {tour.description}
                          </div>
                        )}
                      </Link>
                    </td>
                    <td>
                      <Badge variant="status" dotColor={statusDot(tour.status)}>
                        {tour.status}
                      </Badge>
                    </td>
                    <td className="text-right font-mono text-xs tabular-nums text-muted-foreground">
                      {formatCount(statsByTour.get(tour._id), "started")}
                    </td>
                    <td className="text-right font-mono text-xs tabular-nums text-muted-foreground">
                      {formatCount(statsByTour.get(tour._id), "completed")}
                    </td>
                    <td className="text-right font-mono text-xs tabular-nums text-muted-foreground">
                      {formatCount(statsByTour.get(tour._id), "dismissed")}
                    </td>
                    <td className="font-mono text-xs tabular-nums text-muted-foreground">
                      {new Date(tour.createdAt).toLocaleDateString()}
                    </td>
                    <td>
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleToggleStatus(tour)}
                          title={tour.status === "active" ? "Deactivate" : "Activate"}
                        >
                          {tour.status === "active" ? (
                            <Pause className="h-4 w-4" />
                          ) : (
                            <Play className="h-4 w-4" />
                          )}
                        </Button>
                        <Link href={`/tours/${tour._id}`}>
                          <Button variant="ghost" size="sm" title="Edit">
                            <Pencil className="h-4 w-4" />
                          </Button>
                        </Link>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDuplicate(tour._id)}
                          title="Duplicate"
                        >
                          <Copy className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDelete(tour._id)}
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
          title="New Tour"
          placeholder="e.g., Welcome tour"
          submitLabel="Create Tour"
          onSubmit={handleCreate}
          onClose={() => setIsNameDialogOpen(false)}
        />
      )}
    </AppPageShell>
  );
}

export default function ToursPage() {
  return (
    <AppLayout>
      <PermissionGate permission="tours.manage" feature="tours">
        <ToursContent />
      </PermissionGate>
    </AppLayout>
  );
}
