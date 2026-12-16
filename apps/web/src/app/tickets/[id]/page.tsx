"use client";

import { useRef, useState } from "react";
import {
  SUPPORT_ATTACHMENT_ACCEPT,
  formatSupportAttachmentSize,
  normalizeUnknownError,
  uploadSupportAttachments,
  type StagedSupportAttachment,
  type SupportAttachmentDescriptor,
} from "@answel/web-shared";
import {
  Alert,
  Button,
  Card,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  PageHeader,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
  cn,
} from "@answel/ui";
import { ArrowLeft, CheckCircle2, User, Lock, MessageSquare, Paperclip, X } from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout } from "@/components/AppLayout";
import { formatVisitorIdentityLabel } from "@/lib/visitorIdentity";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useTicketDetailConvex } from "../hooks/useTicketsConvex";
import { MentionPicker, mentionFieldProps } from "@/components/mentions/MentionPicker";
import { MentionText } from "@/components/mentions/MentionText";
import { useMentionAutocomplete } from "@/components/mentions/useMentionAutocomplete";
import { InboxMessageText } from "../../inbox/InboxMessageText";
import { SharedComposer } from "@/components/SharedComposer";
import {
  TICKET_PRIORITY_OPTIONS,
  TICKET_STATUS_OPTIONS,
  TicketPriorityTag,
  TicketStatusBadge,
  type TicketPriority,
  type TicketStatus,
} from "../ticketUi";

function renderAttachmentRow(attachment: SupportAttachmentDescriptor): React.JSX.Element {
  const content = (
    <>
      <span className="flex min-w-0 items-center gap-2">
        <Paperclip className="h-3.5 w-3.5 flex-shrink-0" />
        <span className="truncate">{attachment.fileName}</span>
      </span>
      <span className="ml-3 flex-shrink-0 text-xs text-muted-foreground">
        {formatSupportAttachmentSize(attachment.size)}
      </span>
    </>
  );

  if (attachment.url) {
    return (
      <a
        key={attachment._id}
        href={attachment.url}
        target="_blank"
        rel="noreferrer"
        className="flex items-center justify-between rounded-lg border border-border bg-background px-3 py-2 text-sm"
      >
        {content}
      </a>
    );
  }

  return (
    <div
      key={attachment._id}
      aria-disabled="true"
      className="flex items-center justify-between rounded-lg border border-border bg-background px-3 py-2 text-sm opacity-80"
    >
      {content}
    </div>
  );
}

const UNASSIGNED_VALUE = "__unassigned__";

