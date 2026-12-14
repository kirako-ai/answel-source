"use client";

import { ArrowLeft, Eye, Pause, Play, Save } from "lucide-react";
import Link from "next/link";
import { Badge, Button } from "@answel/ui";
import type { OutboundMessageStatus, OutboundMessageType } from "@answel/types";
import {
  OutboundMessageTypeIcon,
  getOutboundMessageStatusBadgeClass,
} from "../outboundMessageUi";

interface OutboundEditorHeaderProps {
  messageType: OutboundMessageType;
  status: OutboundMessageStatus;
  showPreview: boolean;
  onTogglePreview: () => void;
  onToggleStatus: () => void;
  onSave: () => void;
}

export function OutboundEditorHeader({
  messageType,
  status,
  showPreview,
  onTogglePreview,
  onToggleStatus,
  onSave,
}: OutboundEditorHeaderProps) {
  return (
    <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-4">
        <Link href="/outbound">
          <Button variant="ghost" size="sm">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back
          </Button>
        </Link>
        <div className="flex items-center gap-2">
          <OutboundMessageTypeIcon type={messageType} className="h-5 w-5" />
          <h1 className="text-2xl font-semibold capitalize tracking-[-0.01em] text-foreground">
            {messageType} Message
          </h1>
        </div>
        <Badge variant="outline" className={getOutboundMessageStatusBadgeClass(status)}>
          {status}
        </Badge>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={onTogglePreview}>
          <Eye className="h-4 w-4 mr-2" />
          {showPreview ? "Hide Preview" : "Preview"}
        </Button>
        <Button variant="outline" onClick={onToggleStatus}>
          {status === "active" ? (
            <>
              <Pause className="h-4 w-4 mr-2" />
              Pause
            </>
          ) : (
            <>
              <Play className="h-4 w-4 mr-2" />
              Activate
            </>
          )}
        </Button>
        <Button onClick={onSave}>
          <Save className="h-4 w-4 mr-2" />
          Save
        </Button>
      </div>
    </div>
  );
}
