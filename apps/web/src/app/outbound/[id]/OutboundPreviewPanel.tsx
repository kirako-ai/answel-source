"use client";

import { Button } from "@answel/ui";
import {
  getPostPreviewButtons,
  type MessageContent,
  type MessageType,
  type PostButtonFormState,
} from "./editorState";

interface OutboundPreviewPanelProps {
  messageType: MessageType;
  content: MessageContent;
  postButtonForm: PostButtonFormState;
  clickActionSummary: string;
}

export function OutboundPreviewPanel({
  messageType,
  content,
  postButtonForm,
  clickActionSummary,
}: OutboundPreviewPanelProps) {
  return (
    <div className="terminal-card rounded-2xl border border-border bg-surface p-6">
      <h2 className="mb-4 text-lg font-medium text-foreground">Preview</h2>
      <div className="flex justify-center">
        {renderPreview(messageType, content, postButtonForm)}
      </div>
      <div className="mt-4 flex items-center gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
        <span className="font-medium text-foreground">Click action:</span>
        <span className="font-medium text-foreground">{clickActionSummary}</span>
      </div>
    </div>
  );
}

function renderPreview(
  messageType: MessageType,
  content: MessageContent,
  postButtonForm: PostButtonFormState
): React.ReactNode {
  switch (messageType) {
    case "chat":
      return (
        <div className="max-w-sm rounded-xl border border-border bg-background p-4">
          <div className="flex items-start gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/50 text-sm text-primary-foreground">
              {content.senderId ? "A" : "B"}
            </div>
            <div className="flex-1">
              <div className="rounded-lg bg-surface-2 p-3">
                <p className="text-sm">{content.text || "Your message here..."}</p>
              </div>
            </div>
          </div>
        </div>
      );

    case "post": {
      const postPreviewButtons = getPostPreviewButtons(postButtonForm);

      return (
        <div className="max-w-md overflow-hidden rounded-xl border border-border bg-background">
          {content.imageUrl && (
            <img src={content.imageUrl} alt="" className="w-full h-40 object-cover" />
          )}
          {content.videoUrl && (
            <video src={content.videoUrl} controls className="w-full max-h-64 bg-black" />
          )}
          <div className="p-6">
            <h3 className="mb-2 text-xl font-semibold text-foreground">{content.title || "Title"}</h3>
            <p className="text-muted-foreground">{content.body || "Your announcement content..."}</p>
            {postPreviewButtons.length > 0 && (
              <div className="mt-4 flex gap-2">
                {postPreviewButtons.map((button, index) =>
                  button.variant === "secondary" ? (
                    <Button key={`${button.text}-${index}`} size="sm" variant="outline">
                      {button.text}
                    </Button>
                  ) : (
                    <Button key={`${button.text}-${index}`} size="sm">
                      {button.text}
                    </Button>
                  )
                )}
              </div>
            )}
          </div>
        </div>
      );
    }

    case "banner":
      return (
        <div
          className={`${content.style === "floating" ? "rounded-lg border border-border" : ""} flex items-center justify-between bg-primary p-3 text-primary-foreground`}
        >
          <p className="text-sm font-medium">{content.text || "Your banner text..."}</p>
          {content.dismissible !== false && (
            <button
              type="button"
              className="text-primary-foreground/80 hover:text-primary-foreground"
              aria-label="Dismiss banner"
            >
              x
            </button>
          )}
        </div>
      );

    default: {
      const _exhaustive: never = messageType;
      void _exhaustive;
      return null;
    }
  }
}
