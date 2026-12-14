"use client";

import type { ReactNode } from "react";
import { ShieldAlert } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useMyPermissionsConvex } from "./hooks/usePermissionsConvex";

/**
 * Renders its children only for a member who has `permission`. The children, and the queries
 * they run, are not mounted otherwise: a page does not call functions that would refuse the
 * member and take the whole page down (#317). Everyone else sees an access-denied message.
 */
export function PermissionGate({
  permission,
  feature,
  children,
}: {
  /** Permission the page needs, for example `settings.workspace`. */
  permission: string;
  /** What the page is called in the message, for example "surveys". */
  feature: string;
  children: ReactNode;
}): React.JSX.Element {
  const { activeWorkspace } = useAuth();
  const permissions = useMyPermissionsConvex(activeWorkspace?._id);

  if (!activeWorkspace?._id || permissions === undefined) {
    return (
      <div className="p-8 text-sm text-muted-foreground" data-testid="access-loading">
        Loading...
      </div>
    );
  }

  if (!permissions?.includes(permission)) {
    return (
      <div className="p-8" data-testid="access-denied">
        <div className="mx-auto max-w-md rounded-lg border bg-background p-8 text-center">
          <ShieldAlert className="mx-auto mb-4 h-10 w-10 text-muted-foreground" />
          <p className="text-lg font-medium">Access denied</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Your role does not give access to {feature}. Ask a workspace admin if you need it.
          </p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
