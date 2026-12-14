"use client";

import type { Id } from "@answel/convex/dataModel";
import {
  useWebAction,
  useWebMutation,
  useWebQuery,
  webActionRef,
  webMutationRef,
  webQueryRef,
} from "@/lib/convex/hooks";

export type ApnsEnvironment = "sandbox" | "production";

export type PushCredentialsStatus = {
  encryptionConfigured: boolean;
  fcm: {
    configured: boolean;
    configuredAt: number | null;
  };
  apns: {
    configured: boolean;
    configuredAt: number | null;
    defaultEnvironment: ApnsEnvironment;
  };
};

type WorkspaceArgs = { workspaceId: Id<"workspaces"> };

// null when the member lacks settings.integrations
const STATUS_REF = webQueryRef<WorkspaceArgs, PushCredentialsStatus | null>(
  "pushCredentials:getStatus"
);
const SAVE_FCM_REF = webActionRef<
  WorkspaceArgs & { serviceAccountJson: string },
  { configured: true; configuredAt: number }
>("pushCredentialsActions:saveFcm");
const SAVE_APNS_REF = webActionRef<
  WorkspaceArgs & {
    keyId: string;
    teamId: string;
    bundleId: string;
    privateKey: string;
    defaultEnvironment?: ApnsEnvironment;
  },
  { configured: true; configuredAt: number; defaultEnvironment: ApnsEnvironment }
>("pushCredentialsActions:saveApns");
const UPDATE_APNS_ENV_REF = webMutationRef<
  WorkspaceArgs & { environment: ApnsEnvironment },
  { defaultEnvironment: ApnsEnvironment }
>("pushCredentials:updateApnsDefaultEnvironment");
const REMOVE_FCM_REF = webMutationRef<WorkspaceArgs, null>("pushCredentials:removeFcm");
const REMOVE_APNS_REF = webMutationRef<WorkspaceArgs, null>("pushCredentials:removeApns");

/** Per-workspace FCM HTTP v1 and APNs push credentials (#311). */
export function usePushCredentialsConvex(workspaceId: Id<"workspaces">) {
  return {
    status: useWebQuery(STATUS_REF, { workspaceId }),
    saveFcm: useWebAction(SAVE_FCM_REF),
    saveApns: useWebAction(SAVE_APNS_REF),
    updateApnsDefaultEnvironment: useWebMutation(UPDATE_APNS_ENV_REF),
    removeFcm: useWebMutation(REMOVE_FCM_REF),
    removeApns: useWebMutation(REMOVE_APNS_REF),
  };
}
