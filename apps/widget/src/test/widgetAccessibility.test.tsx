import { useEffect } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useMutation, useQuery } from "convex/react";
import { Widget } from "../Widget";

vi.mock("convex/react", () => ({
  useQuery: vi.fn(),
  useMutation: vi.fn(),
}));

function getFunctionPath(ref: unknown) {
  if (typeof ref === "string") {
    return ref;
  }

  if (ref && typeof ref === "object") {
    const maybeRef = ref as {
      functionName?: string;
      name?: string;
      reference?: { functionName?: string; name?: string };
    };

    const symbolFunctionName = Object.getOwnPropertySymbols(ref).find((symbol) =>
      String(symbol).includes("functionName")
    );

    const symbolValue = symbolFunctionName
      ? (ref as Record<symbol, unknown>)[symbolFunctionName]
      : undefined;

    return (
      (typeof symbolValue === "string" ? symbolValue : undefined) ??
      maybeRef.functionName ??
      maybeRef.name ??
      maybeRef.reference?.functionName ??
      maybeRef.reference?.name ??
      ""
    );
  }

  return "";
}

vi.mock("@answel/sdk-core", () => ({
  selectSurveyForDelivery: vi.fn((surveys: unknown[]) => surveys[0] ?? null),
}));

vi.mock("@answel/convex", () => ({
  api: {
    workspaces: {
      get: "workspaces.get",
      validateOrigin: "workspaces.validateOrigin",
    },
    tickets: {
      listByVisitor: "tickets.listByVisitor",
      get: "tickets.get",
      addComment: "tickets.addComment",
      create: "tickets.create",
    },
    ticketForms: {
      getDefaultForVisitor: "ticketForms.getDefaultForVisitor",
    },
    conversations: {
      listByVisitor: "conversations.listByVisitor",
      getTotalUnreadForVisitor: "conversations.getTotalUnreadForVisitor",
      createForVisitor: "conversations.createForVisitor",
      markAsRead: "conversations.markAsRead",
    },
    articles: {
      getForVisitor: "articles.getForVisitor",
      searchForVisitor: "articles.searchForVisitor",
      listForVisitor: "articles.listForVisitor",
    },
    collections: {
      listHierarchyForVisitor: "collections.listHierarchyForVisitor",
    },
    automationSettings: {
      getOrCreate: "automationSettings.getOrCreate",
    },
    commonIssueButtons: {
      list: "commonIssueButtons.list",
    },
    officeHours: {
      isCurrentlyOpen: "officeHours.isCurrentlyOpen",
      getExpectedReplyTime: "officeHours.getExpectedReplyTime",
    },
    tourProgress: {
      getAvailableTours: "tourProgress.getAvailableTours",
    },
    tours: {
      listAll: "tours.listAll",
    },
    checklists: {
      getEligible: "checklists.getEligible",
    },
    surveys: {
      getActiveSurveys: "surveys.getActiveSurveys",
    },
    tooltips: {
      getAvailableTooltips: "tooltips.getAvailableTooltips",
    },
  },
}));

vi.mock("../main", () => ({
  setStartTourCallback: vi.fn(),
  setGetAvailableToursCallback: vi.fn(),
}));

vi.mock("../components/Home", () => ({
  Home: () => <div data-testid="home-component" />,
  useHomeConfig: vi.fn(() => ({ enabled: true })),
}));

vi.mock("../components/ConversationList", () => ({
  ConversationList: () => <div data-testid="conversation-list" />,
}));

vi.mock("../components/ConversationView", () => ({
  ConversationView: () => <div data-testid="conversation-view" />,
}));

vi.mock("../components/HelpCenter", () => ({
  HelpCenter: () => <div data-testid="help-center" />,
}));

vi.mock("../components/ArticleDetail", () => ({
  ArticleDetail: () => <div data-testid="article-detail" />,
}));

vi.mock("../components/TourPicker", () => ({
  TourPicker: () => <div data-testid="tour-picker" />,
}));

vi.mock("../components/TasksList", () => ({
  TasksList: () => <div data-testid="tasks-list" />,
}));

vi.mock("../components/TicketsList", () => ({
  TicketsList: () => <div data-testid="tickets-list" />,
}));

vi.mock("../components/TicketDetail", () => ({
  TicketDetail: () => <div data-testid="ticket-detail" />,
}));

vi.mock("../components/TicketCreate", () => ({
  TicketCreate: () => <div data-testid="ticket-create" />,
}));

const outboundState = { hasPendingPost: false, hasActivePost: false };

vi.mock("../TourOverlay", () => ({
  TourOverlay: ({ allowBlockingTour }: { allowBlockingTour: boolean }) => (
    <div data-testid="tour-overlay-state" data-allow={allowBlockingTour ? "yes" : "no"} />
  ),
}));

vi.mock("../OutboundOverlay", () => ({
  OutboundOverlay: ({
    allowBlockingPost,
    onBlockingStateChange,
  }: {
    allowBlockingPost: boolean;
    onBlockingStateChange?: (state: { hasPendingPost: boolean; hasActivePost: boolean }) => void;
  }) => {
    useEffect(() => {
      onBlockingStateChange?.(outboundState);
    }, [onBlockingStateChange]);

    return (
      <div data-testid="outbound-overlay-state" data-allow={allowBlockingPost ? "yes" : "no"} />
    );
  },
}));

vi.mock("../TooltipOverlay", () => ({
  TooltipOverlay: () => null,
}));

