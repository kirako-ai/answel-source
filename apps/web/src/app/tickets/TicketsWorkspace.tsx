"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  SUPPORT_ATTACHMENT_ACCEPT,
  formatSupportAttachmentSize,
  normalizeUnknownError,
  uploadSupportAttachments,
  type StagedSupportAttachment,
} from "@answel/web-shared";
import {
  Alert,
  Button,
  DataTableShell,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Input,
  PageHeader,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SkeletonRows,
  Textarea,
  cn,
  toast,
} from "@answel/ui";
import {
  Columns3,
  FileText,
  LayoutList,
  Paperclip,
  Plus,
  Search,
  Ticket,
  User,
  X,
} from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import { useAuth } from "@/contexts/AuthContext";
import { AppPageShell } from "@/components/AppLayout";
import { formatVisitorIdentityLabel } from "@/lib/visitorIdentity";
import { useTicketsPageConvex } from "./hooks/useTicketsConvex";
import {
  TICKET_BOARD_COLUMNS,
  TICKET_PRIORITY_FILTERS,
  TICKET_PRIORITY_OPTIONS,
  TICKET_STATUS_OPTIONS,
  TicketPriorityTag,
  TicketRelativeTime,
  TicketStatusBadge,
  type TicketPriority,
  type TicketStatus,
} from "./ticketUi";

type TicketView = "list" | "board";

interface TicketsWorkspaceProps {
  /** Rendered inside another page (the inbox): no page shell, tighter padding. */
  embedded?: boolean;
}

