import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "@answel/convex/dataModel";
import { Widget } from "../Widget";
import { useWidgetMutation, useWidgetQuery } from "../lib/convex/hooks";
import { getFunctionPath } from "./convexFunctionRefs";

vi.mock("../lib/convex/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/convex/hooks")>();
  return {
    ...actual,
    useWidgetQuery: vi.fn(),
    useWidgetMutation: vi.fn(),
    useWidgetAction: vi.fn(() => vi.fn().mockResolvedValue(null)),
  };
});

vi.mock("../main", () => ({
  setStartTourCallback: vi.fn(),
  setGetAvailableToursCallback: vi.fn(),
  setIdentifyCallback: vi.fn(),
  setTrackEventCallback: vi.fn(),
}));

vi.mock("../components/Home", () => ({
  Home: () => null,
  useHomeConfig: vi.fn(() => ({ enabled: true })),
}));

vi.mock("../components/ConversationList", () => ({ ConversationList: () => null }));
vi.mock("../components/ConversationView", () => ({ ConversationView: () => null }));
vi.mock("../components/HelpCenter", () => ({ HelpCenter: () => null }));
vi.mock("../components/ArticleDetail", () => ({ ArticleDetail: () => null }));
vi.mock("../components/TourPicker", () => ({ TourPicker: () => null }));
vi.mock("../components/TasksList", () => ({ TasksList: () => null }));
vi.mock("../components/TicketsList", () => ({ TicketsList: () => null }));
vi.mock("../components/TicketDetail", () => ({ TicketDetail: () => null }));
vi.mock("../components/TicketCreate", () => ({ TicketCreate: () => null }));
vi.mock("../TooltipOverlay", () => ({ TooltipOverlay: () => null }));

vi.mock("../hooks/useWidgetSession", () => ({
  useWidgetSession: vi.fn(() => ({
    sessionId: "session_1",
    visitorId: "visitor_1" as Id<"visitors">,
    setVisitorId: vi.fn(),
    visitorIdRef: { current: "visitor_1" as Id<"visitors"> },
    sessionToken: "wst_test",
    sessionTokenRef: { current: "wst_test" },
  })),
}));

vi.mock("../hooks/useWidgetSettings", () => ({
  useWidgetSettings: vi.fn(() => ({
    messengerSettings: {
      showLauncher: true,
      primaryColor: "#792cd4",
      backgroundColor: "#ffffff",
      launcherIconUrl: "",
      logo: "",
      welcomeMessage: "Welcome",
      teamIntroduction: "Team intro",
    },
    effectiveTheme: "light",
  })),
}));

vi.mock("../hooks/useEventTracking", () => ({
  useEventTracking: vi.fn(() => ({
    handleTrackEvent: vi.fn(),
  })),
}));

vi.mock("../hooks/useNavigationTracking", () => ({
  useNavigationTracking: vi.fn(),
}));

const WORKSPACE_ID = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

function makeTour() {
  return {
    tour: {
      _id: "tour_1" as Id<"tours">,
      name: "Welcome tour",
      displayMode: "first_time_only" as const,
    },
    steps: [
      {
        _id: "step_1" as Id<"tourSteps">,
        tourId: "tour_1" as Id<"tours">,
        type: "post" as const,
        order: 0,
        title: "Welcome aboard",
        content: "Let us show you around.",
      },
    ],
    elementSelectors: [],
    tourStatus: "new",
  };
}

function makeSurvey(format: "small" | "large") {
  return {
    _id: `survey_${format}_1` as Id<"surveys">,
    name: "Quick feedback",
    format,
    frequency: "once" as const,
    triggers: { type: "immediate" as const },
    showDismissButton: true,
    questions: [
      {
        id: "q1",
        type: "nps" as const,
        title: "How likely are you to recommend answel?",
        required: true,
      },
    ],
  };
}

function makeOutboundPost() {
  return {
    _id: "post_1" as Id<"outboundMessages">,
    type: "post" as const,
    name: "Launch post",
    content: {
      title: "Product announcement",
      body: "Check out what is new.",
      buttons: [{ text: "Got it", action: "dismiss" as const }],
    },
    triggers: { type: "immediate" as const },
  };
}