vi.mock("../SurveyOverlay", () => ({
  SurveyOverlay: () => <div data-testid="survey-overlay" />,
}));

vi.mock("../hooks/useWidgetSession", () => ({
  useWidgetSession: vi.fn(() => ({
    sessionId: "session_1",
    visitorId: "visitor_1",
    setVisitorId: vi.fn(),
    visitorIdRef: { current: "visitor_1" },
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

vi.mock("../utils/dom", () => ({
  checkElementsAvailable: vi.fn(() => true),
}));

/** Keyboard, focus and small-screen behavior of the widget window (#516). */
describe("Widget window accessibility", () => {
  const workspaceId = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

  function mockQueries() {
    const mockedUseMutation = useMutation as unknown as ReturnType<typeof vi.fn>;
    mockedUseMutation.mockReturnValue(vi.fn().mockResolvedValue(undefined));
    const mockedUseQuery = useQuery as unknown as ReturnType<typeof vi.fn>;
    mockedUseQuery.mockImplementation((queryRef: unknown, args: unknown) => {
      if (args === "skip") return undefined;
      const path = getFunctionPath(queryRef).replace(".", ":");
      switch (path) {
        case "workspaces:get":
          return { _id: workspaceId, name: "Acme" };
        case "workspaces:validateOrigin":
          return { valid: true };
        case "conversations:getTotalUnreadForVisitor":
          return 0;
        case "officeHours:isCurrentlyOpen":
          return { isOpen: true };
        case "automationSettings:getOrCreate":
          return {};
        case "tourProgress:getAvailableTours":
        case "surveys:getActiveSurveys":
        case "tours:listAll":
        case "conversations:listByVisitor":
        case "articles:searchForVisitor":
        case "articles:listForVisitor":
        case "collections:listHierarchyForVisitor":
        case "checklists:getEligible":
        case "tooltips:getAvailableTooltips":
          return [];
        default:
          return undefined;
      }
    });
  }

  function mockScreenWidth(isSmall: boolean) {
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({
        matches: isSmall && query === "(max-width: 480px)",
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }))
    );
  }

  async function openWidget() {
    render(<Widget workspaceId={workspaceId} />);
    const launcher = await screen.findByTestId("widget-launcher");
    launcher.focus();
    fireEvent.click(launcher);
    return { launcher, dialog: await screen.findByRole("dialog", { name: "Acme" }) };
  }

  function pressEscape(target: Element) {
    fireEvent.keyDown(target, { key: "Escape" });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    mockQueries();
    mockScreenWidth(false);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.documentElement.style.removeProperty("overflow");
    document.body.style.removeProperty("overflow");
  });

  it("announces the window the launcher opens", async () => {
    render(<Widget workspaceId={workspaceId} />);
    const launcher = await screen.findByTestId("widget-launcher");
    expect(launcher).toHaveAttribute("aria-haspopup", "dialog");
    expect(launcher).toHaveAttribute("aria-expanded", "false");
    expect(launcher).toHaveAttribute("aria-controls", "answel-widget-window");
  });

  it("opens a dialog named after the workspace and moves the focus into it", async () => {
    const { dialog } = await openWidget();
    expect(dialog).toHaveAttribute("id", "answel-widget-window");
    // Windowed on a large screen: the page stays usable, so not modal
    expect(dialog).not.toHaveAttribute("aria-modal");
    await waitFor(() => expect(dialog).toHaveFocus());
    // The tabs keep their names (end-to-end helpers click them by role and name)
    expect(screen.getByRole("navigation")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Messages" })).toBeInTheDocument();
  });

  it("closes with Escape and gives the focus back to the launcher", async () => {
    const { dialog } = await openWidget();
    await waitFor(() => expect(dialog).toHaveFocus());

    pressEscape(dialog);

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByTestId("widget-launcher")).toHaveFocus();
  });

  it("closes with the close button and gives the focus back to the launcher", async () => {
    await openWidget();
    const close = screen.getByRole("button", { name: "Close" });
    close.focus();
    fireEvent.click(close);

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByTestId("widget-launcher")).toHaveFocus();
  });

  it("stays open when a dialog on top of it handled Escape first", async () => {
    const { dialog } = await openWidget();
    const overlayHandler = (event: KeyboardEvent) => event.preventDefault();
    document.addEventListener("keydown", overlayHandler, true);
    try {
      pressEscape(dialog);
    } finally {
      document.removeEventListener("keydown", overlayHandler, true);
    }
    expect(screen.getByRole("dialog", { name: "Acme" })).toBeInTheDocument();
  });

  it("covers a small screen as a modal: page scroll locked until closed, Tab kept inside", async () => {
    mockScreenWidth(true);
    document.body.style.setProperty("overflow", "auto");
    const { dialog } = await openWidget();

    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog.closest(".answel-widget")).toHaveClass("answel-widget-open");
    expect(document.body.style.getPropertyValue("overflow")).toBe("hidden");
    expect(document.documentElement.style.getPropertyValue("overflow")).toBe("hidden");

    // Tab on the last control goes back to the first, Shift+Tab on the first to the last
    const buttons = Array.from(dialog.querySelectorAll<HTMLElement>("a[href], button"));
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    last.focus();
    fireEvent.keyDown(last, { key: "Tab" });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: "Tab", shiftKey: true });
    expect(last).toHaveFocus();

    pressEscape(last);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    // The page's own value comes back
    expect(document.body.style.getPropertyValue("overflow")).toBe("auto");
    expect(document.documentElement.style.getPropertyValue("overflow")).toBe("");
  });
});
