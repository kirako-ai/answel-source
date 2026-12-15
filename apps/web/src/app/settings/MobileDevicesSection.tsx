"use client";

import { Badge, EmptyState, SettingGroup } from "@answel/ui";
import { Smartphone } from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import { formatMediumDate } from "@/lib/formatDate";
import { formatVisitorIdentityLabel } from "@/lib/visitorIdentity";
import { useMobileDevicesSectionConvex } from "./hooks/useSettingsSectionsConvex";

export function MobileDevicesSection({
  workspaceId,
}: {
  workspaceId?: Id<"workspaces">;
}): React.JSX.Element | null {
  const { devices, stats } = useMobileDevicesSectionConvex(workspaceId);

  if (!workspaceId) return null;

  const statTiles = stats
    ? [
        { label: "Total Devices", value: stats.total },
        { label: "iOS", value: stats.ios },
        { label: "Android", value: stats.android },
        { label: "Unique Visitors", value: stats.uniqueVisitors },
      ]
    : [];

  return (
    <SettingGroup
      icon={<Smartphone />}
      title="Connected Mobile Devices"
      description="Mobile devices with the SDK installed that have registered for push notifications."
    >
      {stats && (
        <div className="grid grid-cols-2 gap-px bg-border sm:grid-cols-4">
          {statTiles.map((tile) => (
            <div key={tile.label} className="bg-card px-5 py-4">
              <p className="font-mono text-2xl font-medium tabular-nums text-foreground">
                {tile.value}
              </p>
              <p className="label-mono mt-1 text-muted-foreground">{tile.label}</p>
            </div>
          ))}
        </div>
      )}

      {devices && devices.length > 0 ? (
        <div className="max-h-72 divide-y divide-border overflow-y-auto">
          {devices.slice(0, 10).map((device: NonNullable<typeof devices>[number]) => (
            <div
              key={device._id}
              className="flex items-center justify-between gap-3 px-5 py-3 transition-colors hover:bg-foreground/[0.02]"
            >
              <div className="flex min-w-0 items-center gap-3">
                <Badge variant={device.platform === "ios" ? "ai" : "open"}>
                  {device.platform.toUpperCase()}
                </Badge>
                {device.provider && (
                  <Badge variant="secondary" className="font-mono">
                    {device.provider === "apns" && device.apnsEnvironment
                      ? `APNs (${device.apnsEnvironment})`
                      : device.provider === "apns"
                        ? "APNs"
                        : device.provider.toUpperCase()}
                  </Badge>
                )}
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">
                    {formatVisitorIdentityLabel({
                      visitorId: device.visitorId,
                      readableId: device.visitorReadableId,
                      name: device.visitorName,
                      email: device.visitorEmail,
                    })}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Last active: {formatMediumDate(device.updatedAt)}
                  </p>
                </div>
              </div>
              <code className="max-w-[120px] shrink-0 truncate font-mono text-xs text-muted-foreground">
                {device.token.slice(0, 20)}...
              </code>
            </div>
          ))}
          {devices.length > 10 && (
            <p className="px-5 py-2 text-center text-xs text-muted-foreground">
              And {devices.length - 10} more devices...
            </p>
          )}
        </div>
      ) : (
        <EmptyState
          icon={<Smartphone />}
          title="No mobile devices connected yet."
          description="Install the SDK in your app to see connected devices."
          className="border-0"
        />
      )}
    </SettingGroup>
  );
}
