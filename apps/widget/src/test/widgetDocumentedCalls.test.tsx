import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, waitFor } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "@answel/convex/dataModel";
import { buildCustomAttributesPatch, mergeWidgetCustomAttributes } from "../utils/customAttributes";

type MockHandler = (...args: unknown[]) => unknown;
const mutationHandlers = new Map<string, MockHandler>();
const queryHandlers = new Map<string, MockHandler>();

vi.mock("../lib/convex/transport", () => ({
  WidgetConvexProvider: ({ children }: { children: React.ReactNode }) => children,
  useRealtimeDemand: vi.fn(),
}));

vi.mock("../lib/convex/hooks", () => ({
  widgetQueryRef: (name: string) => ({ __kind: "query", name }),
  widgetMutationRef: (name: string) => ({ __kind: "mutation", name }),
  widgetActionRef: (name: string) => ({ __kind: "action", name }),
  useWidgetQuery: (ref: unknown, args: unknown) => {
    if (args === "skip") return undefined;
    const name =
      typeof ref === "object" && ref !== null && "name" in ref
        ? String((ref as { name: unknown }).name)
        : getFunctionName(ref as never);
    const fn = queryHandlers.get(name);
    return fn ? fn(args) : undefined;
  },
  useWidgetMutation: (ref: unknown) => {
    const name =
      typeof ref === "object" && ref !== null && "name" in ref
        ? String((ref as { name: unknown }).name)
        : getFunctionName(ref as never);
    return (...callArgs: unknown[]) => {
      const fn = mutationHandlers.get(name);
      return fn ? fn(...callArgs) : Promise.resolve(null);
    };
  },
  useWidgetAction: () => vi.fn().mockResolvedValue(null),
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
vi.mock("../TourOverlay", () => ({ TourOverlay: () => null }));
vi.mock("../OutboundOverlay", () => ({ OutboundOverlay: () => null }));
vi.mock("../TooltipOverlay", () => ({ TooltipOverlay: () => null }));
vi.mock("../SurveyOverlay", () => ({ SurveyOverlay: () => null }));

const WORKSPACE_ID = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" as Id<"workspaces">;
const CONVEX_URL = "https://example.convex.cloud";
const LOADER_PATH = resolve(__dirname, "../../../../scripts/widget-loader.js");

function runLoaderWithScript(
  dataset: Record<string, string>,
  settings?: Record<string, unknown>
): Record<string, unknown> | undefined {
  const win = window as Window & {
    answelSettings?: Record<string, unknown>;
    __ANSWEL_WIDGET_AUTO_INIT_CONFIG?: Record<string, unknown>;
    AnswelWidget?: Record<string, unknown>;
  };
  delete win.answelSettings;
  delete win.__ANSWEL_WIDGET_AUTO_INIT_CONFIG;
  delete win.AnswelWidget;

  if (settings) {
    win.answelSettings = settings;
  }

  const scriptEl = document.createElement("script");
  scriptEl.src = "https://cdn.answel.com/widget.js";
  for (const [key, value] of Object.entries(dataset)) {
    scriptEl.setAttribute(`data-${key}`, value);
  }

  const originalCurrentScript = Object.getOwnPropertyDescriptor(document, "currentScript");
  const originalFetch = globalThis.fetch;
  globalThis.fetch = vi.fn(() => new Promise<Response>(() => {})) as unknown as typeof fetch;

  Object.defineProperty(document, "currentScript", {
    configurable: true,
    get: () => scriptEl,
  });

  try {
    const loaderSource = readFileSync(LOADER_PATH, "utf8");
    new Function(loaderSource)();
    return win.__ANSWEL_WIDGET_AUTO_INIT_CONFIG;
  } finally {
    if (originalCurrentScript) {
      Object.defineProperty(document, "currentScript", originalCurrentScript);
    } else {
      delete (document as { currentScript?: unknown }).currentScript;
    }
    globalThis.fetch = originalFetch;
    delete win.answelSettings;
    delete win.__ANSWEL_WIDGET_AUTO_INIT_CONFIG;
    delete win.AnswelWidget;
  }
}

describe("widget documented public API and loader (#285)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    mutationHandlers.clear();
    queryHandlers.clear();
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });

    queryHandlers.set(
      "workspaces:get",
      vi.fn(() => ({ _id: WORKSPACE_ID }))
    );
    queryHandlers.set(
      "workspaces:validateOrigin",
      vi.fn(() => ({ valid: true }))
    );
    queryHandlers.set(
      "messengerSettings:getPublicSettings",
      vi.fn(() => ({
        showLauncher: true,
        supportedLanguages: ["en", "fr", "es", "de"],
        defaultLanguage: "en",
      }))
    );
    queryHandlers.set(
      "conversations:getTotalUnreadForVisitor",
      vi.fn(() => 0)
    );
    queryHandlers.set(
      "conversations:listByVisitor",
      vi.fn(() => [])
    );
    queryHandlers.set(
      "automationSettings:getOrCreate",
      vi.fn(() => ({}))
    );
    queryHandlers.set(
      "commonIssueButtons:list",
      vi.fn(() => [])
    );
    queryHandlers.set(
      "officeHours:isCurrentlyOpen",
      vi.fn(() => ({ isOpen: true }))
    );
    queryHandlers.set(
      "tourProgress:getAvailableTours",
      vi.fn(() => [])
    );
    queryHandlers.set(
      "tours:listAll",
      vi.fn(() => [])
    );
    queryHandlers.set(
      "checklists:getEligible",
      vi.fn(() => [])
    );
    queryHandlers.set(
      "surveys:getActiveSurveys",
      vi.fn(() => [])
    );
    queryHandlers.set(
      "tooltips:getAvailableTooltips",
      vi.fn(() => [])
    );
    queryHandlers.set(
      "articles:listForVisitor",
      vi.fn(() => [])
    );
    queryHandlers.set(
      "collections:listHierarchyForVisitor",
      vi.fn(() => [])
    );
  });

  afterEach(async () => {
    const main = await import("../main");
    act(() => {
      main.destroy();
    });
  });

  describe("1. data-answel-language", () => {
    it("reads data-answel-language in the CDN loader bootstrap config", () => {
      const config = runLoaderWithScript({
        "answel-convex-url": CONVEX_URL,
        "answel-workspace-id": WORKSPACE_ID,
        "answel-language": "fr",
      });

      expect(config).toMatchObject({
        convexUrl: CONVEX_URL,
        workspaceId: WORKSPACE_ID,
        language: "fr",
      });
    });

    it("lets window.answelSettings override data-answel-language and keeps it when omitted", () => {
      const preserved = runLoaderWithScript(
        {
          "answel-convex-url": CONVEX_URL,
          "answel-workspace-id": WORKSPACE_ID,
          "answel-language": "fr",
        },
        { language: undefined, trackPageViews: true }
      );
      expect(preserved?.language).toBe("fr");

      const overridden = runLoaderWithScript(
        {
          "answel-convex-url": CONVEX_URL,
          "answel-workspace-id": WORKSPACE_ID,
          "answel-language": "fr",
        },
        { language: "de" }
      );
      expect(overridden?.language).toBe("de");
    });

    it("renders the widget UI in the forced language passed to init", async () => {
      mutationHandlers.set(
        "widgetSessions:boot",
        vi.fn().mockResolvedValue({
          visitor: { _id: "visitor_lang" as Id<"visitors"> },
          sessionToken: "wst_lang",
          expiresAt: Date.now() + 60_000,
        })
      );

      const main = await import("../main");
      act(() => {
        main.init({
          convexUrl: CONVEX_URL,
          workspaceId: WORKSPACE_ID,
          language: "fr",
        });
      });

      await waitFor(() => {
        const container = document.getElementById("answel-widget");
        const launcher = container?.shadowRoot?.querySelector('[data-testid="widget-launcher"]');
        expect(launcher?.getAttribute("aria-label")).toBe("Ouvrir la messagerie");
        expect(container?.shadowRoot?.querySelector(".answel-widget")?.getAttribute("lang")).toBe(
          "fr"
        );
      });
    });
  });

  describe("2. identify queue and replay during loading", () => {
    it("queues identify calls made before init/mount and replays them in order once booted", async () => {
      const bootMock = vi.fn().mockResolvedValue({
        visitor: { _id: "visitor_queued" as Id<"visitors"> },
        sessionToken: "wst_queued",
        expiresAt: Date.now() + 60_000,
      });
      const identifyMock = vi.fn().mockResolvedValue(null);
      mutationHandlers.set("widgetSessions:boot", bootMock);
      mutationHandlers.set("visitors:identify", identifyMock);

      const main = await import("../main");
      act(() => {
        main.identify({
          userId: "usr_1",
          email: "first@example.com",
          customAttributes: { step: 1 },
        });
        main.identify({ userId: "usr_1", name: "First User", customAttributes: { step: 2 } });
        main.init({ convexUrl: CONVEX_URL, workspaceId: WORKSPACE_ID });
      });

      await waitFor(() => {
        expect(identifyMock).toHaveBeenCalledTimes(2);
      });

      expect(identifyMock).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          visitorId: "visitor_queued",
          sessionToken: "wst_queued",
          externalUserId: "usr_1",
          email: "first@example.com",
          customAttributes: { step: 1 },
        })
      );
      expect(identifyMock).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          visitorId: "visitor_queued",
          sessionToken: "wst_queued",
          externalUserId: "usr_1",
          name: "First User",
          customAttributes: { step: 2 },
        })
      );
    });

    it("queues identify calls made while widgetSessions:boot is still in flight", async () => {
      let resolveBoot!: (value: {
        visitor: { _id: Id<"visitors"> };
        sessionToken: string;
        expiresAt: number;
      }) => void;
      const bootMock = vi.fn(
        () =>
          new Promise<{
            visitor: { _id: Id<"visitors"> };
            sessionToken: string;
            expiresAt: number;
          }>((resolvePromise) => {
            resolveBoot = resolvePromise;
          })
      );
      const identifyMock = vi.fn().mockResolvedValue(null);
      mutationHandlers.set("widgetSessions:boot", bootMock);
      mutationHandlers.set("visitors:identify", identifyMock);

      const main = await import("../main");
      act(() => {
        main.init({ convexUrl: CONVEX_URL, workspaceId: WORKSPACE_ID });
      });

      await waitFor(() => {
        expect(bootMock).toHaveBeenCalledTimes(1);
      });

      act(() => {
        main.identify({
          userId: "usr_inflight",
          userHash: "hash_123",
          customAttributes: { plan: "pro" },
        });
      });

      expect(identifyMock).not.toHaveBeenCalled();

      await act(async () => {
        resolveBoot({
          visitor: { _id: "visitor_inflight" as Id<"visitors"> },
          sessionToken: "wst_inflight",
          expiresAt: Date.now() + 60_000,
        });
      });

      await waitFor(() => {
        expect(identifyMock).toHaveBeenCalledTimes(1);
      });

      expect(identifyMock).toHaveBeenCalledWith(
        expect.objectContaining({
          visitorId: "visitor_inflight",
          sessionToken: "wst_inflight",
          externalUserId: "usr_inflight",
          userHash: "hash_123",
          customAttributes: { plan: "pro" },
        })
      );
    });
  });

  describe("3. destroy() session clearing and clean unmount", () => {
    it("revokes the session token, clears stored identifiers, unmounts the widget, and starts fresh on next init", async () => {
      const bootMock = vi
        .fn()
        .mockResolvedValueOnce({
          visitor: { _id: "visitor_1" as Id<"visitors"> },
          sessionToken: "wst_first",
          expiresAt: Date.now() + 60_000,
        })
        .mockResolvedValueOnce({
          visitor: { _id: "visitor_2" as Id<"visitors"> },
          sessionToken: "wst_second",
          expiresAt: Date.now() + 60_000,
        });
      const revokeMock = vi.fn().mockResolvedValue({ success: true });
      mutationHandlers.set("widgetSessions:boot", bootMock);
      mutationHandlers.set("widgetSessions:revoke", revokeMock);

      localStorage.setItem("answel_visitor_id", "visitor_1");
      sessionStorage.setItem("answel_visitor_language", "visitor_1:en");
      sessionStorage.setItem(
        "answel_event_queue",
        JSON.stringify([{ type: "event", at: Date.now() }])
      );
      sessionStorage.setItem("answel_email_dismissed", "true");

      const main = await import("../main");
      act(() => {
        main.init({ convexUrl: CONVEX_URL, workspaceId: WORKSPACE_ID });
      });

      await waitFor(() => {
        expect(bootMock).toHaveBeenCalledTimes(1);
      });
      const firstSessionId = localStorage.getItem("answel_session_id");
      expect(firstSessionId).toMatch(/^session_/);
      expect(document.getElementById("answel-widget")).not.toBeNull();

      act(() => {
        main.destroy();
      });

      expect(revokeMock).toHaveBeenCalledWith({ sessionToken: "wst_first" });
      expect(document.getElementById("answel-widget")).toBeNull();
      expect(localStorage.getItem("answel_session_id")).toBeNull();
      expect(localStorage.getItem("answel_visitor_id")).toBeNull();
      expect(sessionStorage.getItem("answel_visitor_language")).toBeNull();
      expect(sessionStorage.getItem("answel_event_queue")).toBeNull();
      expect(sessionStorage.getItem("answel_email_dismissed")).toBeNull();

      act(() => {
        main.init({ convexUrl: CONVEX_URL, workspaceId: WORKSPACE_ID });
      });

      await waitFor(() => {
        expect(bootMock).toHaveBeenCalledTimes(2);
      });
      const secondSessionId = localStorage.getItem("answel_session_id");
      expect(secondSessionId).toMatch(/^session_/);
      expect(secondSessionId).not.toBe(firstSessionId);
    });

    it("revokes a late boot session if destroy() is called while boot is in flight", async () => {
      let resolveBoot!: (value: {
        visitor: { _id: Id<"visitors"> };
        sessionToken: string;
        expiresAt: number;
      }) => void;
      const bootMock = vi.fn(
        () =>
          new Promise<{
            visitor: { _id: Id<"visitors"> };
            sessionToken: string;
            expiresAt: number;
          }>((resolvePromise) => {
            resolveBoot = resolvePromise;
          })
      );
      const revokeMock = vi.fn().mockResolvedValue({ success: true });
      mutationHandlers.set("widgetSessions:boot", bootMock);
      mutationHandlers.set("widgetSessions:revoke", revokeMock);

      const main = await import("../main");
      act(() => {
        main.init({ convexUrl: CONVEX_URL, workspaceId: WORKSPACE_ID });
      });

      await waitFor(() => {
        expect(bootMock).toHaveBeenCalledTimes(1);
      });

      act(() => {
        main.destroy();
      });

      await act(async () => {
        resolveBoot({
          visitor: { _id: "visitor_late" as Id<"visitors"> },
          sessionToken: "wst_late",
          expiresAt: Date.now() + 60_000,
        });
      });

      expect(revokeMock).toHaveBeenCalledWith({ sessionToken: "wst_late" });
    });
  });

  describe("4. customAttributes payload and merging", () => {
    it("omits customAttributes on boot when user has none instead of sending an empty object", async () => {
      const bootMock = vi.fn().mockResolvedValue({
        visitor: { _id: "visitor_attrs" as Id<"visitors"> },
        sessionToken: "wst_attrs",
        expiresAt: Date.now() + 60_000,
      });
      mutationHandlers.set("widgetSessions:boot", bootMock);

      const main = await import("../main");
      act(() => {
        main.init({ convexUrl: CONVEX_URL, workspaceId: WORKSPACE_ID });
      });

      await waitFor(() => {
        expect(bootMock).toHaveBeenCalledTimes(1);
      });

      expect(bootMock.mock.calls[0][0]).not.toHaveProperty("customAttributes");
    });

    it("drops undefined values, preserves null for deletion, and merges attributes", () => {
      expect(
        buildCustomAttributesPatch({
          company: "Acme",
          customAttributes: {
            plan: "pro",
            absent: undefined,
            removed: null,
          },
        })
      ).toEqual({
        company: "Acme",
        plan: "pro",
        removed: null,
      });

      expect(
        buildCustomAttributesPatch({ customAttributes: { absent: undefined } })
      ).toBeUndefined();

      expect(
        mergeWidgetCustomAttributes(
          { plan: "starter", role: "owner", oldKey: "value" },
          { plan: "pro", role: undefined, oldKey: null }
        )
      ).toEqual({
        plan: "pro",
        role: "owner",
      });
    });
  });
});
