import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "@answel/convex/dataModel";
import { getFunctionName, type FunctionReference } from "convex/server";
import { WidgetLanguageProvider } from "../i18n";
import { TicketsList } from "../components/TicketsList";
import { TicketDetail } from "../components/TicketDetail";
import { useWidgetTicketFlow } from "./useWidgetTicketFlow";

const mockUseWidgetQuery = vi.fn();
const mockUseWidgetMutation = vi.fn();

vi.mock("../lib/convex/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/convex/hooks")>();
  return {
    ...actual,
    useWidgetQuery: (...args: unknown[]) => mockUseWidgetQuery(...args),
    useWidgetMutation: (...args: unknown[]) => mockUseWidgetMutation(...args),
  };
});

function TicketFlowHarness({
  sessionToken,
  language = "en",
}: {
  sessionToken: string | null;
  language?: "en" | "fr" | "es" | "de";
}) {
  const flow = useWidgetTicketFlow({
    activeWorkspaceId: "workspace_1",
    isValidIdFormat: true,
    visitorId: "visitor_1" as Id<"visitors">,
    sessionToken,
    sessionTokenRef: { current: sessionToken },
    onViewChange: vi.fn(),
    onTabChange: vi.fn(),
    language,
  });

  return (
    <WidgetLanguageProvider language={language}>
      {flow.selectedTicket ? (
        <TicketDetail
          ticket={flow.selectedTicket}
          onBack={flow.handleBackFromTickets}
          onClose={vi.fn()}
          onAddComment={flow.handleAddTicketComment}
          onUploadAttachments={flow.uploadCommentAttachments}
          onRemoveAttachment={flow.removeCommentAttachment}
          pendingAttachments={flow.commentAttachments}
          isUploadingAttachments={flow.isUploadingAttachments}
          errorFeedback={flow.ticketErrorFeedback}
        />
      ) : (
        <TicketsList tickets={flow.visitorTickets} onSelectTicket={flow.handleSelectTicket} />
      )}
    </WidgetLanguageProvider>
  );
}

describe("useWidgetTicketFlow (#386)", () => {
  beforeEach(() => {
    mockUseWidgetQuery.mockReset();
    mockUseWidgetMutation.mockReset();
    mockUseWidgetMutation.mockReturnValue(vi.fn().mockResolvedValue(null));
  });

  it("queries tickets:get with visitor credentials and renders replies, resolution, description and translated default title", () => {
    const ticketId = "ticket_1" as Id<"tickets">;
    const getCalls: unknown[] = [];

    mockUseWidgetQuery.mockImplementation((ref: FunctionReference<"query">, args: unknown) => {
      const name = getFunctionName(ref);
      if (name === "tickets:listByVisitor") {
        return args === "skip"
          ? undefined
          : [
              {
                _id: ticketId,
                subject: "Ticket from conversation",
                defaultSubject: true,
                visitorLanguage: "fr",
                status: "resolved",
                createdAt: 1_700_000_000_000,
              },
            ];
      }
      if (name === "tickets:get") {
        getCalls.push(args);
        return args === "skip"
          ? undefined
          : {
              _id: ticketId,
              subject: "Ticket from conversation",
              defaultSubject: true,
              visitorLanguage: "fr",
              status: "resolved",
              description: "Mes e-mails partent en spam depuis hier.",
              resolutionSummary: "L'enregistrement SPF manquait, corrigé.",
              comments: [
                {
                  _id: "comment_1",
                  authorType: "agent",
                  content: "Nous vérifions votre configuration DNS.",
                  createdAt: 1_700_000_100_000,
                  isInternal: false,
                },
                {
                  _id: "comment_2",
                  authorType: "system",
                  systemEvent: "resolved",
                  content: "L'enregistrement SPF manquait, corrigé.",
                  createdAt: 1_700_000_200_000,
                  isInternal: false,
                },
              ],
            };
      }
      return undefined;
    });

    render(<TicketFlowHarness sessionToken="wst_valid" language="en" />);

    expect(screen.getByText("Ticket issu de la conversation")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Ticket issu de la conversation/i }));

    expect(getCalls).toContainEqual({
      id: ticketId,
      visitorId: "visitor_1",
      sessionToken: "wst_valid",
    });
    expect(screen.getByText("Ticket issu de la conversation")).toBeInTheDocument();
    expect(screen.getByText("Mes e-mails partent en spam depuis hier.")).toBeInTheDocument();
    expect(screen.getByText("Nous vérifions votre configuration DNS.")).toBeInTheDocument();
    expect(
      screen.getByText("Ticket résolu : L'enregistrement SPF manquait, corrigé.")
    ).toBeInTheDocument();
    expect(screen.getByText("Résolution :")).toBeInTheDocument();
    expect(screen.getByText("L'enregistrement SPF manquait, corrigé.")).toBeInTheDocument();
  });

  it("skips tickets:get while the visitor session token is absent", () => {
    const getCalls: unknown[] = [];

    mockUseWidgetQuery.mockImplementation((ref: FunctionReference<"query">, args: unknown) => {
      const name = getFunctionName(ref);
      if (name === "tickets:get") {
        getCalls.push(args);
      }
      return undefined;
    });

    render(<TicketFlowHarness sessionToken={null} language="en" />);

    expect(getCalls).toEqual(["skip"]);
  });
});
