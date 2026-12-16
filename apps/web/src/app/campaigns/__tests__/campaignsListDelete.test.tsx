import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Id } from "@answel/convex/dataModel";
import { appConfirm } from "@/lib/appConfirm";

const {
  searchParamsState,
  deleteEmailCampaignMock,
  deletePushCampaignMock,
  deleteSeriesMock,
  deleteCarouselMock,
} = vi.hoisted(() => ({
  searchParamsState: { tab: "email" as string | null },
  deleteEmailCampaignMock: vi.fn(),
  deletePushCampaignMock: vi.fn(),
  deleteSeriesMock: vi.fn(),
  deleteCarouselMock: vi.fn(),
}));

vi.mock("@/lib/appConfirm", () => ({
  appConfirm: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => ({
    get: (key: string) => (key === "tab" ? searchParamsState.tab : null),
  }),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: React.ComponentProps<"a">) => (
    <a href={typeof href === "string" ? href : "#"} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  AppPageShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/components/PermissionGate", () => ({
  PermissionGate: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ activeWorkspace: { _id: "workspace_1" as Id<"workspaces">, name: "Acme" } }),
}));

vi.mock("../hooks/useCampaignsPageConvex", () => ({
  useCampaignsPageConvex: () => ({
    emailCampaigns: [
      {
        _id: "email_1" as Id<"emailCampaigns">,
        name: "Spring Newsletter",
        subject: "News",
        status: "draft",
        createdAt: 1700000000000,
      },
    ],
    pushCampaigns: [
      {
        _id: "push_1" as Id<"pushCampaigns">,
        name: "Release Alert",
        title: "New version",
        status: "draft",
        createdAt: 1700000000000,
      },
    ],
    carousels: [],
    seriesList: [
      {
        _id: "series_1" as Id<"series">,
        name: "Onboarding Flow",
        description: "Welcome sequence",
        status: "draft",
        createdAt: 1700000000000,
      },
    ],
    activateCarousel: vi.fn(),
    activateSeries: vi.fn(),
    createCarousel: vi.fn(),
    createEmailCampaign: vi.fn(),
    createPushCampaign: vi.fn(),
    createSeries: vi.fn(),
    deleteCarousel: deleteCarouselMock,
    deleteEmailCampaign: deleteEmailCampaignMock,
    deletePushCampaign: deletePushCampaignMock,
    deleteSeries: deleteSeriesMock,
    duplicateCarousel: vi.fn(),
    pauseCarousel: vi.fn(),
    pauseEmailCampaign: vi.fn(),
    pausePushCampaign: vi.fn(),
    pauseSeries: vi.fn(),
  }),
}));

import CampaignsPage from "../page";

describe("Campaigns list delete confirmation (#450)", () => {
  beforeEach(() => {
    searchParamsState.tab = "email";
    vi.mocked(appConfirm).mockReset();
    deleteEmailCampaignMock.mockReset();
    deletePushCampaignMock.mockReset();
    deleteSeriesMock.mockReset();
    deleteCarouselMock.mockReset();
  });

  it("asks confirmation before deleting an email campaign from the list", async () => {
    vi.mocked(appConfirm).mockResolvedValueOnce(false);
    render(<CampaignsPage />);

    fireEvent.click(screen.getByRole("button", { name: "Delete Spring Newsletter" }));

    await waitFor(() => expect(appConfirm).toHaveBeenCalledTimes(1));
    expect(appConfirm).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Delete email campaign",
        message: 'Delete "Spring Newsletter"? This cannot be undone.',
        confirmText: "Delete",
        destructive: true,
      })
    );
    expect(deleteEmailCampaignMock).not.toHaveBeenCalled();

    vi.mocked(appConfirm).mockResolvedValueOnce(true);
    fireEvent.click(screen.getByRole("button", { name: "Delete Spring Newsletter" }));

    await waitFor(() =>
      expect(deleteEmailCampaignMock).toHaveBeenCalledWith({ id: "email_1" })
    );
  });

  it("asks confirmation before deleting a push campaign from the list", async () => {
    searchParamsState.tab = "push";
    vi.mocked(appConfirm).mockResolvedValueOnce(false);
    render(<CampaignsPage />);

    fireEvent.click(screen.getByRole("button", { name: "Delete Release Alert" }));

    await waitFor(() => expect(appConfirm).toHaveBeenCalledTimes(1));
    expect(appConfirm).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Delete push campaign",
        message: 'Delete "Release Alert"? This cannot be undone.',
        confirmText: "Delete",
        destructive: true,
      })
    );
    expect(deletePushCampaignMock).not.toHaveBeenCalled();

    vi.mocked(appConfirm).mockResolvedValueOnce(true);
    fireEvent.click(screen.getByRole("button", { name: "Delete Release Alert" }));

    await waitFor(() => expect(deletePushCampaignMock).toHaveBeenCalledWith({ id: "push_1" }));
  });

  it("asks confirmation before deleting a series from the list", async () => {
    searchParamsState.tab = "series";
    vi.mocked(appConfirm).mockResolvedValueOnce(false);
    render(<CampaignsPage />);

    fireEvent.click(screen.getByRole("button", { name: "Delete Onboarding Flow" }));

    await waitFor(() => expect(appConfirm).toHaveBeenCalledTimes(1));
    expect(appConfirm).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Delete series",
        message: 'Delete "Onboarding Flow"? This cannot be undone.',
        confirmText: "Delete",
        destructive: true,
      })
    );
    expect(deleteSeriesMock).not.toHaveBeenCalled();

    vi.mocked(appConfirm).mockResolvedValueOnce(true);
    fireEvent.click(screen.getByRole("button", { name: "Delete Onboarding Flow" }));

    await waitFor(() => expect(deleteSeriesMock).toHaveBeenCalledWith({ id: "series_1" }));
  });
});