describe("Widget tour, outbound post and survey arbitration (#396)", () => {
  let availableToursResult: Array<Record<string, unknown>> | undefined;
  let activeSurveysResult: Array<Record<string, unknown>> | undefined;
  let eligibleOutboundResult: Array<Record<string, unknown>> | undefined;
  let mutationCalls: Array<{ path: string; args: Record<string, unknown> }>;

  function surveyShownCalls() {
    return mutationCalls.filter(
      (call) => call.path === "surveys:recordImpression" && call.args?.action === "shown"
    );
  }

  function outboundShownCalls() {
    return mutationCalls.filter(
      (call) => call.path === "outboundMessages:trackImpression" && call.args?.action === "shown"
    );
  }

  beforeEach(() => {
    vi.clearAllMocks();
    availableToursResult = undefined;
    activeSurveysResult = undefined;
    eligibleOutboundResult = [];
    mutationCalls = [];

    const mockedUseMutation = vi.mocked(useWidgetMutation);
    mockedUseMutation.mockImplementation((mutationRef: unknown) => {
      const path = getFunctionPath(mutationRef);
      const fn = vi.fn(async (args?: Record<string, unknown>) => {
        mutationCalls.push({ path, args: args ?? {} });
        if (path === "tourProgress:dismiss") {
          availableToursResult = [];
        }
        return null;
      });
      return fn as never;
    });

    const mockedUseQuery = vi.mocked(useWidgetQuery);
    mockedUseQuery.mockImplementation((queryRef: unknown, args: unknown) => {
      if (args === "skip") {
        return undefined;
      }

      const path = getFunctionPath(queryRef);
      switch (path) {
        case "workspaces:get":
          return { _id: WORKSPACE_ID };
        case "workspaces:validateOrigin":
          return { valid: true };
        case "tourProgress:getAvailableTours":
          return availableToursResult;
        case "surveys:getActiveSurveys":
          return activeSurveysResult;
        case "outboundMessages:getEligible":
          return eligibleOutboundResult;
        case "tours:listAll":
          return [];
        case "conversations:getTotalUnreadForVisitor":
          return 0;
        case "conversations:listByVisitor":
        case "articles:searchForVisitor":
        case "articles:listForVisitor":
        case "collections:listHierarchyForVisitor":
        case "checklists:getEligible":
        case "tooltips:getAvailableTooltips":
        case "tickets:listByVisitor":
        case "commonIssueButtons:list":
          return [];
        case "officeHours:isCurrentlyOpen":
          return { isOpen: true };
        case "automationSettings:getOrCreate":
          return {
            suggestArticlesEnabled: false,
            collectEmailEnabled: false,
            showReplyTimeEnabled: false,
            askForRatingEnabled: false,
          };
        default:
          return undefined;
      }
    });
  });

  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("holds a small immediate survey when surveys resolve before tours, and counts shown only after tour exit", async () => {
    // Survey resolves first while tours are still loading (undefined).
    activeSurveysResult = [makeSurvey("small")];
    availableToursResult = undefined;
    eligibleOutboundResult = [];

    const { rerender } = render(<Widget workspaceId={WORKSPACE_ID} />);

    // While tours are loading, the survey must NOT mount or record a "shown" impression.
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByTestId("survey-overlay-gate")).not.toBeInTheDocument();
    expect(surveyShownCalls()).toHaveLength(0);

    // Tours resolve with an active "first_time_only" tour: the tour starts, survey still waits.
    availableToursResult = [makeTour()];
    rerender(<Widget workspaceId={WORKSPACE_ID} />);

    await waitFor(() => {
      expect(screen.getByTestId("tour-overlay")).toBeInTheDocument();
      expect(screen.getByText("Welcome aboard")).toBeVisible();
    });
    expect(screen.queryByTestId("survey-overlay-gate")).not.toBeInTheDocument();
    expect(surveyShownCalls()).toHaveLength(0);

    // Visitor exits the tour: the tour closes and the survey appears on screen, recording "shown" once.
    fireEvent.click(screen.getByTestId("tour-emergency-close"));

    await waitFor(() => {
      expect(screen.queryByTestId("tour-overlay")).not.toBeInTheDocument();
      expect(screen.getByText("How likely are you to recommend answel?")).toBeVisible();
    });
    expect(surveyShownCalls()).toHaveLength(1);
  });

  it("shows tour, then outbound post, then survey one at a time and records impressions only when shown", async () => {
    activeSurveysResult = [makeSurvey("small")];
    eligibleOutboundResult = [makeOutboundPost()];
    availableToursResult = undefined;

    const { rerender } = render(<Widget workspaceId={WORKSPACE_ID} />);

    // Nothing renders while tours are still loading.
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByText("Product announcement")).not.toBeInTheDocument();
    expect(screen.queryByTestId("survey-overlay-gate")).not.toBeInTheDocument();
    expect(outboundShownCalls()).toHaveLength(0);
    expect(surveyShownCalls()).toHaveLength(0);

    // Tours resolve -> only the tour is visible.
    availableToursResult = [makeTour()];
    rerender(<Widget workspaceId={WORKSPACE_ID} />);

    await waitFor(() => {
      expect(screen.getByTestId("tour-overlay")).toBeInTheDocument();
    });
    expect(screen.queryByText("Product announcement")).not.toBeInTheDocument();
    expect(screen.queryByTestId("survey-overlay-gate")).not.toBeInTheDocument();
    expect(outboundShownCalls()).toHaveLength(0);
    expect(surveyShownCalls()).toHaveLength(0);

    // Visitor exits the tour -> outbound post takes over; survey still waits with 0 impressions.
    fireEvent.click(screen.getByTestId("tour-emergency-close"));

    await waitFor(() => {
      expect(screen.queryByTestId("tour-overlay")).not.toBeInTheDocument();
      expect(screen.getByText("Product announcement")).toBeVisible();
    });
    expect(screen.queryByTestId("survey-overlay-gate")).not.toBeInTheDocument();
    expect(outboundShownCalls()).toHaveLength(1);
    expect(surveyShownCalls()).toHaveLength(0);

    // Visitor dismisses the outbound post -> survey finally renders and records "shown" once.
    fireEvent.click(screen.getByText("Got it"));

    await waitFor(() => {
      expect(screen.queryByText("Product announcement")).not.toBeInTheDocument();
      expect(screen.getByText("How likely are you to recommend answel?")).toBeVisible();
    });
    expect(surveyShownCalls()).toHaveLength(1);
  });

  it("holds a large survey until tours resolve and finish, recording shown only when displayed", async () => {
    activeSurveysResult = [makeSurvey("large")];
    availableToursResult = undefined;
    eligibleOutboundResult = [];

    const { rerender } = render(<Widget workspaceId={WORKSPACE_ID} />);

    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByTestId("survey-overlay-gate")).not.toBeInTheDocument();
    expect(surveyShownCalls()).toHaveLength(0);

    availableToursResult = [makeTour()];
    rerender(<Widget workspaceId={WORKSPACE_ID} />);

    await waitFor(() => {
      expect(screen.getByTestId("tour-overlay")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("survey-overlay-gate")).not.toBeInTheDocument();
    expect(surveyShownCalls()).toHaveLength(0);

    fireEvent.click(screen.getByTestId("tour-emergency-close"));

    await waitFor(() => {
      expect(screen.queryByTestId("tour-overlay")).not.toBeInTheDocument();
      expect(screen.getByText("How likely are you to recommend answel?")).toBeVisible();
    });
    expect(surveyShownCalls()).toHaveLength(1);
  });

  it("holds a small survey while outbound eligibility is still loading, then shows post before survey", async () => {
    activeSurveysResult = [makeSurvey("small")];
    availableToursResult = [];
    eligibleOutboundResult = undefined;

    const { rerender } = render(<Widget workspaceId={WORKSPACE_ID} />);

    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByTestId("survey-overlay-gate")).not.toBeInTheDocument();
    expect(surveyShownCalls()).toHaveLength(0);

    eligibleOutboundResult = [makeOutboundPost()];
    rerender(<Widget workspaceId={WORKSPACE_ID} />);

    await waitFor(() => {
      expect(screen.getByText("Product announcement")).toBeVisible();
    });
    expect(screen.queryByTestId("survey-overlay-gate")).not.toBeInTheDocument();
    expect(surveyShownCalls()).toHaveLength(0);

    fireEvent.click(screen.getByText("Got it"));

    await waitFor(() => {
      expect(screen.queryByText("Product announcement")).not.toBeInTheDocument();
      expect(screen.getByText("How likely are you to recommend answel?")).toBeVisible();
    });
    expect(surveyShownCalls()).toHaveLength(1);
  });

  it("leaves a Show once survey eligible on reload if the visitor leaves during the tour", async () => {
    activeSurveysResult = [makeSurvey("small")];
    availableToursResult = [makeTour()];
    eligibleOutboundResult = [];

    const firstLoad = render(<Widget workspaceId={WORKSPACE_ID} />);

    await waitFor(() => {
      expect(screen.getByTestId("tour-overlay")).toBeInTheDocument();
    });
    expect(surveyShownCalls()).toHaveLength(0);

    // Simulate reload after the tour is no longer eligible (e.g. completed/dismissed).
    firstLoad.unmount();
    availableToursResult = [];

    render(<Widget workspaceId={WORKSPACE_ID} />);

    await waitFor(() => {
      expect(screen.getByText("How likely are you to recommend answel?")).toBeVisible();
    });
    expect(surveyShownCalls()).toHaveLength(1);
  });

  it("keeps the survey thank-you screen visible until closed when a time-on-page outbound post triggers (#479)", async () => {
    vi.useFakeTimers();
    try {
      activeSurveysResult = [
        {
          ...makeSurvey("small"),
          thankYouStep: {
            title: "Merci !",
            description: "Votre réponse a bien été enregistrée.",
            buttonText: "Terminé",
          },
        },
      ];
      availableToursResult = [];
      eligibleOutboundResult = [
        {
          ...makeOutboundPost(),
          frequency: "always",
          triggers: { type: "time_on_page", delaySeconds: 2 },
        },
      ];

      const { rerender } = render(<Widget workspaceId={WORKSPACE_ID} />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });

      expect(screen.getByText("How likely are you to recommend answel?")).toBeVisible();
      expect(screen.queryByText("Product announcement")).not.toBeInTheDocument();

      // Visitor answers and submits the survey; Convex removes it from activeSurveys.
      fireEvent.click(screen.getByRole("button", { name: "9" }));
      fireEvent.click(screen.getByRole("button", { name: "Submit" }));
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });
      activeSurveysResult = [];
      rerender(<Widget workspaceId={WORKSPACE_ID} />);

      expect(screen.getByText("Merci !")).toBeVisible();

      // Time on page passes the outbound post's delay while the thank-you screen is still open.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3000);
      });

      expect(screen.getByText("Merci !")).toBeVisible();
      expect(screen.getByTestId("survey-overlay-gate")).toBeVisible();
      expect(screen.queryByText("Product announcement")).not.toBeInTheDocument();
      expect(outboundShownCalls()).toHaveLength(0);

      // Once the visitor closes the thank-you screen, the waiting outbound post appears.
      fireEvent.click(screen.getByRole("button", { name: "Terminé" }));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(200);
      });

      expect(screen.queryByText("Merci !")).not.toBeInTheDocument();
      expect(screen.getByText("Product announcement")).toBeVisible();
      expect(outboundShownCalls()).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("holds a time-on-page outbound chat until the survey thank-you screen is closed (#479)", async () => {
    vi.useFakeTimers();
    try {
      activeSurveysResult = [
        {
          ...makeSurvey("small"),
          thankYouStep: {
            title: "Merci !",
            buttonText: "Terminé",
          },
        },
      ];
      availableToursResult = [];
      eligibleOutboundResult = [
        {
          _id: "chat_1" as Id<"outboundMessages">,
          type: "chat" as const,
          name: "Delayed chat",
          frequency: "always",
          content: {
            text: "Besoin d'aide ?",
          },
          triggers: { type: "time_on_page", delaySeconds: 2 },
        },
      ];

      const { rerender } = render(<Widget workspaceId={WORKSPACE_ID} />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });

      fireEvent.click(screen.getByRole("button", { name: "10" }));
      fireEvent.click(screen.getByRole("button", { name: "Submit" }));
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });
      activeSurveysResult = [];
      rerender(<Widget workspaceId={WORKSPACE_ID} />);

      expect(screen.getByText("Merci !")).toBeVisible();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(3000);
      });

      expect(screen.getByText("Merci !")).toBeVisible();
      expect(screen.queryByText("Besoin d'aide ?")).not.toBeInTheDocument();
      expect(outboundShownCalls()).toHaveLength(0);

      fireEvent.click(screen.getByRole("button", { name: "Terminé" }));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(200);
      });

      expect(screen.queryByText("Merci !")).not.toBeInTheDocument();
      expect(screen.getByText("Besoin d'aide ?")).toBeVisible();
      expect(outboundShownCalls()).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
