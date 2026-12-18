import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Id } from "@answel/convex/dataModel";
import { TicketDetail } from "./TicketDetail";
import { TicketsList } from "./TicketsList";
import { WidgetLanguageProvider } from "../i18n";

describe("TicketDetail attachments", () => {
  it("renders ticket and comment attachments and allows removing queued reply files", () => {
    const onRemoveAttachment = vi.fn();

    render(
      <TicketDetail
        ticket={{
          subject: "Billing ticket",
          status: "submitted",
          description: "Please review the attached screenshot.",
          attachments: [
            {
              _id: "ticket-attachment-1",
              fileName: "billing-screenshot.png",
              mimeType: "image/png",
              size: 2048,
              url: "https://example.com/billing-screenshot.png",
            },
          ],
          comments: [
            {
              _id: "comment-1",
              authorType: "agent",
              content: "Here is the log we reviewed.",
              createdAt: Date.now(),
              isInternal: false,
              attachments: [
                {
                  _id: "comment-attachment-1",
                  fileName: "support-log.txt",
                  mimeType: "text/plain",
                  size: 1024,
                  url: "https://example.com/support-log.txt",
                },
              ],
            },
          ],
        }}
        onBack={vi.fn()}
        onClose={vi.fn()}
        onAddComment={vi.fn().mockResolvedValue(undefined)}
        onUploadAttachments={vi.fn()}
        onRemoveAttachment={onRemoveAttachment}
        pendingAttachments={[
          {
            attachmentId: "pending-attachment-1" as Id<"supportAttachments">,
            fileName: "queued-reply.png",
            mimeType: "image/png",
            size: 4096,
            status: "staged",
          },
        ]}
        isUploadingAttachments={false}
        errorFeedback={null}
      />
    );

    expect(screen.getByText("billing-screenshot.png")).toBeInTheDocument();
    expect(screen.getByText("support-log.txt")).toBeInTheDocument();
    expect(screen.getByText("queued-reply.png")).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Remove queued-reply.png"));
    expect(onRemoveAttachment).toHaveBeenCalledWith(
      "pending-attachment-1" as Id<"supportAttachments">
    );
  });

  it("shows root attachments for attachment-only tickets and disables missing attachment URLs", () => {
    render(
      <TicketDetail
        ticket={{
          subject: "Attachment-only ticket",
          status: "submitted",
          attachments: [
            {
              _id: "ticket-attachment-2",
              fileName: "missing-url.png",
              mimeType: "image/png",
              size: 512,
            },
          ],
          comments: [
            {
              _id: "comment-2",
              authorType: "agent",
              content: "",
              createdAt: Date.now(),
              isInternal: false,
              attachments: [
                {
                  _id: "comment-attachment-2",
                  fileName: "missing-log.txt",
                  mimeType: "text/plain",
                  size: 256,
                },
              ],
            },
          ],
        }}
        onBack={vi.fn()}
        onClose={vi.fn()}
        onAddComment={vi.fn().mockResolvedValue(undefined)}
        onUploadAttachments={vi.fn()}
        onRemoveAttachment={vi.fn()}
        pendingAttachments={[]}
        isUploadingAttachments={false}
        errorFeedback={null}
      />
    );

    expect(screen.getByText("Attachments")).toBeInTheDocument();
    expect(screen.getByText("missing-url.png")).toBeInTheDocument();
    expect(screen.getByText("missing-log.txt")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /missing-url\.png/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /missing-log\.txt/i })).not.toBeInTheDocument();
    expect(screen.getByText("missing-url.png").closest("[aria-disabled='true']")).toBeTruthy();
    expect(screen.getByText("missing-log.txt").closest("[aria-disabled='true']")).toBeTruthy();
  });
});

