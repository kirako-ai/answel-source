import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "@answel/convex/dataModel";
import { HelpCenterCustomDomainField } from "./HelpCenterCustomDomainField";
import { useWebAction, useWebQuery } from "@/lib/convex/hooks";
import { appConfirm } from "@/lib/appConfirm";
import type { CustomDomainSettings } from "./hooks/useHelpCenterCustomDomainConvex";

vi.mock("@/lib/convex/hooks", () => ({
  useWebAction: vi.fn(),
  useWebMutation: vi.fn(),
  useWebQuery: vi.fn(),
  webActionRef: vi.fn((functionName: string) => functionName),
  webMutationRef: vi.fn((functionName: string) => functionName),
  webQueryRef: vi.fn((functionName: string) => functionName),
}));

vi.mock("@/lib/appConfirm", () => ({ appConfirm: vi.fn() }));

const workspaceId = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" as unknown as Id<"workspaces">;
const domainId = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" as unknown as Id<"helpCenterCustomDomains">;

function pendingDomain(): NonNullable<CustomDomainSettings["domain"]> {
  return {
    _id: domainId,
    hostname: "help.client.com",
    state: "pending",
    status: "pending",
    sslStatus: "initializing",
    records: [
      { purpose: "routing", type: "CNAME", name: "help.client.com", value: "customers.answel.com" },
      {
        purpose: "ownership",
        type: "TXT",
        name: "_cf-custom-hostname.help.client.com",
        value: "owner-token",
      },
    ],
    verificationErrors: ["custom hostname does not CNAME to this zone."],
    lastCheckedAt: null,
    createdAt: Date.now(),
    checksUntil: Date.now() + 48 * 3_600_000,
  };
}

describe("HelpCenterCustomDomainField", () => {
  let settings: CustomDomainSettings;
  const actions = {
    "helpCenterDomains:addDomain": vi.fn(),
    "helpCenterDomains:checkDomain": vi.fn(),
    "helpCenterDomains:removeDomain": vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    settings = { configured: true, cnameTarget: "customers.answel.com", domain: null };
    (useWebQuery as unknown as ReturnType<typeof vi.fn>).mockImplementation(() => settings);
    (useWebAction as unknown as ReturnType<typeof vi.fn>).mockImplementation(
      (ref: keyof typeof actions) => actions[ref]
    );
    actions["helpCenterDomains:addDomain"].mockResolvedValue(domainId);
    actions["helpCenterDomains:checkDomain"].mockResolvedValue("pending");
    actions["helpCenterDomains:removeDomain"].mockResolvedValue(undefined);
  });

  it("says so when custom domains are not configured", () => {
    settings = { configured: false, cnameTarget: null, domain: null };
    render(<HelpCenterCustomDomainField workspaceId={workspaceId} />);
    expect(
      screen.getByText("Custom domains are not configured on this deployment.")
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Custom domain")).not.toBeInTheDocument();
  });

  it("adds a domain", async () => {
    render(<HelpCenterCustomDomainField workspaceId={workspaceId} />);
    fireEvent.change(screen.getByLabelText("Custom domain"), {
      target: { value: "help.client.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add Domain" }));
    await waitFor(() =>
      expect(actions["helpCenterDomains:addDomain"]).toHaveBeenCalledWith({
        workspaceId,
        hostname: "help.client.com",
      })
    );
  });

  it("shows the error of a refused domain", async () => {
    actions["helpCenterDomains:addDomain"].mockRejectedValue(
      new Error("Use a subdomain such as help.client.com: a root domain cannot point to answel.")
    );
    render(<HelpCenterCustomDomainField workspaceId={workspaceId} />);
    fireEvent.change(screen.getByLabelText("Custom domain"), { target: { value: "client.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Add Domain" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Use a subdomain");
  });

  it("shows the DNS records of a pending domain and checks its status", async () => {
    settings = { ...settings, domain: pendingDomain() };
    render(<HelpCenterCustomDomainField workspaceId={workspaceId} />);
    expect(screen.getByText("Waiting for DNS")).toBeInTheDocument();
    expect(screen.getByText("customers.answel.com")).toBeInTheDocument();
    expect(screen.getByText("_cf-custom-hostname.help.client.com")).toBeInTheDocument();
    expect(screen.getByText("custom hostname does not CNAME to this zone.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Check Status/ }));
    await waitFor(() =>
      expect(actions["helpCenterDomains:checkDomain"]).toHaveBeenCalledWith({ workspaceId, domainId })
    );
    expect(await screen.findByText(/Not active yet/)).toBeInTheDocument();
  });

  it("links to an active domain without DNS records", () => {
    settings = { ...settings, domain: { ...pendingDomain(), state: "active", verificationErrors: [] } };
    render(<HelpCenterCustomDomainField workspaceId={workspaceId} />);
    expect(screen.getByText("Active")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /https:\/\/help\.client\.com/ })).toHaveAttribute(
      "href",
      "https://help.client.com"
    );
    expect(screen.queryByText("customers.answel.com")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Check Status/ })).not.toBeInTheDocument();
  });

  it("removes the domain after confirmation", async () => {
    settings = { ...settings, domain: pendingDomain() };
    (appConfirm as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(true);
    render(<HelpCenterCustomDomainField workspaceId={workspaceId} />);
    fireEvent.click(screen.getByRole("button", { name: "Remove help.client.com" }));
    await waitFor(() =>
      expect(actions["helpCenterDomains:removeDomain"]).toHaveBeenCalledWith({ workspaceId, domainId })
    );
  });

  it("keeps the domain when the removal is cancelled", async () => {
    settings = { ...settings, domain: pendingDomain() };
    (appConfirm as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(false);
    render(<HelpCenterCustomDomainField workspaceId={workspaceId} />);
    fireEvent.click(screen.getByRole("button", { name: "Remove help.client.com" }));
    await waitFor(() => expect(appConfirm).toHaveBeenCalled());
    expect(actions["helpCenterDomains:removeDomain"]).not.toHaveBeenCalled();
  });
});
