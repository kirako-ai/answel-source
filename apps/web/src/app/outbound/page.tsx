"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { appConfirm } from "@/lib/appConfirm";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout, AppPageShell } from "@/components/AppLayout";
import { PermissionGate } from "@/components/PermissionGate";
import {
  Badge,
  Button,
  DataTableShell,
  EmptyState,
  Input,
  PageHeader,
  type BadgeDotColor,
} from "@answel/ui";
import { Pencil, Trash2, Play, Pause, Search, MessageSquare, Bell, Flag } from "lucide-react";
import Link from "next/link";
import type { Id } from "@answel/convex/dataModel";
import type { OutboundMessageStatus, OutboundMessageType } from "@answel/types";
import { useOutboundMessagesPageConvex } from "./hooks/useOutboundMessagesPageConvex";
import {
  OUTBOUND_MESSAGE_STATUS_OPTIONS,
  OUTBOUND_MESSAGE_TYPE_OPTIONS,
  OutboundMessageTypeIcon,
} from "./outboundMessageUi";

const SELECT_CLASS =
  "h-9 rounded-lg border border-border bg-surface px-3 text-sm text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function statusDot(status: OutboundMessageStatus): BadgeDotColor {
  switch (status) {
    case "active":
      return "open";
    case "paused":
      return "snoozed";
    case "archived":
      return "error";
    default:
      return "neutral";
  }
}

function OutboundContent() {
  const router = useRouter();
  const { activeWorkspace } = useAuth();
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | OutboundMessageType>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | OutboundMessageStatus>("all");
  const { activateMessage, createMessage, deleteMessage, messages, pauseMessage } =
    useOutboundMessagesPageConvex(
      activeWorkspace?._id,
      typeFilter === "all" ? undefined : typeFilter,
      statusFilter === "all" ? undefined : statusFilter
    );

  const handleCreate = async (type: OutboundMessageType) => {
    if (!activeWorkspace?._id) return;
    const messageId = await createMessage({
      workspaceId: activeWorkspace._id,
      type,
      name: `New ${type.charAt(0).toUpperCase() + type.slice(1)} Message`,
      content:
        type === "chat"
          ? { text: "Hello! How can we help you today?" }
          : type === "post"
            ? {
                title: "Announcement",
                body: "We have exciting news to share!",
                buttons: [
                  { text: "Learn More", action: "open_new_conversation" as const },
                  { text: "Dismiss", action: "dismiss" as const },
                ],
              }
            : { text: "Check out our latest update!", style: "inline", dismissible: true },
    });
    router.push(`/outbound/${messageId}`);
  };

  const handleDelete = async (id: Id<"outboundMessages">) => {
    if (await appConfirm("Are you sure you want to delete this message?")) {
      await deleteMessage({ id });
    }
  };

  const handleToggleStatus = async (message: NonNullable<typeof messages>[number]) => {
    if (message.status === "active") {
      await pauseMessage({ id: message._id });
    } else {
      await activateMessage({ id: message._id });
    }
  };

  const filteredMessages = messages?.filter((msg: NonNullable<typeof messages>[number]) =>
    msg.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <AppPageShell className="h-full overflow-y-auto">
      <PageHeader
        ambient
        eyebrow="ENGAGE"
        title="Outbound Messages"
        description="Proactively engage users with in-app chat, post and banner messages."
        actions={
          <>
            <Button variant="outline" onClick={() => handleCreate("chat")}>
              <MessageSquare className="mr-2 h-4 w-4" aria-hidden="true" />
              Chat
            </Button>
            <Button variant="outline" onClick={() => handleCreate("post")}>
              <Bell className="mr-2 h-4 w-4" aria-hidden="true" />
              Post
            </Button>
            <Button onClick={() => handleCreate("banner")}>
              <Flag className="mr-2 h-4 w-4" aria-hidden="true" />
              Banner
            </Button>
          </>
        }
      />

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            placeholder="Search messages..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as typeof typeFilter)}
          className={SELECT_CLASS}
          aria-label="Filter by type"
        >
          <option value="all">All Types</option>
          {OUTBOUND_MESSAGE_TYPE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
          className={SELECT_CLASS}
          aria-label="Filter by status"
        >
          <option value="all">All Status</option>
          {OUTBOUND_MESSAGE_STATUS_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      <div className="mt-6">
        {filteredMessages?.length === 0 ? (
          <EmptyState
            icon={<MessageSquare />}
            title="No outbound messages yet"
            description="Create your first message to proactively engage users."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button variant="outline" onClick={() => handleCreate("chat")}>
                  <MessageSquare className="mr-2 h-4 w-4" aria-hidden="true" />
                  Chat Message
                </Button>
                <Button variant="outline" onClick={() => handleCreate("post")}>
                  <Bell className="mr-2 h-4 w-4" aria-hidden="true" />
                  Post Message
                </Button>
                <Button onClick={() => handleCreate("banner")}>
                  <Flag className="mr-2 h-4 w-4" aria-hidden="true" />
                  Banner
                </Button>
              </div>
            }
          />
        ) : (
          <DataTableShell>
            <table>
              <thead>
                <tr>
                  <th className="text-left">Name</th>
                  <th className="text-left">Type</th>
                  <th className="text-left">Status</th>
                  <th className="text-left">Created</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredMessages?.map((msg: NonNullable<typeof messages>[number]) => (
                  <tr key={msg._id}>
                    <td>
                      <Link href={`/outbound/${msg._id}`} className="group block min-w-0">
                        <div className="font-medium text-foreground group-hover:text-primary">
                          {msg.name}
                        </div>
                        <div className="max-w-md truncate text-sm text-muted-foreground">
                          {msg.content.text || msg.content.title || msg.content.body || "No content"}
                        </div>
                      </Link>
                    </td>
                    <td>
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <OutboundMessageTypeIcon type={msg.type} />
                        <span className="capitalize text-foreground">{msg.type}</span>
                      </div>
                    </td>
                    <td>
                      <Badge variant="status" dotColor={statusDot(msg.status)}>
                        {msg.status}
                      </Badge>
                    </td>
                    <td className="font-mono text-xs tabular-nums text-muted-foreground">
                      {new Date(msg.createdAt).toLocaleDateString()}
                    </td>
                    <td>
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleToggleStatus(msg)}
                          title={msg.status === "active" ? "Pause" : "Activate"}
                        >
                          {msg.status === "active" ? (
                            <Pause className="h-4 w-4" />
                          ) : (
                            <Play className="h-4 w-4" />
                          )}
                        </Button>
                        <Link href={`/outbound/${msg._id}`}>
                          <Button variant="ghost" size="sm" title="Edit">
                            <Pencil className="h-4 w-4" />
                          </Button>
                        </Link>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDelete(msg._id)}
                          className="text-status-error hover:text-status-error"
                          title="Delete"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DataTableShell>
        )}
      </div>
    </AppPageShell>
  );
}

export default function OutboundPage() {
  return (
    <AppLayout>
      <PermissionGate permission="settings.workspace" feature="outbound messages">
        <OutboundContent />
      </PermissionGate>
    </AppLayout>
  );
}