/** Tickets list, filters and "New ticket" dialog. Used by /tickets and /inbox?view=tickets. */
export function TicketsWorkspace({
  embedded = false,
}: TicketsWorkspaceProps): React.JSX.Element | null {
  const router = useRouter();
  const { user, activeWorkspace } = useAuth();
  const [statusFilter, setStatusFilter] = useState<TicketStatus | "all">("all");
  const [priorityFilter, setPriorityFilter] = useState<TicketPriority | "all">("all");
  const [viewMode, setViewMode] = useState<TicketView>("list");
  const [searchQuery, setSearchQuery] = useState("");
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newTicketSubject, setNewTicketSubject] = useState("");
  const [newTicketDescription, setNewTicketDescription] = useState("");
  const [newTicketPriority, setNewTicketPriority] = useState<TicketPriority>("normal");
  const [selectedVisitorId, setSelectedVisitorId] = useState<Id<"visitors"> | null>(null);
  const [visitorSearchQuery, setVisitorSearchQuery] = useState("");
  const [pendingAttachments, setPendingAttachments] = useState<
    StagedSupportAttachment<Id<"supportAttachments">>[]
  >([]);
  const [isUploadingAttachments, setIsUploadingAttachments] = useState(false);
  const [createTicketError, setCreateTicketError] = useState<string | null>(null);
  const attachmentInputRef = useRef<HTMLInputElement | null>(null);
  const {
    createTicket,
    finalizeSupportAttachmentUpload,
    generateSupportAttachmentUploadUrl,
    recentVisitors,
    tickets,
    visitors,
  } = useTicketsPageConvex(
    activeWorkspace?._id,
    statusFilter === "all" ? undefined : statusFilter,
    visitorSearchQuery
  );

  const resetCreateTicketState = () => {
    setShowCreateModal(false);
    setNewTicketSubject("");
    setNewTicketDescription("");
    setNewTicketPriority("normal");
    setSelectedVisitorId(null);
    setVisitorSearchQuery("");
    setPendingAttachments([]);
    setCreateTicketError(null);
  };

  const handleUploadAttachments = async (files: File[]) => {
    if (!activeWorkspace?._id || files.length === 0) {
      return;
    }

    setCreateTicketError(null);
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
      setCreateTicketError(
        normalizeUnknownError(error, {
          fallbackMessage: "Failed to upload attachment.",
          nextAction: "Try again with a supported file.",
        }).message
      );
    } finally {
      setIsUploadingAttachments(false);
    }
  };

  const handleCreateTicket = async () => {
    if (!activeWorkspace?._id || !newTicketSubject.trim()) return;

    try {
      setCreateTicketError(null);
      await createTicket({
        workspaceId: activeWorkspace._id,
        subject: newTicketSubject.trim(),
        description: newTicketDescription.trim() || undefined,
        priority: newTicketPriority,
        visitorId: selectedVisitorId || undefined,
        attachmentIds: pendingAttachments.map((attachment) => attachment.attachmentId),
      });
      resetCreateTicketState();
      toast.success("Ticket created");
    } catch (error) {
      console.error("Failed to create ticket:", error);
      const message = normalizeUnknownError(error, {
        fallbackMessage: "Failed to create ticket.",
        nextAction: "Review the details and try again.",
      }).message;
      setCreateTicketError(message);
      toast.error("Could not create ticket", message);
    }
  };

  const isTicketsLoading = tickets === undefined;
  const isPermissionDenied = tickets?.status === "forbidden";
  const isUnauthenticated = tickets?.status === "unauthenticated";
  const availableTickets = tickets?.status === "ok" ? tickets.tickets : [];

  const searchedTickets = availableTickets.filter((ticket) => {
    if (!searchQuery) return true;
    const query = searchQuery.toLowerCase();
    return (
      ticket.subject.toLowerCase().includes(query) ||
      ticket.description?.toLowerCase().includes(query) ||
      ticket.visitor?.name?.toLowerCase().includes(query) ||
      ticket.visitor?.email?.toLowerCase().includes(query)
    );
  });
  const priorityCounts: Record<TicketPriority | "all", number> = {
    all: searchedTickets.length,
    urgent: 0,
    high: 0,
    normal: 0,
    low: 0,
  };
  for (const ticket of searchedTickets) {
    priorityCounts[ticket.priority] += 1;
  }
  const filteredTickets =
    priorityFilter === "all"
      ? searchedTickets
      : searchedTickets.filter((ticket) => ticket.priority === priorityFilter);

  const visitorOptions = visitorSearchQuery.length >= 2 ? visitors : recentVisitors;
  const selectedVisitor = (visitors || recentVisitors)?.find(
    (visitor) => visitor._id === selectedVisitorId
  );

  if (!user || !activeWorkspace) {
    return null;
  }

  const openCreateDialog = () => {
    resetCreateTicketState();
    setShowCreateModal(true);
  };

  const header = (
    <PageHeader
      eyebrow="INBOX · TICKETS"
      title={<span data-testid="tickets-page-heading">Tickets</span>}
      description="Manage customer support tickets"
      actions={
        <>
          <Link href="/tickets/forms">
            <Button variant="outline">
              <FileText className="h-4 w-4" />
              Manage Forms
            </Button>
          </Link>
          <Button variant="inverse" onClick={openCreateDialog}>
            <Plus className="h-4 w-4" />
            New Ticket
          </Button>
        </>
      }
    />
  );

  const toolbar = (
    <>
      <div className="relative min-w-[180px] max-w-sm flex-1">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search tickets..."
          aria-label="Search tickets"
          className="rounded-full border-border/70 bg-canvas/60 pl-9"
        />
      </div>
      <Select
        value={statusFilter}
        onValueChange={(value) => setStatusFilter(value as TicketStatus | "all")}
      >
        <SelectTrigger
          className="w-[200px] rounded-full border-border/70 bg-canvas/60"
          aria-label="Filter by status"
          data-testid="tickets-status-filter"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All Status</SelectItem>
          {TICKET_STATUS_OPTIONS.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <div
        className="inline-flex max-w-full flex-wrap items-center gap-0.5 rounded-full border border-border/50 bg-surface-2/90 p-1 shadow-[inset_0_1px_2px_rgb(0_0_0/0.28)]"
        role="group"
        aria-label="Filter by priority"
        data-testid="tickets-priority-filter"
      >
        {TICKET_PRIORITY_FILTERS.map((option) => {
          const active = priorityFilter === option.value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={active}
              onClick={() => setPriorityFilter(option.value)}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-[color,background-color,border-color,box-shadow] duration-150",
                active
                  ? "border-primary/50 bg-background text-foreground shadow-[0_0_16px_-6px_rgb(92_225_230/0.75),inset_0_1px_0_rgb(255_255_255/0.08)] ring-1 ring-primary/40"
                  : "border-transparent text-muted-foreground hover:bg-background/70 hover:text-foreground"
              )}
            >
              {active ? <span aria-hidden="true" className="glow-dot-ai" /> : null}
              {option.label}
              <span
                className={cn(
                  "font-mono text-[10px] tabular-nums",
                  active ? "text-primary" : "text-muted-foreground"
                )}
              >
                {priorityCounts[option.value]}
              </span>
            </button>
          );
        })}
      </div>
      <div
        className="ml-auto inline-flex items-center gap-0.5 rounded-full border border-border/50 bg-surface-2/90 p-1 shadow-[inset_0_1px_2px_rgb(0_0_0/0.28)]"
        role="group"
        aria-label="Ticket layout"
      >
        {(
          [
            { value: "list", label: "List", icon: LayoutList },
            { value: "board", label: "Board", icon: Columns3 },
          ] as const
        ).map((option) => {
          const active = viewMode === option.value;
          const Icon = option.icon;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={active}
              data-testid={`tickets-view-${option.value}`}
              onClick={() => setViewMode(option.value)}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-[color,background-color,border-color,box-shadow] duration-150",
                active
                  ? "border-primary/50 bg-background text-foreground shadow-[0_0_16px_-6px_rgb(92_225_230/0.75),inset_0_1px_0_rgb(255_255_255/0.08)] ring-1 ring-primary/40"
                  : "border-transparent text-muted-foreground hover:bg-background/70 hover:text-foreground"
              )}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {option.label}
            </button>
          );
        })}
      </div>
    </>
  );

  let body: React.ReactNode;
  if (isTicketsLoading) {
    body = (
      <div
        className="p-3"
        role="status"
        aria-label="Loading tickets"
        data-testid="tickets-loading-state"
      >
        <SkeletonRows rows={5} />
      </div>
    );
  } else if (isUnauthenticated) {
    body = (
      <div className="p-8 text-center" data-testid="tickets-error-state">
        <p className="text-base font-medium">Sign in required</p>
        <p className="mt-1 text-sm text-muted-foreground">Authenticate to access tickets.</p>
      </div>
    );
  } else if (isPermissionDenied) {
    body = (
      <div className="p-8 text-center" data-testid="tickets-error-state">
        <p className="text-base font-medium">Permission denied</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Your account does not have permission to read tickets.
        </p>
      </div>
    );
  } else if (filteredTickets.length === 0) {
    body = (
      <EmptyState
        className="m-4 border-0"
        icon={<Ticket />}
        title="No tickets found"
        description={
          statusFilter !== "all" || priorityFilter !== "all" || searchQuery
            ? "Try changing the filter or create a new ticket"
            : "Create your first ticket to get started"
        }
        action={
          <Button variant="inverse" size="sm" onClick={openCreateDialog}>
            <Plus className="h-4 w-4" />
            New Ticket
          </Button>
        }
      />
    );
  } else if (viewMode === "board") {
    body = (
      <div
        className="grid grid-cols-1 gap-3.5 p-3.5 md:grid-cols-2 xl:grid-cols-4"
        data-testid="tickets-board"
      >
        {TICKET_BOARD_COLUMNS.map((column) => {
          const columnTickets = filteredTickets.filter((ticket) => ticket.status === column.status);
          return (
            <section
              key={column.status}
              aria-label={`${column.label} tickets`}
              className="flex min-h-28 flex-col gap-2 rounded-xl border border-border/70 bg-surface/40 p-2.5"
            >
              <header className="flex items-center justify-between gap-2 px-1 py-0.5">
                <span className="inline-flex min-w-0 items-center gap-2 text-xs font-medium text-foreground">
                  <span aria-hidden="true" className={column.dotClassName} />
                  <span className="truncate">{column.label}</span>
                </span>
                <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                  {columnTickets.length}
                </span>
              </header>
              <div className="flex flex-col gap-2">
                {columnTickets.map((ticket) => (
                  <Link
                    key={ticket._id}
                    href={`/tickets/${ticket._id}`}
                    data-testid={`ticket-card-${ticket._id}`}
                    className="terminal-card terminal-card-interactive block rounded-xl p-3"
                  >
                    <p className="truncate text-sm font-medium text-foreground">{ticket.subject}</p>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <TicketPriorityTag priority={ticket.priority} />
                      <TicketRelativeTime timestamp={ticket.createdAt} />
                    </div>
                    <p className="mt-2 truncate text-xs text-muted-foreground">
                      {formatVisitorIdentityLabel({
                        visitorId: ticket.visitorId,
                        readableId: ticket.visitor?.readableId,
                        name: ticket.visitor?.name,
                        email: ticket.visitor?.email,
                      })}
                    </p>
                  </Link>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    );
  } else {
    body = (
      <table>
        <thead>
          <tr>
            <th>Subject</th>
            <th className="hidden md:table-cell">Customer</th>
            <th>Priority</th>
            <th>Status</th>
            <th className="hidden lg:table-cell">Assignee</th>
            <th className="hidden sm:table-cell">Created</th>
          </tr>
        </thead>
        <tbody>
          {filteredTickets.map((ticket) => (
            <tr
              key={ticket._id}
              className="cursor-pointer hover:bg-surface-2/60"
              data-testid={`ticket-row-${ticket._id}`}
              onClick={() => router.push(`/tickets/${ticket._id}`)}
            >
              <td className="max-w-[320px]">
                <Link
                  href={`/tickets/${ticket._id}`}
                  className="block truncate font-medium hover:underline"
                  onClick={(event) => event.stopPropagation()}
                >
                  {ticket.subject}
                </Link>
                {ticket.description ? (
                  <p className="truncate text-xs text-muted-foreground">{ticket.description}</p>
                ) : null}
              </td>
              <td className="hidden text-muted-foreground md:table-cell">
                {formatVisitorIdentityLabel({
                  visitorId: ticket.visitorId,
                  readableId: ticket.visitor?.readableId,
                  name: ticket.visitor?.name,
                  email: ticket.visitor?.email,
                })}
              </td>
              <td>
                <TicketPriorityTag priority={ticket.priority} />
              </td>
              <td>
                <TicketStatusBadge status={ticket.status} />
              </td>
              <td className="hidden text-muted-foreground lg:table-cell">
                {ticket.assignee ? ticket.assignee.name || ticket.assignee.email : "-"}
              </td>
              <td className="hidden sm:table-cell">
                <TicketRelativeTime timestamp={ticket.createdAt} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  const content = (
    <>
      {header}
      <DataTableShell toolbar={toolbar} className="mt-6">
        {body}
      </DataTableShell>

      <Dialog
        open={showCreateModal}
        onOpenChange={(open) => {
          if (!open) resetCreateTicketState();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create New Ticket</DialogTitle>
            <DialogDescription>
              Log a support request on behalf of a customer or for your team.
            </DialogDescription>
          </DialogHeader>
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
          <div className="space-y-4">
            {createTicketError && <Alert variant="destructive">{createTicketError}</Alert>}
            <div className="space-y-1.5">
              <label htmlFor="new-ticket-subject" className="label-mono text-muted-foreground">
                Subject
              </label>
              <Input
                id="new-ticket-subject"
                value={newTicketSubject}
                onChange={(e) => setNewTicketSubject(e.target.value)}
                placeholder="Brief description of the issue"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="new-ticket-description" className="label-mono text-muted-foreground">
                Description
              </label>
              <Textarea
                id="new-ticket-description"
                value={newTicketDescription}
                onChange={(e) => setNewTicketDescription(e.target.value)}
                placeholder="Detailed description..."
                className="min-h-[100px]"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="new-ticket-priority" className="label-mono text-muted-foreground">
                Priority
              </label>
              <Select
                value={newTicketPriority}
                onValueChange={(value) => setNewTicketPriority(value as TicketPriority)}
              >
                <SelectTrigger id="new-ticket-priority">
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
              <label htmlFor="new-ticket-customer" className="label-mono text-muted-foreground">
                Customer (optional)
              </label>
              <Input
                id="new-ticket-customer"
                value={visitorSearchQuery}
                onChange={(e) => {
                  setVisitorSearchQuery(e.target.value);
                  if (!e.target.value) setSelectedVisitorId(null);
                }}
                placeholder="Search by email or name..."
              />
              {selectedVisitorId && (
                <div className="mt-2 flex items-center gap-2 rounded-md border border-border bg-surface-2 p-2 text-sm">
                  <User className="h-4 w-4" />
                  <span>
                    {selectedVisitor
                      ? formatVisitorIdentityLabel({
                          visitorId: selectedVisitor._id,
                          readableId: selectedVisitor.readableId,
                          name: selectedVisitor.name,
                          email: selectedVisitor.email,
                        })
                      : "Selected customer"}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedVisitorId(null);
                      setVisitorSearchQuery("");
                    }}
                    className="ml-auto text-muted-foreground hover:text-foreground"
                    aria-label="Clear customer"
                  >
                    ×
                  </button>
                </div>
              )}
              {!selectedVisitorId && visitorOptions?.length ? (
                <div className="mt-2 max-h-40 overflow-y-auto rounded-md border border-border">
                  {visitorOptions.map((visitor) => (
                    <button
                      key={visitor._id}
                      type="button"
                      onClick={() => {
                        setSelectedVisitorId(visitor._id);
                        setVisitorSearchQuery(
                          formatVisitorIdentityLabel({
                            visitorId: visitor._id,
                            readableId: visitor.readableId,
                            name: visitor.name,
                            email: visitor.email,
                          })
                        );
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-surface-2"
                    >
                      <User className="h-4 w-4 text-muted-foreground" />
                      <div>
                        {visitor.name && <span className="font-medium">{visitor.name}</span>}
                        {visitor.email && (
                          <span className={cn(visitor.name && "ml-2 text-muted-foreground")}>
                            {visitor.email}
                          </span>
                        )}
                        {!visitor.name && !visitor.email && (
                          <span className="text-muted-foreground">
                            {formatVisitorIdentityLabel({
                              visitorId: visitor._id,
                              readableId: visitor.readableId,
                            })}
                          </span>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              ) : null}
              <p className="text-xs text-muted-foreground">
                Link this ticket to an existing customer
              </p>
            </div>
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="label-mono text-muted-foreground">Attachments</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => attachmentInputRef.current?.click()}
                  disabled={isUploadingAttachments}
                >
                  <Paperclip className="h-4 w-4" />
                  {isUploadingAttachments ? "Uploading..." : "Add files"}
                </Button>
              </div>
              {pendingAttachments.length > 0 ? (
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
              ) : (
                <p className="text-xs text-muted-foreground">
                  Add screenshots, PDFs, or logs to help support triage the issue faster.
                </p>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={resetCreateTicketState}>
              Cancel
            </Button>
            <Button
              onClick={handleCreateTicket}
              disabled={!newTicketSubject.trim() || isUploadingAttachments}
            >
              Create Ticket
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );

  if (embedded) {
    return (
      <div className="h-full overflow-y-auto p-4 lg:p-6" data-testid="tickets-embedded">
        {content}
      </div>
    );
  }

  return (
    <AppPageShell className="h-full overflow-y-auto" data-testid="tickets-responsive-shell">
      {content}
    </AppPageShell>
  );
}
