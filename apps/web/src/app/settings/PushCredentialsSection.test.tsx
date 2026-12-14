import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "@answel/convex/dataModel";
import { useWebAction, useWebMutation, useWebQuery } from "@/lib/convex/hooks";
import { appConfirm } from "@/lib/appConfirm";
import { PushCredentialsSection } from "./PushCredentialsSection";
import type { PushCredentialsStatus } from "./hooks/usePushCredentialsConvex";

vi.mock("@/lib/convex/hooks", () => ({
  useWebAction: vi.fn(),
  useWebMutation: vi.fn(),
  useWebQuery: vi.fn(),
  webActionRef: (functionName: string) => functionName,
  webMutationRef: (functionName: string) => functionName,
  webQueryRef: (functionName: string) => functionName,
}));

vi.mock("@/lib/appConfirm", () => ({
  appConfirm: vi.fn(),
}));

const workspaceId = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" as unknown as Id<"workspaces">;

const unconfiguredStatus: PushCredentialsStatus = {
  encryptionConfigured: true,
  fcm: { configured: false, configuredAt: null },
  apns: { configured: false, configuredAt: null, defaultEnvironment: "production" },
};

const configuredStatus: PushCredentialsStatus = {
  encryptionConfigured: true,
  fcm: { configured: true, configuredAt: Date.UTC(2026, 11, 13) },
  apns: { configured: true, configuredAt: Date.UTC(2026, 11, 13), defaultEnvironment: "sandbox" },
};

describe("mobile push credentials settings", () => {
  const saveFcm = vi.fn();
  const saveApns = vi.fn();
  const updateEnv = vi.fn();
  const removeFcm = vi.fn();
  const removeApns = vi.fn();

  beforeEach(() => {
    saveFcm.mockReset();
    saveApns.mockReset();
    updateEnv.mockReset();
    removeFcm.mockReset();
    removeApns.mockReset();
    vi.mocked(appConfirm).mockReset();

    vi.mocked(useWebAction).mockImplementation((ref: unknown) => {
      if (ref === "pushCredentialsActions:saveFcm") return saveFcm;
      if (ref === "pushCredentialsActions:saveApns") return saveApns;
      return vi.fn();
    });
    vi.mocked(useWebMutation).mockImplementation((ref: unknown) => {
      if (ref === "pushCredentials:updateApnsDefaultEnvironment") return updateEnv;
      if (ref === "pushCredentials:removeFcm") return removeFcm;
      if (ref === "pushCredentials:removeApns") return removeApns;
      return vi.fn();
    });
  });

  it("shows permission denied when the member lacks settings.integrations", () => {
    vi.mocked(useWebQuery).mockReturnValue(null);
    render(<PushCredentialsSection workspaceId={workspaceId} />);
    expect(screen.getByTestId("push-credentials-denied")).toBeTruthy();
  });

  it("warns and disables saving when deployment encryption key is missing", () => {
    vi.mocked(useWebQuery).mockReturnValue({
      ...unconfiguredStatus,
      encryptionConfigured: false,
    });
    render(<PushCredentialsSection workspaceId={workspaceId} />);
    expect(screen.getByTestId("push-encryption-unconfigured")).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Save Firebase credentials" }) as HTMLButtonElement)
        .disabled
    ).toBe(true);
    expect(
      (screen.getByRole("button", { name: "Save APNs credentials" }) as HTMLButtonElement).disabled
    ).toBe(true);
  });

  it("saves Firebase JSON and clears the input afterwards", async () => {
    vi.mocked(useWebQuery).mockReturnValue(unconfiguredStatus);
    saveFcm.mockResolvedValue({ configured: true, configuredAt: Date.now() });
    render(<PushCredentialsSection workspaceId={workspaceId} />);

    const textarea = screen.getByLabelText("Firebase service account JSON") as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: '{"type":"service_account"}' } });
    fireEvent.click(screen.getByRole("button", { name: "Save Firebase credentials" }));

    await waitFor(() =>
      expect(saveFcm).toHaveBeenCalledWith({
        workspaceId,
        serviceAccountJson: '{"type":"service_account"}',
      })
    );
    expect(textarea.value).toBe("");
  });

  it("saves APNs credentials and clears all secret fields afterwards", async () => {
    vi.mocked(useWebQuery).mockReturnValue(unconfiguredStatus);
    saveApns.mockResolvedValue({
      configured: true,
      configuredAt: Date.now(),
      defaultEnvironment: "production",
    });
    render(<PushCredentialsSection workspaceId={workspaceId} />);

    const keyId = screen.getByLabelText("APNs Key ID") as HTMLInputElement;
    const teamId = screen.getByLabelText("Apple Team ID") as HTMLInputElement;
    const bundleId = screen.getByLabelText("App Bundle ID") as HTMLInputElement;
    const privateKey = screen.getByLabelText("APNs private key (.p8)") as HTMLTextAreaElement;

    fireEvent.change(keyId, { target: { value: "AB12CD34EF" } });
    fireEvent.change(teamId, { target: { value: "9Z8Y7X6W5V" } });
    fireEvent.change(bundleId, { target: { value: "com.example.app" } });
    fireEvent.change(privateKey, { target: { value: "-----BEGIN PRIVATE KEY-----\ntest" } });
    fireEvent.click(screen.getByRole("button", { name: "Save APNs credentials" }));

    await waitFor(() =>
      expect(saveApns).toHaveBeenCalledWith({
        workspaceId,
        keyId: "AB12CD34EF",
        teamId: "9Z8Y7X6W5V",
        bundleId: "com.example.app",
        privateKey: "-----BEGIN PRIVATE KEY-----\ntest",
        defaultEnvironment: "production",
      })
    );
    expect(keyId.value).toBe("");
    expect(teamId.value).toBe("");
    expect(bundleId.value).toBe("");
    expect(privateKey.value).toBe("");
  });

  it("shows only Configured status and date when credentials exist, and updates fallback env or removes", async () => {
    vi.mocked(useWebQuery).mockReturnValue(configuredStatus);
    updateEnv.mockResolvedValue({ defaultEnvironment: "production" });
    removeFcm.mockResolvedValue(null);
    vi.mocked(appConfirm).mockResolvedValue(true);

    render(<PushCredentialsSection workspaceId={workspaceId} />);

    expect(screen.getByTestId("fcm-configured-badge")).toBeTruthy();
    expect(screen.getByTestId("apns-configured-badge")).toBeTruthy();
    expect(screen.queryByLabelText("Firebase service account JSON")).toBeNull();
    expect(screen.queryByLabelText("APNs private key (.p8)")).toBeNull();

    fireEvent.change(screen.getByLabelText("Default APNs environment"), {
      target: { value: "production" },
    });
    await waitFor(() =>
      expect(updateEnv).toHaveBeenCalledWith({
        workspaceId,
        environment: "production",
      })
    );

    const removeButtons = screen.getAllByRole("button", { name: "Remove" });
    fireEvent.click(removeButtons[0]);
    await waitFor(() => expect(removeFcm).toHaveBeenCalledWith({ workspaceId }));
  });
});
