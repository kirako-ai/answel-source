import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "@answel/convex/dataModel";
import { AIAgentSection } from "./AIAgentSection";
import { useWebAction, useWebMutation, useWebQuery } from "@/lib/convex/hooks";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/lib/convex/hooks", () => ({
  useWebAction: vi.fn(),
  useWebMutation: vi.fn(),
  useWebQuery: vi.fn(),
  webActionRef: vi.fn((functionName: string) => functionName),
  webMutationRef: vi.fn((functionName: string) => functionName),
  webQueryRef: vi.fn((functionName: string) => functionName),
}));

describe("AIAgentSection fixed model", () => {
  const workspaceId = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" as unknown as Id<"workspaces">;
  const baseSettings = {
    enabled: true,
    model: "anthropic/claude-haiku-5-5",
    confidenceThreshold: 0.6,
    knowledgeSources: ["articles"],
    personality: "",
    handoffMessage: "",
    suggestionsEnabled: false,
    embeddingModel: "text-embedding-3-small",
    lastConfigError: null,
  } as const;
  let aiSettingsFixture: Record<string, unknown> = baseSettings;

  let usageFixture = {
    periodStart: Date.UTC(2027, 0, 15),
    periodEnd: Date.UTC(2027, 1, 15),
    responses: 120,
    included: 500,
    overage: 0,
    packCredits: 0,
    packCreditsExpireAt: null as number | null,
    available: 380 as number | null,
    quotaReached: false,
  };
  let packOfferFixture = {
    canBuy: true,
    currency: null as "eur" | "usd" | null,
    packs: [
      { key: "1000", responses: 1000, amount: 9 },
      { key: "5000", responses: 5000, amount: 39 },
      { key: "20000", responses: 20000, amount: 129 },
    ],
    validityMonths: 12,
    euroBillingCountries: ["FR", "DE"],
  };
  let buyPackMock: ReturnType<typeof vi.fn>;
  let updateSettingsMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    aiSettingsFixture = baseSettings;

    const mockedUseWebQuery = useWebQuery as unknown as ReturnType<typeof vi.fn>;
    mockedUseWebQuery.mockImplementation((ref: unknown, args: unknown) => {
      if (args === "skip") return undefined;
      if (ref === "aiUsage:getUsage") return usageFixture;
      if (ref === "billing/aiPacks:getPackOffer") return packOfferFixture;
      return aiSettingsFixture;
    });

    buyPackMock = vi.fn().mockResolvedValue({ url: "https://checkout.stripe.com/c/pay/cs_pack" });
    const mockedUseWebAction = useWebAction as unknown as ReturnType<typeof vi.fn>;
    mockedUseWebAction.mockReturnValue(buyPackMock);

    updateSettingsMock = vi.fn().mockResolvedValue(undefined);
    const mockedUseWebMutation = useWebMutation as unknown as ReturnType<typeof vi.fn>;
    mockedUseWebMutation.mockReturnValue(updateSettingsMock);
  });

  it("shows the answel-provided model without a model picker", () => {
    render(<AIAgentSection workspaceId={workspaceId} />);

    expect(screen.getByText(/powered by claude, provided by answel/i)).toBeInTheDocument();
    expect(screen.queryByText(/haiku/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/anthropic/i)).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/claude-haiku/i)).not.toBeInTheDocument();
  });

  it("has no embedding model picker: the model is fixed (#305)", () => {
    aiSettingsFixture = { ...baseSettings, suggestionsEnabled: true };
    render(<AIAgentSection workspaceId={workspaceId} />);

    expect(screen.getByText("AI Article Suggestions")).toBeInTheDocument();
    expect(screen.queryByText(/embedding model/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/text-embedding/i)).not.toBeInTheDocument();
  });

  it("explains the handoff message is shown in the visitor's language by default (#303)", () => {
    render(<AIAgentSection workspaceId={workspaceId} />);

    expect(screen.getByText(/leave the default to show it in the visitor's language/i)).toBeInTheDocument();
  });

  it("does not send a model when saving", async () => {
    render(<AIAgentSection workspaceId={workspaceId} />);

    fireEvent.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() => expect(updateSettingsMock).toHaveBeenCalledTimes(1));
    expect(updateSettingsMock.mock.calls[0]?.[0]).not.toHaveProperty("model");
    expect(updateSettingsMock.mock.calls[0]?.[0]).not.toHaveProperty("embeddingModel");
  });

  it("saves automatic translation, on by default, with the team language (#69)", async () => {
    render(<AIAgentSection workspaceId={workspaceId} />);

    expect(screen.getByRole("switch", { name: /automatic translation/i })).toHaveAttribute(
      "aria-checked",
      "true"
    );
    fireEvent.change(screen.getByLabelText(/team language/i), { target: { value: "fr" } });
    fireEvent.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() => expect(updateSettingsMock).toHaveBeenCalledTimes(1));
    expect(updateSettingsMock.mock.calls[0]?.[0]).toMatchObject({
      translationEnabled: true,
      teamLanguage: "fr",
    });
  });

  it("shows the replies used this period", () => {
    render(<AIAgentSection workspaceId={workspaceId} />);

    expect(screen.getByText(/ai replies this period: 120 \/ 500 included/i)).toBeInTheDocument();
    expect(screen.getByText(/unless you buy a pack of replies/i)).toBeInTheDocument();
  });

  it("warns when no reply is left", () => {
    usageFixture = { ...usageFixture, responses: 500, available: 0, quotaReached: true };
    render(<AIAgentSection workspaceId={workspaceId} />);

    expect(screen.getByText(/no ai replies left/i)).toBeInTheDocument();
  });

  it("shows the prepaid replies left", () => {
    usageFixture = {
      ...usageFixture,
      packCredits: 4200,
      packCreditsExpireAt: Date.UTC(2027, 11, 1),
      available: 4580,
      quotaReached: false,
    };
    render(<AIAgentSection workspaceId={workspaceId} />);

    expect(screen.getByText(/4,200 prepaid replies left/i)).toBeInTheDocument();
  });

  it("asks the billing country, then opens the Checkout of the chosen pack", async () => {
    render(<AIAgentSection workspaceId={workspaceId} />);

    const button = screen.getByRole("button", { name: /5,000 replies, 39 € \/ \$39/i });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/billing country/i), { target: { value: "FR" } });
    fireEvent.click(button);

    await waitFor(() => expect(buyPackMock).toHaveBeenCalledTimes(1));
    expect(buyPackMock.mock.calls[0]?.[0]).toEqual({
      workspaceId,
      packKey: "5000",
      billingCountry: "FR",
    });
  });

  it("shows the price in the workspace currency, without asking the country", () => {
    packOfferFixture = { ...packOfferFixture, currency: "eur" };
    render(<AIAgentSection workspaceId={workspaceId} />);

    expect(screen.queryByLabelText(/billing country/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /1,000 replies, 9 €$/i })).toBeEnabled();
  });

  it("hides the packs from members who cannot buy them", () => {
    packOfferFixture = { ...packOfferFixture, canBuy: false };
    render(<AIAgentSection workspaceId={workspaceId} />);

    expect(screen.queryByTestId("ai-reply-packs")).not.toBeInTheDocument();
  });
});
