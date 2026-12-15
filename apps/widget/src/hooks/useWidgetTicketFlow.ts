import { useCallback, useMemo, useState, type MutableRefObject } from "react";
import type { WidgetLanguage } from "@answel/types";
import { createTranslator } from "../i18n";
import { getVisitorErrorFeedback, validateVisitorAttachments } from "../utils/visitorFeedback";
import type { Id } from "@answel/convex/dataModel";
import {
  uploadSupportAttachments,
  type ErrorFeedbackMessage,
  type StagedSupportAttachment,
  type SupportAttachmentDescriptor,
  type SupportAttachmentFinalizeResult,
} from "@answel/web-shared";
import { normalizeTicketFormData } from "../widgetShell/helpers";
import type { TicketFormData, WidgetView } from "../widgetShell/types";
import {
  useWidgetMutation,
  useWidgetQuery,
  widgetMutationRef,
  widgetQueryRef,
} from "../lib/convex/hooks";

interface UseWidgetTicketFlowOptions {
  activeWorkspaceId?: string;
  isValidIdFormat: boolean;
  visitorId: Id<"visitors"> | null;
  sessionToken: string | null;
  sessionTokenRef: MutableRefObject<string | null | undefined>;
  onViewChange: (view: WidgetView) => void;
  onTabChange: (tab: "tickets") => void;
  language: WidgetLanguage;
}

type TicketField = {
  id: string;
  type: "text" | "textarea" | "select" | "multi-select" | "number" | "date";
  label: string;
  placeholder?: string;
  required: boolean;
  options?: string[];
};

type VisitorTicketRecord = {
  _id: Id<"tickets">;
  subject: string;
  defaultSubject?: boolean;
  visitorLanguage?: string;
  status: string;
  createdAt: number;
  attachments?: SupportAttachmentDescriptor[];
};

type TicketDetailRecord = {
  _id: Id<"tickets">;
  subject: string;
  defaultSubject?: boolean;
  visitorLanguage?: string;
  status: string;
  description?: string;
  resolutionSummary?: string;
  attachments?: SupportAttachmentDescriptor[];
  comments?: Array<{
    _id: string;
    authorType: string;
    content: string;
    createdAt: number;
    isInternal: boolean;
    systemEvent?: "resolved";
    attachments?: SupportAttachmentDescriptor[];
  }>;
};

type TicketFormRecord = {
  _id: string;
  description?: string;
  fields: TicketField[];
} | null;

const visitorTicketsQueryRef = widgetQueryRef<
  { visitorId: Id<"visitors">; sessionToken: string; workspaceId: Id<"workspaces"> },
  VisitorTicketRecord[]
>("tickets:listByVisitor");

const ticketGetQueryRef = widgetQueryRef<
  { id: Id<"tickets">; visitorId?: Id<"visitors">; sessionToken?: string },
  TicketDetailRecord | null
>("tickets:get");

const defaultTicketFormQueryRef = widgetQueryRef<
  { workspaceId: Id<"workspaces"> },
  TicketFormRecord
>("ticketForms:getDefaultForVisitor");

const addTicketCommentMutationRef = widgetMutationRef<
  {
    ticketId: Id<"tickets">;
    visitorId: Id<"visitors">;
    content: string;
    attachmentIds?: Id<"supportAttachments">[];
    sessionToken?: string;
  },
  null
>("tickets:addComment");

const createTicketMutationRef = widgetMutationRef<
  {
    workspaceId: Id<"workspaces">;
    visitorId: Id<"visitors">;
    sessionToken?: string;
    subject: string;
    description?: string;
    attachmentIds?: Id<"supportAttachments">[];
    formId?: string;
    formData: TicketFormData;
  },
  Id<"tickets">
>("tickets:create");

const generateSupportAttachmentUploadUrlRef = widgetMutationRef<
  {
    workspaceId: Id<"workspaces">;
    visitorId?: Id<"visitors">;
    sessionToken?: string;
  },
  string
>("supportAttachments:generateUploadUrl");

const finalizeSupportAttachmentUploadRef = widgetMutationRef<
  {
    workspaceId: Id<"workspaces">;
    visitorId?: Id<"visitors">;
    sessionToken?: string;
    storageId: Id<"_storage">;
    fileName?: string;
  },
  SupportAttachmentFinalizeResult<Id<"supportAttachments">>
>("supportAttachments:finalizeUpload");