describe("Ticket texts in the visitor's language (#223)", () => {
  it("words the default subject and the resolution comment in the widget language", () => {
    render(
      <WidgetLanguageProvider language="fr">
        <TicketDetail
          ticket={{
            subject: "Ticket from conversation",
            defaultSubject: true,
            status: "resolved",
            resolutionSummary: "Remboursement envoyé.",
            comments: [
              {
                _id: "comment-3",
                authorType: "system",
                systemEvent: "resolved",
                content: "Remboursement envoyé.",
                createdAt: Date.now(),
                isInternal: false,
              },
            ],
          }}
          onBack={vi.fn()}
          onClose={vi.fn()}
          onAddComment={vi.fn().mockResolvedValue(undefined)}
          onUploadAttachments={vi.fn()}
          onRemoveAttachment={vi.fn()}
          pendingAttachments={[]}
          isUploadingAttachments={false}
          errorFeedback={null}
        />
      </WidgetLanguageProvider>
    );

    expect(screen.getByText("Ticket issu de la conversation")).toBeInTheDocument();
    expect(screen.queryByText("Ticket from conversation")).not.toBeInTheDocument();
    expect(screen.getByText("Ticket résolu : Remboursement envoyé.")).toBeInTheDocument();
  });

  it("words the default subject in the tickets list", () => {
    render(
      <WidgetLanguageProvider language="de">
        <TicketsList
          tickets={[
            {
              _id: "ticket-1" as Id<"tickets">,
              subject: "Ticket from conversation",
              defaultSubject: true,
              status: "submitted",
              createdAt: Date.now(),
            },
          ]}
          onSelectTicket={vi.fn()}
        />
      </WidgetLanguageProvider>
    );

    expect(screen.getByText("Ticket aus dem Gespräch")).toBeInTheDocument();
  });

  it("uses detected ticket visitorLanguage even when the widget browser language is English (#386)", () => {
    render(
      <WidgetLanguageProvider language="en">
        <TicketDetail
          ticket={{
            subject: "Ticket from conversation",
            defaultSubject: true,
            visitorLanguage: "fr",
            status: "resolved",
            description: "Mes e-mails partent en spam.",
            resolutionSummary: "L'enregistrement SPF manquait, corrigé.",
            comments: [
              {
                _id: "comment-public-agent",
                authorType: "agent",
                content: "Nous vérifions votre domaine.",
                createdAt: Date.now() - 2000,
                isInternal: false,
              },
              {
                _id: "comment-internal-note",
                authorType: "agent",
                content: "Internal debug note",
                createdAt: Date.now() - 1500,
                isInternal: true,
              },
              {
                _id: "comment-visitor",
                authorType: "visitor",
                content: "Merci beaucoup.",
                createdAt: Date.now() - 1000,
                isInternal: false,
              },
              {
                _id: "comment-resolved",
                authorType: "system",
                systemEvent: "resolved",
                content: "L'enregistrement SPF manquait, corrigé.",
                createdAt: Date.now(),
                isInternal: false,
              },
            ],
          }}
          onBack={vi.fn()}
          onClose={vi.fn()}
          onAddComment={vi.fn().mockResolvedValue(undefined)}
          onUploadAttachments={vi.fn()}
          onRemoveAttachment={vi.fn()}
          pendingAttachments={[]}
          isUploadingAttachments={false}
          errorFeedback={null}
        />
      </WidgetLanguageProvider>
    );

    expect(screen.getByText("Ticket issu de la conversation")).toBeInTheDocument();
    expect(screen.queryByText("Ticket from conversation")).not.toBeInTheDocument();
    expect(screen.getByText("Mes e-mails partent en spam.")).toBeInTheDocument();
    expect(screen.getByText("Nous vérifions votre domaine.")).toBeInTheDocument();
    expect(screen.getByText("Merci beaucoup.")).toBeInTheDocument();
    expect(screen.queryByText("Internal debug note")).not.toBeInTheDocument();
    expect(
      screen.getByText("Ticket résolu : L'enregistrement SPF manquait, corrigé.")
    ).toBeInTheDocument();
    expect(screen.getByText("Résolution :")).toBeInTheDocument();
    expect(screen.getByText("L'enregistrement SPF manquait, corrigé.")).toBeInTheDocument();
  });

  it("uses detected ticket visitorLanguage in the tickets list when browser language is English (#386)", () => {
    render(
      <WidgetLanguageProvider language="en">
        <TicketsList
          tickets={[
            {
              _id: "ticket-2" as Id<"tickets">,
              subject: "Ticket from conversation",
              defaultSubject: true,
              visitorLanguage: "fr",
              status: "resolved",
              createdAt: Date.now(),
            },
          ]}
          onSelectTicket={vi.fn()}
        />
      </WidgetLanguageProvider>
    );

    expect(screen.getByText("Ticket issu de la conversation")).toBeInTheDocument();
    expect(screen.queryByText("Ticket from conversation")).not.toBeInTheDocument();
  });

  it.each([
    ["en", "Back"],
    ["fr", "Retour"],
    ["es", "Volver"],
    ["de", "Zurück"],
  ] as const)(
    "exposes a translated aria-label (%s -> %s) on the ticket detail back button (#481)",
    (language, expectedLabel) => {
      const onBack = vi.fn();

      const { rerender } = render(
        <WidgetLanguageProvider language={language}>
          <TicketDetail
            ticket={{
              subject: "Billing question",
              status: "submitted",
            }}
            onBack={onBack}
            onClose={vi.fn()}
            onAddComment={vi.fn().mockResolvedValue(undefined)}
            onUploadAttachments={vi.fn()}
            onRemoveAttachment={vi.fn()}
            pendingAttachments={[]}
            isUploadingAttachments={false}
            errorFeedback={null}
          />
        </WidgetLanguageProvider>
      );

      const backButton = screen.getByRole("button", { name: expectedLabel });
      expect(backButton).toHaveAttribute("aria-label", expectedLabel);
      fireEvent.click(backButton);
      expect(onBack).toHaveBeenCalledTimes(1);

      // The translated aria-label is also present while the ticket is still loading.
      rerender(
        <WidgetLanguageProvider language={language}>
          <TicketDetail
            ticket={undefined}
            onBack={onBack}
            onClose={vi.fn()}
            onAddComment={vi.fn().mockResolvedValue(undefined)}
            onUploadAttachments={vi.fn()}
            onRemoveAttachment={vi.fn()}
            pendingAttachments={[]}
            isUploadingAttachments={false}
            errorFeedback={null}
          />
        </WidgetLanguageProvider>
      );

      expect(screen.getByRole("button", { name: expectedLabel })).toHaveAttribute(
        "aria-label",
        expectedLabel
      );
    }
  );
});
