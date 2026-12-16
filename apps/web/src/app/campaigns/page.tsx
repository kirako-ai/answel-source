"use client";

import { Suspense, useEffect, useState } from "react";
import { appConfirm } from "@/lib/appConfirm";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout, AppPageShell } from "@/components/AppLayout";
import { PermissionGate } from "@/components/PermissionGate";
import {
  Alert,
  Badge,
  Button,
  DataTableShell,
  EmptyState,
  Input,
  PageHeader,
  Tabs,
  TabsList,
  TabsTrigger,
  type BadgeDotColor,
} from "@answel/ui";
import {
  Mail,
  Bell,
  Smartphone,
  GitBranch,
  Search,
  Plus,
  Pencil,
  Trash2,
  Play,
  Pause,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { Id } from "@answel/convex/dataModel";
import { useCampaignsPageConvex } from "./hooks/useCampaignsPageConvex";
import { getErrorMessage } from "@answel/web-shared";
import { getEmailCampaignPreparation, useNow } from "./emailCampaignPreparation";

type CampaignTab = "email" | "push" | "carousels" | "series";

const VALID_CAMPAIGN_TABS = new Set<CampaignTab>(["email", "push", "carousels", "series"]);

function parseCampaignTab(raw: string | null): CampaignTab {
  return raw && VALID_CAMPAIGN_TABS.has(raw as CampaignTab) ? (raw as CampaignTab) : "email";
}

function statusDot(status: string): BadgeDotColor {
  switch (status) {
    case "active":
    case "sent":
      return "open";
    case "paused":
    case "scheduled":
      return "snoozed";
    case "sending":
      return "ai";
    case "archived":
      return "error";
    default:
      return "neutral";
  }
}

function StatusBadge({ status, label }: { status: string; label?: string }) {
  return (
    <Badge variant="status" dotColor={statusDot(status)}>
      {label ?? status}
    </Badge>
  );
}

function CampaignsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { activeWorkspace } = useAuth();
  const urlTab = parseCampaignTab(searchParams.get("tab"));
  const [activeTab, setActiveTab] = useState<CampaignTab>(urlTab);

  useEffect(() => {
    setActiveTab(urlTab);
  }, [urlTab]);
  const [searchQuery, setSearchQuery] = useState("");
  const [carouselActionError, setCarouselActionError] = useState<string | null>(null);
  const {
    activateCarousel,
    activateSeries,
    carousels,
    createCarousel,
    createEmailCampaign,
    createPushCampaign,
    createSeries,
    deleteCarousel,
    deleteEmailCampaign,
    deletePushCampaign,
    deleteSeries,
    duplicateCarousel,
    emailCampaigns,
    pauseCarousel,
    pauseEmailCampaign,
    pausePushCampaign,
    pauseSeries,
    pushCampaigns,
    seriesList,
  } = useCampaignsPageConvex(activeWorkspace?._id);

  const handleDeleteEmail = async (campaign: { _id: Id<"emailCampaigns">; name: string }) => {
    const confirmed = await appConfirm({
      title: "Delete email campaign",
      message: `Delete "${campaign.name}"? This cannot be undone.`,
      confirmText: "Delete",
      destructive: true,
    });
    if (!confirmed) {
      return;
    }
    await deleteEmailCampaign({ id: campaign._id });
  };

  const handleDeletePush = async (campaign: { _id: Id<"pushCampaigns">; name: string }) => {
    const confirmed = await appConfirm({
      title: "Delete push campaign",
      message: `Delete "${campaign.name}"? This cannot be undone.`,
      confirmText: "Delete",
      destructive: true,
    });
    if (!confirmed) {
      return;
    }
    await deletePushCampaign({ id: campaign._id });
  };

  const handleDeleteSeries = async (series: { _id: Id<"series">; name: string }) => {
    const confirmed = await appConfirm({
      title: "Delete series",
      message: `Delete "${series.name}"? This cannot be undone.`,
      confirmText: "Delete",
      destructive: true,
    });
    if (!confirmed) {
      return;
    }
    await deleteSeries({ id: series._id });
  };

  const handleDeleteCarousel = async (id: Id<"carousels">) => {
    setCarouselActionError(null);
    if (!(await appConfirm("Delete this carousel? This also removes impression analytics."))) {
      return;
    }
    try {
      await deleteCarousel({ id });
    } catch (error) {
      const message = getErrorMessage(error, "Failed to delete carousel.");
      if (message.toLowerCase().includes("not found")) {
        router.refresh();
        return;
      }
      setCarouselActionError(message);
    }
  };

  const handleDuplicateCarousel = async (id: Id<"carousels">) => {
    setCarouselActionError(null);
    try {
      const duplicateId = await duplicateCarousel({ id });
      router.push(`/campaigns/carousels/${duplicateId}`);
    } catch (error) {
      const message = getErrorMessage(error, "Failed to duplicate carousel.");
      setCarouselActionError(message);
    }
  };

  const handleToggleCarouselStatus = async (carousel: { _id: Id<"carousels">; status: string }) => {
    setCarouselActionError(null);
    try {
      if (carousel.status === "active") {
        await pauseCarousel({ id: carousel._id });
      } else {
        await activateCarousel({ id: carousel._id });
      }
    } catch (error) {
      const message = getErrorMessage(error, "Failed to update carousel status.");
      setCarouselActionError(message);
      router.refresh();
    }
  };

  const handleCreateEmail = async () => {
    if (!activeWorkspace?._id) return;
    const id = await createEmailCampaign({
      workspaceId: activeWorkspace._id,
      name: "New Email Campaign",
      subject: "Your subject line",
      content: "<p>Your email content here</p>",
    });
    router.push(`/campaigns/email/${id}`);
  };

  const handleCreatePush = async () => {
    if (!activeWorkspace?._id) return;
    const id = await createPushCampaign({
      workspaceId: activeWorkspace._id,
      name: "New Push Campaign",
      title: "Notification Title",
      body: "Notification body text",
    });
    router.push(`/campaigns/push/${id}`);
  };

  const handleCreateCarousel = async () => {
    if (!activeWorkspace?._id) return;
    const id = await createCarousel({
      workspaceId: activeWorkspace._id,
      name: "New Carousel",
      screens: [
        {
          id: "screen-1",
          title: "Welcome",
          body: "Swipe to learn more",
        },
      ],
    });
    router.push(`/campaigns/carousels/${id}`);
  };

  const handleCreateSeries = async () => {
    if (!activeWorkspace?._id) return;
    const id = await createSeries({
      workspaceId: activeWorkspace._id,
      name: "New Series",
      description: "Multi-step campaign flow",
    });
    router.push(`/campaigns/series/${id}`);
  };

  const tabs = [
    { id: "email" as const, label: "Email", icon: Mail, count: emailCampaigns?.length || 0 },
    { id: "push" as const, label: "Push", icon: Bell, count: pushCampaigns?.length || 0 },
    {
      id: "carousels" as const,
      label: "Carousels",
      icon: Smartphone,
      count: carousels?.length || 0,
    },
    { id: "series" as const, label: "Series", icon: GitBranch, count: seriesList?.length || 0 },
  ];

  return (
    <AppPageShell className="h-full overflow-y-auto">
      <Tabs
        value={activeTab}
        onValueChange={(value) => setActiveTab(value as CampaignTab)}
      >
        <PageHeader
          ambient
          eyebrow="ENGAGE"
          title="Campaigns"
          description="Orchestrate multi-channel outreach campaigns."
          tabs={
            <TabsList aria-label="Campaign channels" className="mt-1">
              {tabs.map((tab) => (
                <TabsTrigger key={tab.id} value={tab.id} className="gap-2">
                  <tab.icon className="h-4 w-4" aria-hidden="true" />
                  {tab.label}
                  <Badge variant="secondary" className="font-mono tabular-nums">
                    {tab.count}
                  </Badge>
                </TabsTrigger>
              ))}
            </TabsList>
          }
          actions={
            <>
              {activeTab === "email" && (
                <Button onClick={handleCreateEmail}>
                  <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
                  New Email Campaign
                </Button>
              )}
              {activeTab === "push" && (
                <Button onClick={handleCreatePush}>
                  <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
                  New Push Campaign
                </Button>
              )}
              {activeTab === "carousels" && (
                <Button onClick={handleCreateCarousel}>
                  <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
                  New Carousel
                </Button>
              )}
              {activeTab === "series" && (
                <Button onClick={handleCreateSeries}>
                  <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
                  New Series
                </Button>
              )}
            </>
          }
        />

        {activeTab === "carousels" && carouselActionError && (
          <Alert variant="destructive" className="mt-6" data-testid="carousels-action-error">
            {carouselActionError}
          </Alert>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <div className="relative w-full max-w-sm">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              placeholder="Search campaigns..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9"
            />
          </div>
        </div>

        <div className="mt-6">
          {activeTab === "email" && (
            <EmailCampaignsList
              campaigns={emailCampaigns?.filter((c: NonNullable<typeof emailCampaigns>[number]) =>
                c.name.toLowerCase().includes(searchQuery.toLowerCase())
              )}
              onDelete={handleDeleteEmail}
              onPause={pauseEmailCampaign}
            />
          )}

          {activeTab === "push" && (
            <PushCampaignsList
              campaigns={pushCampaigns?.filter((c: NonNullable<typeof pushCampaigns>[number]) =>
                c.name.toLowerCase().includes(searchQuery.toLowerCase())
              )}
              onDelete={handleDeletePush}
              onPause={pausePushCampaign}
            />
          )}

          {activeTab === "carousels" && (
            <CarouselsList
              carousels={carousels?.filter((c: NonNullable<typeof carousels>[number]) =>
                c.name.toLowerCase().includes(searchQuery.toLowerCase())
              )}
              onDelete={handleDeleteCarousel}
              onDuplicate={handleDuplicateCarousel}
              onToggleStatus={handleToggleCarouselStatus}
            />
          )}

          {activeTab === "series" && (
            <SeriesList
              series={seriesList?.filter((s: NonNullable<typeof seriesList>[number]) =>
                s.name.toLowerCase().includes(searchQuery.toLowerCase())
              )}
              onDelete={handleDeleteSeries}
              onPause={pauseSeries}
              onActivate={activateSeries}
            />
          )}
        </div>
      </Tabs>
    </AppPageShell>
  );
}

function EmailCampaignsList({
  campaigns,
  onDelete,
  onPause,
}: {
  campaigns:
    | Array<{
        _id: Id<"emailCampaigns">;
        name: string;
        subject: string;
        status: string;
        audienceBuild?: { count: number; updatedAt: number } | null;
        createdAt: number;
      }>
    | undefined;
  onDelete: (campaign: { _id: Id<"emailCampaigns">; name: string }) => Promise<void>;
  onPause: (args: { id: Id<"emailCampaigns"> }) => Promise<null>;
}) {
  const now = useNow(Boolean(campaigns?.some((c) => c.audienceBuild)));
  if (!campaigns?.length) {
    return (
      <EmptyState
        icon={<Mail />}
        title="No email campaigns yet"
        description="Create your first email campaign to reach your audience."
      />
    );
  }

  return (
    <DataTableShell>
      <table>
        <thead>
          <tr>
            <th className="text-left">Name</th>
            <th className="text-left">Subject</th>
            <th className="text-left">Status</th>
            <th className="text-left">Created</th>
            <th className="text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {campaigns.map((campaign) => {
            const preparation = getEmailCampaignPreparation(campaign, now);
            return (
              <tr key={campaign._id}>
                <td>
                  <Link
                    href={`/campaigns/email/${campaign._id}`}
                    className="font-medium text-foreground hover:text-primary"
                  >
                    {campaign.name}
                  </Link>
                </td>
                <td className="text-muted-foreground">{campaign.subject}</td>
                <td>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge
                      status={preparation ? "sending" : campaign.status}
                      label={preparation ? "preparing" : campaign.status}
                    />
                    {preparation && (
                      <span className="text-xs text-muted-foreground">
                        {preparation.stalled
                          ? "stopped, open the campaign to resume"
                          : `${preparation.recipients.toLocaleString("en-US")} recipients so far`}
                      </span>
                    )}
                  </div>
                </td>
                <td className="font-mono text-xs tabular-nums text-muted-foreground">
                  {new Date(campaign.createdAt).toLocaleDateString()}
                </td>
                <td>
                  <div className="flex justify-end gap-1">
                    {campaign.status === "sending" && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => onPause({ id: campaign._id })}
                        title="Pause"
                      >
                        <Pause className="h-4 w-4" />
                      </Button>
                    )}
                    <Link href={`/campaigns/email/${campaign._id}`}>
                      <Button variant="ghost" size="sm" title="Edit">
                        <Pencil className="h-4 w-4" />
                      </Button>
                    </Link>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void onDelete({ _id: campaign._id, name: campaign.name })}
                      className="text-status-error hover:text-status-error"
                      title="Delete"
                      aria-label={`Delete ${campaign.name}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </DataTableShell>
  );
}

function PushCampaignsList({
  campaigns,
  onDelete,
  onPause,
}: {
  campaigns:
    | Array<{
        _id: Id<"pushCampaigns">;
        name: string;
        title: string;
        status: string;
        createdAt: number;
      }>
    | undefined;
  onDelete: (campaign: { _id: Id<"pushCampaigns">; name: string }) => Promise<void>;
  onPause: (args: { id: Id<"pushCampaigns"> }) => Promise<null>;
}) {
  if (!campaigns?.length) {
    return (
      <EmptyState
        icon={<Bell />}
        title="No push campaigns yet"
        description="Create your first push campaign to engage mobile users."
      />
    );
  }

  return (
    <DataTableShell>
      <table>
        <thead>
          <tr>
            <th className="text-left">Name</th>
            <th className="text-left">Title</th>
            <th className="text-left">Status</th>
            <th className="text-left">Created</th>
            <th className="text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {campaigns.map((campaign) => (
            <tr key={campaign._id}>
              <td>
                <Link
                  href={`/campaigns/push/${campaign._id}`}
                  className="font-medium text-foreground hover:text-primary"
                >
                  {campaign.name}
                </Link>
              </td>
              <td className="text-muted-foreground">{campaign.title}</td>
              <td>
                <StatusBadge status={campaign.status} />
              </td>
              <td className="font-mono text-xs tabular-nums text-muted-foreground">
                {new Date(campaign.createdAt).toLocaleDateString()}
              </td>
              <td>
                <div className="flex justify-end gap-1">
                  {campaign.status === "sending" && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onPause({ id: campaign._id })}
                      title="Pause"
                    >
                      <Pause className="h-4 w-4" />
                    </Button>
                  )}
                  <Link href={`/campaigns/push/${campaign._id}`}>
                    <Button variant="ghost" size="sm" title="Edit">
                      <Pencil className="h-4 w-4" />
                    </Button>
                  </Link>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void onDelete({ _id: campaign._id, name: campaign.name })}
                    className="text-status-error hover:text-status-error"
                    title="Delete"
                    aria-label={`Delete ${campaign.name}`}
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
  );
}

function CarouselsList({
  carousels,
  onDelete,
  onDuplicate,
  onToggleStatus,
}: {
  carousels:
    | Array<{
        _id: Id<"carousels">;
        name: string;
        screens: unknown[];
        status: string;
        createdAt: number;
      }>
    | undefined;
  onDelete: (id: Id<"carousels">) => Promise<void>;
  onDuplicate: (id: Id<"carousels">) => Promise<void>;
  onToggleStatus: (carousel: { _id: Id<"carousels">; status: string }) => Promise<void>;
}) {
  if (!carousels?.length) {
    return (
      <EmptyState
        icon={<Smartphone />}
        title="No carousels yet"
        description="Create mobile carousels for in-app onboarding."
      />
    );
  }

  return (
    <DataTableShell>
      <table>
        <thead>
          <tr>
            <th className="text-left">Name</th>
            <th className="text-left">Screens</th>
            <th className="text-left">Status</th>
            <th className="text-left">Created</th>
            <th className="text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {carousels.map((carousel) => (
            <tr key={carousel._id} data-testid={`carousel-row-${carousel._id}`}>
              <td>
                <Link
                  href={`/campaigns/carousels/${carousel._id}`}
                  className="font-medium text-foreground hover:text-primary"
                >
                  {carousel.name}
                </Link>
              </td>
              <td className="text-muted-foreground">{carousel.screens.length} screens</td>
              <td>
                <StatusBadge status={carousel.status} />
              </td>
              <td className="font-mono text-xs tabular-nums text-muted-foreground">
                {new Date(carousel.createdAt).toLocaleDateString()}
              </td>
              <td>
                <div className="flex justify-end gap-1">
                  <Button
                    data-testid={`carousel-status-toggle-${carousel._id}`}
                    variant="ghost"
                    size="sm"
                    onClick={() => onToggleStatus({ _id: carousel._id, status: carousel.status })}
                    title={carousel.status === "active" ? "Pause" : "Activate"}
                  >
                    {carousel.status === "active" ? (
                      <Pause className="h-4 w-4" />
                    ) : (
                      <Play className="h-4 w-4" />
                    )}
                  </Button>
                  <Button
                    data-testid={`carousel-duplicate-${carousel._id}`}
                    variant="ghost"
                    size="sm"
                    onClick={() => onDuplicate(carousel._id)}
                    title="Duplicate carousel"
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                  <Link href={`/campaigns/carousels/${carousel._id}`}>
                    <Button variant="ghost" size="sm" title="Edit">
                      <Pencil className="h-4 w-4" />
                    </Button>
                  </Link>
                  <Button
                    data-testid={`carousel-delete-${carousel._id}`}
                    variant="ghost"
                    size="sm"
                    onClick={() => onDelete(carousel._id)}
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
  );
}

function SeriesList({
  series,
  onDelete,
  onPause,
  onActivate,
}: {
  series:
    | Array<{
        _id: Id<"series">;
        name: string;
        description?: string;
        status: string;
        createdAt: number;
      }>
    | undefined;
  onDelete: (series: { _id: Id<"series">; name: string }) => Promise<void>;
  onPause: (args: { id: Id<"series"> }) => Promise<null>;
  onActivate: (args: { id: Id<"series"> }) => Promise<null>;
}) {
  if (!series?.length) {
    return (
      <EmptyState
        icon={<GitBranch />}
        title="No series yet"
        description="Create multi-step campaign flows to orchestrate user journeys."
      />
    );
  }

  return (
    <DataTableShell>
      <table>
        <thead>
          <tr>
            <th className="text-left">Name</th>
            <th className="text-left">Description</th>
            <th className="text-left">Status</th>
            <th className="text-left">Created</th>
            <th className="text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {series.map((s) => (
            <tr key={s._id}>
              <td>
                <Link
                  href={`/campaigns/series/${s._id}`}
                  className="font-medium text-foreground hover:text-primary"
                >
                  {s.name}
                </Link>
              </td>
              <td className="text-muted-foreground">{s.description || "-"}</td>
              <td>
                <StatusBadge status={s.status} />
              </td>
              <td className="font-mono text-xs tabular-nums text-muted-foreground">
                {new Date(s.createdAt).toLocaleDateString()}
              </td>
              <td>
                <div className="flex justify-end gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      s.status === "active" ? onPause({ id: s._id }) : onActivate({ id: s._id })
                    }
                    title={s.status === "active" ? "Pause" : "Activate"}
                  >
                    {s.status === "active" ? (
                      <Pause className="h-4 w-4" />
                    ) : (
                      <Play className="h-4 w-4" />
                    )}
                  </Button>
                  <Link href={`/campaigns/series/${s._id}`}>
                    <Button variant="ghost" size="sm" title="Edit">
                      <Pencil className="h-4 w-4" />
                    </Button>
                  </Link>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void onDelete({ _id: s._id, name: s.name })}
                    className="text-status-error hover:text-status-error"
                    title="Delete"
                    aria-label={`Delete ${s.name}`}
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
  );
}

export default function CampaignsPage() {
  return (
    <AppLayout>
      <PermissionGate permission="settings.workspace" feature="campaigns">
        <Suspense fallback={null}>
          <CampaignsContent />
        </Suspense>
      </PermissionGate>
    </AppLayout>
  );
}
