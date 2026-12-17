import type { SVGProps } from "react";
import type { FeatureIconId } from "@/lib/feature-pages";
import {
  BookIcon,
  ChatIcon,
  ChecklistIcon,
  CursorIcon,
  DevicesIcon,
  GaugeIcon,
  InboxIcon,
  McpIcon,
  SendIcon,
  ShieldIcon,
  SmartphoneIcon,
  SparkIcon,
  TicketIcon,
} from "./home/icons";

export function FeatureIcon({
  id,
  className = "size-4",
  ...props
}: { id: FeatureIconId } & SVGProps<SVGSVGElement>) {
  switch (id) {
    case "inbox":
      return <InboxIcon className={className} {...props} />;
    case "chat":
      return <ChatIcon className={className} {...props} />;
    case "ai":
      return <SparkIcon className={className} {...props} />;
    case "book":
      return <BookIcon className={className} {...props} />;
    case "ticket":
      return <TicketIcon className={className} {...props} />;
    case "cursor":
      return <CursorIcon className={className} {...props} />;
    case "checklist":
      return <ChecklistIcon className={className} {...props} />;
    case "gauge":
      return <GaugeIcon className={className} {...props} />;
    case "send":
      return <SendIcon className={className} {...props} />;
    case "devices":
      return <DevicesIcon className={className} {...props} />;
    case "smartphone":
      return <SmartphoneIcon className={className} {...props} />;
    case "mcp":
      return <McpIcon className={className} {...props} />;
    case "shield":
      return <ShieldIcon className={className} {...props} />;
  }
}