function TicketDetailContent(): React.JSX.Element | null {
  const { user, activeWorkspace } = useAuth();
  const params = useParams();
  const ticketId = params.id as Id<"tickets">;

  const [commentContent, setCommentContent] = useState("");
  const [isInternal, setIsInternal] = useState(false);
  const [showResolveModal, setShowResolveModal] = useState(false);
  const [resolutionSummary, setResolutionSummary] = useState("");
  const [pendingAttachments, setPendingAttachments] = useState<
    StagedSupportAttachment<Id<"supportAttachments">>[]
  >([]);
  const [isUploadingAttachments, setIsUploadingAttachments] = useState(false);
  const [commentError, setCommentError] = useState<string | null>(null);
  const attachmentInputRef = useRef<HTMLInputElement | null>(null);
  const commentInputRef = useRef<HTMLTextAreaElement | null>(null);
  const {
    addComment,
    finalizeSupportAttachmentUpload,
    generateSupportAttachmentUploadUrl,
    resolveTicket,
    ticketResult,
    updateTicket,
    workspaceUsers,
  } = useTicketDetailConvex(ticketId, activeWorkspace?._id);
  // "@" mentions of teammates, in internal notes only (#187)
  const noteMentions = useMentionAutocomplete({
    value: commentContent,
    onChange: setCommentContent,
    inputRef: commentInputRef,
    members: workspaceUsers,
    enabled: isInternal,
    listboxId: "ticket-note-mention-picker",
  });

  const handleStatusChange = async (newStatus: TicketStatus) => {
    if (!ticketId) return;
    try {
      await updateTicket({ id: ticketId, status: newStatus });
    } catch (error) {
      console.error("Failed to update status:", error);
    }
  };

  const handlePriorityChange = async (newPriority: TicketPriority) => {
    if (!ticketId) return;
    try {
      await updateTicket({ id: ticketId, priority: newPriority });
    } catch (error) {
      console.error("Failed to update priority:", error);
    }
  };

  const handleAssigneeChange = async (assigneeId: string) => {
    if (!ticketId) return;
    try {
      await updateTicket({
        id: ticketId,
        assigneeId: assigneeId ? (assigneeId as Id<"users">) : undefined,
      });
    } catch (error) {
      console.error("Failed to update assignee:", error);
    }
  };

  const handleUploadAttachments = async (files: File[]) => {
    if (!activeWorkspace?._id || files.length === 0) {
      return;
    }

    setCommentError(null);
    setIsUploadingAttachments(true);
    try {
      const uploadedAttachments = await uploadSupportAttachments({
        files,
        currentCount: pendingAttachments.length,
        workspaceId: activeWorkspace._id,
        generateUploadUrl: generateSupportAttachmentUploadUrl,
        finalizeUpload: finalizeSupportAttachmentUpload,
      });
      setPendingAttachments((current) => [...current, ...uploadedAttachments]);
    } catch (error) {
      setCommentError(
        normalizeUnknownError(error, {
          fallbackMessage: "Failed to upload attachment.",
          nextAction: "Try again with a supported file.",
        }).message
      );
    } finally {
      setIsUploadingAttachments(false);
    }
  };

  const handleAddComment = async () => {
    if (!ticketId || !user || (!commentContent.trim() && pendingAttachments.length === 0)) return;
    try {
      setCommentError(null);
      await addComment({
        ticketId,
        authorId: user._id,
        authorType: "agent",
        content: commentContent.trim(),
        attachmentIds: pendingAttachments.map((attachment) => attachment.attachmentId),
        isInternal,
        ...(isInternal
          ? { mentionedUserIds: noteMentions.getMentionedUserIds(commentContent) }
          : {}),
      });
      setCommentContent("");
      noteMentions.reset();
      setPendingAttachments([]);
    } catch (error) {
      console.error("Failed to add comment:", error);
      setCommentError(
        normalizeUnknownError(error, {
          fallbackMessage: "Failed to add comment.",
          nextAction: "Please try again.",
        }).message
      );
    }
  };

  const handleResolve = async () => {
    if (!ticketId) return;
    try {
      await resolveTicket({
        id: ticketId,
        resolutionSummary: resolutionSummary.trim() || undefined,
      });
      setShowResolveModal(false);
      setResolutionSummary("");
    } catch (error) {
      console.error("Failed to resolve ticket:", error);
    }
  };

  if (!user || !activeWorkspace) {
    return null;
  }

  const backButton = (
    <Link href="/tickets">
      <Button variant="ghost" size="icon" aria-label="Back to tickets">
        <ArrowLeft className="h-4 w-4" />
      </Button>
    </Link>
  );

  if (ticketResult === undefined) {
    return (
      <div className="h-full p-6">
        <div className="mb-6 flex items-center gap-3">
          {backButton}
          <h1 className="text-2xl font-medium tracking-[-0.02em]">Loading...</h1>
        </div>
      </div>
    );
  }

  if (ticketResult.status !== "ok" || !ticketResult.ticket) {
    let title = "Ticket not found";
    let message = "This ticket could not be loaded.";
    if (ticketResult.status === "unauthenticated") {
      title = "Sign in required";
      message = "Authenticate to view ticket details.";
    } else if (ticketResult.status === "forbidden") {
      title = "Permission denied";
      message = "Your account does not have permission to access this ticket.";
    }

    return (
      <div className="h-full p-6" data-testid="tickets-detail-error-state">
        <div className="mb-6 flex items-center gap-3">
          {backButton}
          <h1 className="text-2xl font-medium tracking-[-0.02em]">{title}</h1>
        </div>
        <Card className="p-6">
          <p className="font-medium">{title}</p>
          <p className="mt-1 text-sm text-muted-foreground">{message}</p>
        </Card>
      </div>
    );
  }

  const ticket = ticketResult.ticket;
  const visitorIdentityLabel = formatVisitorIdentityLabel({
    visitorId: ticket.visitorId,
    readableId: ticket.visitor?.readableId,
    name: ticket.visitor?.name,
    email: ticket.visitor?.email,
  });

  const labelClass = "label-mono text-muted-foreground";

  return (
    <div className="h-full overflow-y-auto p-4 lg:p-6">
      <div className="mb-6 flex items-start gap-3">
        {backButton}
        <PageHeader
          className="min-w-0 flex-1"
          eyebrow="INBOX · TICKETS"
          title={<span data-testid="ticket-detail-heading">{ticket.subject}</span>}
          badge={
            <span className="flex items-center gap-2">
              <TicketStatusBadge status={ticket.status} />
              <TicketPriorityTag priority={ticket.priority} />
            </span>
          }
          actions={
            ticket.status !== "resolved" ? (
              <Button variant="inverse" onClick={() => setShowResolveModal(true)}>
                <CheckCircle2 className="h-4 w-4" />
                Resolve
              </Button>
            ) : undefined
          }
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Main Content - Timeline */}
        <div className="lg:col-span-8">
          <Card className="terminal-card relative overflow-hidden p-4">
            <div
              aria-hidden="true"
              className="terminal-ambient-beam pointer-events-none absolute inset-x-0 top-0 h-24"
            />
            <h2 className={cn(labelClass, "relative mb-4")}>Timeline</h2>
            <input
              ref={attachmentInputRef}
              type="file"
              multiple
              accept={SUPPORT_ATTACHMENT_ACCEPT}
              className="hidden"
              onChange={(event) => {
                const files = Array.from(event.target.files ?? []);
                if (files.length > 0) {
                  void handleUploadAttachments(files);
                }
                event.target.value = "";
              }}
            />

            {ticket.description && (
              <div className="mb-4 rounded-lg bg-surface-2 p-3" data-testid="ticket-detail-description">
                <p className={cn(labelClass, "mb-1")}>Description</p>
                <p className="whitespace-pre-wrap text-sm">{ticket.description}</p>
              </div>
            )}

            {ticket.attachments && ticket.attachments.length > 0 && (
              <div className="mb-4 rounded-lg bg-surface-2 p-3">
                <p className={labelClass}>Attachments</p>
                <div className="mt-2 space-y-2">
                  {ticket.attachments.map((attachment) => renderAttachmentRow(attachment))}
                </div>
              </div>
            )}

            {/* Comments */}
            <div className="mb-6 space-y-4">
              {ticket.comments?.map((comment) => (
                <div
                  key={comment._id}
                  className={cn(
                    "relative rounded-xl border p-3",
                    comment.isInternal
                      ? "border-dashed border-status-snoozed/60 bg-status-snoozed/[0.04]"
                      : comment.authorType === "visitor"
                        ? "border-border bg-surface-2/70"
                        : "border-border-strong/70 bg-surface shadow-[inset_0_1px_0_rgb(255_255_255/0.05)]"
                  )}
                >
                  <div className="mb-1 flex items-center gap-2">
                    {comment.isInternal && <Lock className="h-3 w-3 text-status-snoozed" />}
                    <span className="text-sm font-medium">
                      {comment.authorType === "visitor"
                        ? visitorIdentityLabel
                        : comment.authorType === "system"
                          ? "System"
                          : "Agent"}
                    </span>
                    {comment.isInternal && (
                      <span className="label-mono text-status-snoozed">Internal Note</span>
                    )}
                    <span className="ml-auto font-mono text-xs text-muted-foreground">
                      {new Date(comment.createdAt).toLocaleString()}
                    </span>
                  </div>
                  {comment.content.trim().length > 0 &&
                    (comment.translation || comment.translationStatus ? (
                      // Automatic translation (#223), shown as in the inbox
                      <div className="text-sm">
                        {comment.systemEvent === "resolved" && (
                          <p className="text-muted-foreground">Ticket resolved:</p>
                        )}
                        <InboxMessageText
                          message={{
                            _id: comment._id,
                            content: comment.content,
                            senderType: comment.authorType === "visitor" ? "visitor" : "agent",
                            translation: comment.translation,
                            translationStatus: comment.translationStatus,
                          }}
                        />
                      </div>
                    ) : (
                      <p className="whitespace-pre-wrap text-sm">
                        {comment.systemEvent === "resolved" && "Ticket resolved: "}
                        <MentionText
                          content={comment.content}
                          mentions={comment.isInternal ? comment.mentions : undefined}
                          currentUserId={user?._id ?? null}
                        />
                      </p>
                    ))}
                  {comment.attachments && comment.attachments.length > 0 && (
                    <div className="mt-3 space-y-2">
                      {comment.attachments.map((attachment) => renderAttachmentRow(attachment))}
                    </div>
                  )}
                </div>
              ))}

              {(!ticket.comments || ticket.comments.length === 0) &&
                !ticket.description &&
                (!ticket.attachments || ticket.attachments.length === 0) && (
                  <p className="py-4 text-center text-sm text-muted-foreground">No activity yet</p>
                )}
            </div>

            {/* Add Comment */}
            {ticket.status !== "resolved" && (
              <div className="space-y-3 border-t border-border pt-4">
                {commentError && <Alert variant="destructive">{commentError}</Alert>}
                <SharedComposer
                  mode={isInternal ? "note" : "reply"}
                  onModeChange={(mode) => setIsInternal(mode === "note")}
                  value={commentContent}
                  onChange={(value) => {
                    setCommentContent(value);
                    noteMentions.picker.onCaretChange(
                      commentInputRef.current?.selectionStart ?? value.length
                    );
                  }}
                  onSubmit={handleAddComment}
                  canSubmit={commentContent.trim().length > 0 || pendingAttachments.length > 0}
                  disabled={isUploadingAttachments}
                  replyPlaceholder="Reply to customer..."
                  notePlaceholder="Add internal note... (@ to mention)"
                  textareaRef={commentInputRef}
                  overlay={isInternal ? <MentionPicker picker={noteMentions.picker} /> : null}
                  textareaProps={{
                    onSelect: (e) =>
                      noteMentions.picker.onCaretChange(e.currentTarget.selectionStart),
                    ...(isInternal ? mentionFieldProps(noteMentions.picker) : {}),
                  }}
                  onTextareaKeyDown={(e) => {
                    if (noteMentions.handleKeyDown(e)) {
                      e.preventDefault();
                    }
                  }}
                  topRight={
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => attachmentInputRef.current?.click()}
                      disabled={isUploadingAttachments}
                    >
                      <Paperclip className="h-4 w-4" />
                      {isUploadingAttachments ? "Uploading..." : "Attach files"}
                    </Button>
                  }
                  helper={
                    isInternal ? <span>Internal notes are only visible to agents</span> : undefined
                  }
                  attachments={
                    pendingAttachments.length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {pendingAttachments.map((attachment) => (
                          <div
                            key={attachment.attachmentId}
                            className="inline-flex items-center gap-2 rounded-full border border-border bg-surface-2 px-3 py-1 text-xs"
                          >
                            <Paperclip className="h-3 w-3" />
                            <span className="max-w-[220px] truncate">{attachment.fileName}</span>
                            <span className="text-muted-foreground">
                              {formatSupportAttachmentSize(attachment.size)}
                            </span>
                            <button
                              type="button"
                              className="text-muted-foreground hover:text-foreground"
                              onClick={() =>
                                setPendingAttachments((current) =>
                                  current.filter(
                                    (currentAttachment) =>
                                      currentAttachment.attachmentId !== attachment.attachmentId
                                  )
                                )
                              }
                              aria-label={`Remove ${attachment.fileName}`}
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : undefined
                  }
                />
              </div>
            )}
          </Card>
        </div>

        {/* Sidebar - Details */}
        <div className="space-y-4 lg:col-span-4">
          <Card className="terminal-card p-4">
            <h3 className={cn(labelClass, "mb-3")}>Customer</h3>
            <div className="space-y-2 text-sm">
              <div className="flex items-center gap-2">
                <User className="h-4 w-4 text-muted-foreground" />
                <span>{visitorIdentityLabel}</span>
              </div>
              {ticket.visitor?.email && (
                <div className="text-muted-foreground">{ticket.visitor.email}</div>
              )}
              {ticket.conversation && (
                <Link
                  href={`/inbox?conversation=${ticket.conversationId}`}
                  className="flex items-center gap-1 text-foreground underline-offset-4 hover:underline"
                >
                  <MessageSquare className="h-3 w-3" />
                  View Conversation
                </Link>
              )}
            </div>
          </Card>

          <Card className="terminal-card p-4">
            <h3 className={cn(labelClass, "mb-3")}>Details</h3>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label htmlFor="ticket-status" className={labelClass}>
                  Status
                </label>
                <Select
                  value={ticket.status}
                  onValueChange={(value) => handleStatusChange(value as TicketStatus)}
                  disabled={ticket.status === "resolved"}
                >
                  <SelectTrigger id="ticket-status" data-testid="ticket-status-select">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TICKET_STATUS_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="ticket-priority" className={labelClass}>
                  Priority
                </label>
                <Select
                  value={ticket.priority}
                  onValueChange={(value) => handlePriorityChange(value as TicketPriority)}
                >
                  <SelectTrigger id="ticket-priority" data-testid="ticket-priority-select">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TICKET_PRIORITY_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="ticket-assignee" className={labelClass}>
                  Assignee
                </label>
                <Select
                  value={ticket.assigneeId || UNASSIGNED_VALUE}
                  onValueChange={(value) =>
                    handleAssigneeChange(value === UNASSIGNED_VALUE ? "" : value)
                  }
                >
                  <SelectTrigger id="ticket-assignee" data-testid="ticket-assignee-select">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={UNASSIGNED_VALUE}>Unassigned</SelectItem>
                    {workspaceUsers?.map((member) => (
                      <SelectItem key={member._id} value={member.userId}>
                        {member.name || member.email}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1 border-t border-border pt-3 font-mono text-xs text-muted-foreground">
                <div>Created: {new Date(ticket.createdAt).toLocaleString()}</div>
                <div>Updated: {new Date(ticket.updatedAt).toLocaleString()}</div>
                {ticket.resolvedAt && (
                  <div>Resolved: {new Date(ticket.resolvedAt).toLocaleString()}</div>
                )}
              </div>
            </div>
          </Card>

          {ticket.resolutionSummary && (
            <Card className="terminal-card p-4">
              <h3 className={cn(labelClass, "mb-2")}>Resolution</h3>
              <p className="text-sm">{ticket.resolutionSummary}</p>
            </Card>
          )}
        </div>
      </div>

      <Dialog open={showResolveModal} onOpenChange={setShowResolveModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Resolve Ticket</DialogTitle>
            <DialogDescription>
              The customer is notified that the ticket is resolved.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <label htmlFor="resolution-summary" className={labelClass}>
              Resolution Summary (optional)
            </label>
            <Textarea
              id="resolution-summary"
              value={resolutionSummary}
              onChange={(e) => setResolutionSummary(e.target.value)}
              placeholder="Describe how the issue was resolved..."
              className="min-h-[100px]"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowResolveModal(false)}>
              Cancel
            </Button>
            <Button variant="inverse" onClick={handleResolve}>
              <CheckCircle2 className="h-4 w-4" />
              Resolve Ticket
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function TicketDetailPage(): React.JSX.Element {
  return (
    <AppLayout>
      <TicketDetailContent />
    </AppLayout>
  );
}
