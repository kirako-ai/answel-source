import type { Id } from "@answel/convex/dataModel";
import { useOptionalAnswelContext } from "../components/AnswelProvider";
import {
  getSdkVisitorTransport,
  readConfiguredWorkspaceId,
  type SdkTransportContext,
} from "./runtime";

export function useSdkResolvedWorkspaceId(workspaceId?: string | null) {
  const context = useOptionalAnswelContext();
  return (
    ((workspaceId ?? context?.workspaceId ?? readConfiguredWorkspaceId()) as Id<"workspaces"> | null) ??
    null
  );
}

export function useSdkTransportContext(workspaceId?: string | null): SdkTransportContext {
  return {
    workspaceId: useSdkResolvedWorkspaceId(workspaceId),
    ...getSdkVisitorTransport(),
  };
}
