"use client";

import { useEffect, useState } from "react";

// Same delay as the server: a build with no progress for this long is taken up again by "send"
export const AUDIENCE_STALL_MS = 60 * 1000;

type CampaignPreparationSource = {
  status: string;
  audienceBuild?: { count: number; updatedAt: number } | null;
};

export type EmailCampaignPreparation = {
  // Recipients found so far (the number of visitors to read is not known in advance)
  recipients: number;
  // No progress for a minute: sending again takes the build up where it stopped
  stalled: boolean;
};

/**
 * The audience of a large campaign is built page by page, and the campaign stays a draft until
 * it is complete (#287). Returns that state, or null when the campaign is not being prepared.
 */
export function getEmailCampaignPreparation(
  campaign: CampaignPreparationSource | null | undefined,
  now: number
): EmailCampaignPreparation | null {
  if (!campaign || campaign.status !== "draft" || !campaign.audienceBuild) {
    return null;
  }
  return {
    recipients: campaign.audienceBuild.count,
    stalled: now - campaign.audienceBuild.updatedAt > AUDIENCE_STALL_MS,
  };
}

/** The current time, refreshed while `active`, so that a stalled build shows up without a reload. */
export function useNow(active: boolean, intervalMs = 5000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [active, intervalMs]);
  return now;
}

export function EmailCampaignPreparationNotice({
  preparation,
}: {
  preparation: EmailCampaignPreparation;
}) {
  const recipients = preparation.recipients.toLocaleString("en-US");
  return (
    <div
      className="rounded-md bg-primary/10 px-4 py-3 text-sm text-foreground"
      role="status"
      data-testid="email-campaign-preparing"
    >
      {preparation.stalled ? (
        <>
          The preparation of the audience seems to have stopped at {recipients} recipients. Use
          &quot;Resume preparation&quot; to continue where it stopped.
        </>
      ) : (
        <>
          Preparing the audience: {recipients} recipients found so far. The campaign is sent once
          the audience is complete. This can take a few seconds for a large workspace.
        </>
      )}
    </div>
  );
}