export function useWidgetTicketFlow({
  activeWorkspaceId,
  isValidIdFormat,
  visitorId,
  sessionToken,
  sessionTokenRef,
  onViewChange,
  onTabChange,
  language,
}: UseWidgetTicketFlowOptions) {
  const t = useMemo(() => createTranslator(language), [language]);
  const [selectedTicketId, setSelectedTicketId] = useState<Id<"tickets"> | null>(null);
  const [isSubmittingTicket, setIsSubmittingTicket] = useState(false);
  const [ticketErrorFeedback, setTicketErrorFeedback] = useState<ErrorFeedbackMessage | null>(null);
  const [createTicketAttachments, setCreateTicketAttachments] = useState<
    StagedSupportAttachment<Id<"supportAttachments">>[]
  >([]);
  const [commentAttachments, setCommentAttachments] = useState<
    StagedSupportAttachment<Id<"supportAttachments">>[]
  >([]);
  const [isUploadingAttachments, setIsUploadingAttachments] = useState(false);

  const visitorTickets = useWidgetQuery(
    visitorTicketsQueryRef,
    isValidIdFormat && visitorId && sessionToken
      ? { visitorId, sessionToken, workspaceId: activeWorkspaceId as Id<"workspaces"> }
      : "skip"
  ) as VisitorTicketRecord[] | undefined;

  const selectedTicket = useWidgetQuery(
    ticketGetQueryRef,
    isValidIdFormat && selectedTicketId && visitorId && sessionToken
      ? {
          id: selectedTicketId,
          visitorId,
          sessionToken,
        }
      : "skip"
  ) as TicketDetailRecord | null | undefined;

  const ticketForm = useWidgetQuery(
    defaultTicketFormQueryRef,
    isValidIdFormat ? { workspaceId: activeWorkspaceId as Id<"workspaces"> } : "skip"
  ) as TicketFormRecord | undefined;

  const addTicketComment = useWidgetMutation(addTicketCommentMutationRef);
  const createTicket = useWidgetMutation(createTicketMutationRef);
  const generateSupportAttachmentUploadUrl = useWidgetMutation(
    generateSupportAttachmentUploadUrlRef
  );
  const finalizeSupportAttachmentUpload = useWidgetMutation(finalizeSupportAttachmentUploadRef);

  const handleBackFromTickets = useCallback(() => {
    setTicketErrorFeedback(null);
    setSelectedTicketId(null);
    setCommentAttachments([]);
    onTabChange("tickets");
    onViewChange("conversation-list");
  }, [onTabChange, onViewChange]);

  const openTicketCreate = useCallback(() => {
    setTicketErrorFeedback(null);
    setSelectedTicketId(null);
    setCreateTicketAttachments([]);
    onViewChange("ticket-create");
  }, [onViewChange]);

  const handleSelectTicket = useCallback(
    (ticketId: Id<"tickets">) => {
      setCommentAttachments([]);
      setSelectedTicketId(ticketId);
      onViewChange("ticket-detail");
    },
    [onViewChange]
  );

  const handleSubmitTicket = useCallback(
    async (formData: Record<string, unknown>) => {
      if (!visitorId || !activeWorkspaceId || isSubmittingTicket) return;
      setTicketErrorFeedback(null);

      const ticketFields = (ticketForm?.fields ?? []) as TicketField[];
      const getFieldValueByHint = (hints: string[]): string | undefined => {
        const matchingField = ticketFields.find((field) => {
          const fieldKey = `${field.label ?? ""} ${field.id}`.toLowerCase();
          return hints.some((hint) => fieldKey.includes(hint));
        });
        if (!matchingField) return undefined;

        const value = formData[matchingField.id];
        return typeof value === "string" ? value : undefined;
      };

      const subject =
        (formData.subject as string) ||
        (formData.Subject as string) ||
        getFieldValueByHint(["subject", "title"]) ||
        t("ticketCreate.defaultSubject");
      const description =
        (formData.description as string) ||
        (formData.Description as string) ||
        getFieldValueByHint(["description", "details", "message"]);

      if (!subject.trim()) {
        setTicketErrorFeedback({
          message: t("ticketCreate.subjectRequired"),
          nextAction: t("ticketCreate.subjectRequiredNextAction"),
        });
        return;
      }

      setIsSubmittingTicket(true);
      try {
        const ticketId = await createTicket({
          workspaceId: activeWorkspaceId as Id<"workspaces">,
          visitorId,
          sessionToken: sessionTokenRef.current ?? undefined,
          subject: subject.trim(),
          description: description?.trim(),
          attachmentIds: createTicketAttachments.map((attachment) => attachment.attachmentId),
          formId: ticketForm?._id,
          formData: normalizeTicketFormData(formData) as TicketFormData,
        });
        setSelectedTicketId(ticketId);
        setCreateTicketAttachments([]);
        onViewChange("ticket-detail");
      } catch (error) {
        console.error("Failed to create ticket:", error);
        setTicketErrorFeedback(
          getVisitorErrorFeedback(
            error,
            { fallbackKey: "ticketCreate.submitFailed", nextActionKey: "error.tryAgain" },
            t,
            language
          )
        );
      } finally {
        setIsSubmittingTicket(false);
      }
    },
    [
      activeWorkspaceId,
      createTicketAttachments,
      createTicket,
      isSubmittingTicket,
      language,
      onViewChange,
      sessionTokenRef,
      t,
      ticketForm,
      visitorId,
    ]
  );

  const handleAddTicketComment = useCallback(
    async (content: string) => {
      if (!selectedTicketId || !visitorId) return;
      try {
        setTicketErrorFeedback(null);
        await addTicketComment({
          ticketId: selectedTicketId,
          visitorId,
          content,
          attachmentIds: commentAttachments.map((attachment) => attachment.attachmentId),
          sessionToken: sessionTokenRef.current ?? undefined,
        });
        setCommentAttachments([]);
      } catch (error) {
        console.error("Failed to add comment:", error);
        setTicketErrorFeedback(
          getVisitorErrorFeedback(
            error,
            { fallbackKey: "ticket.replyFailed", nextActionKey: "error.tryAgain" },
            t,
            language
          )
        );
        throw error;
      }
    },
    [
      addTicketComment,
      commentAttachments,
      language,
      selectedTicketId,
      sessionTokenRef,
      t,
      visitorId,
    ]
  );

  const uploadAttachments = useCallback(
    async (target: "create" | "comment", files: File[]) => {
      if (!visitorId || !activeWorkspaceId || files.length === 0) {
        return;
      }

      const currentAttachments = target === "create" ? createTicketAttachments : commentAttachments;
      const validationError = validateVisitorAttachments(files, currentAttachments.length, t);
      if (validationError) {
        setTicketErrorFeedback(validationError);
        return;
      }
      setTicketErrorFeedback(null);
      setIsUploadingAttachments(true);
      try {
        const uploadedAttachments = await uploadSupportAttachments({
          files,
          currentCount: currentAttachments.length,
          workspaceId: activeWorkspaceId as Id<"workspaces">,
          visitorId,
          sessionToken: sessionTokenRef.current ?? undefined,
          generateUploadUrl: generateSupportAttachmentUploadUrl,
          finalizeUpload: finalizeSupportAttachmentUpload,
        });
        if (target === "create") {
          setCreateTicketAttachments((current) => [...current, ...uploadedAttachments]);
        } else {
          setCommentAttachments((current) => [...current, ...uploadedAttachments]);
        }
      } catch (error) {
        setTicketErrorFeedback(
          getVisitorErrorFeedback(
            error,
            {
              fallbackKey: "attachments.uploadFailed",
              nextActionKey: "attachments.uploadFailedNextAction",
            },
            t,
            language
          )
        );
      } finally {
        setIsUploadingAttachments(false);
      }
    },
    [
      activeWorkspaceId,
      commentAttachments,
      createTicketAttachments,
      finalizeSupportAttachmentUpload,
      generateSupportAttachmentUploadUrl,
      language,
      sessionTokenRef,
      t,
      visitorId,
    ]
  );

  return {
    commentAttachments,
    createTicketAttachments,
    isUploadingAttachments,
    visitorTickets,
    selectedTicket,
    ticketForm,
    isSubmittingTicket,
    ticketErrorFeedback,
    handleBackFromTickets,
    openTicketCreate,
    handleSelectTicket,
    handleSubmitTicket,
    handleAddTicketComment,
    removeCommentAttachment: (attachmentId: Id<"supportAttachments">) =>
      setCommentAttachments((current) =>
        current.filter((attachment) => attachment.attachmentId !== attachmentId)
      ),
    removeCreateTicketAttachment: (attachmentId: Id<"supportAttachments">) =>
      setCreateTicketAttachments((current) =>
        current.filter((attachment) => attachment.attachmentId !== attachmentId)
      ),
    uploadCommentAttachments: (files: File[]) => uploadAttachments("comment", files),
    uploadCreateTicketAttachments: (files: File[]) => uploadAttachments("create", files),
  };
}
