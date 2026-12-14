import React from "react";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  AUDIENCE_STALL_MS,
  EmailCampaignPreparationNotice,
  getEmailCampaignPreparation,
} from "../emailCampaignPreparation";

const NOW = Date.UTC(2026, 11, 13, 12);

describe("getEmailCampaignPreparation", () => {
  it("is null for a campaign that is not being prepared", () => {
    expect(getEmailCampaignPreparation(null, NOW)).toBeNull();
    expect(getEmailCampaignPreparation({ status: "draft" }, NOW)).toBeNull();
    expect(
      getEmailCampaignPreparation(
        { status: "sending", audienceBuild: { count: 10, updatedAt: NOW } },
        NOW
      )
    ).toBeNull();
  });

  it("reports the recipients found so far while the build moves", () => {
    expect(
      getEmailCampaignPreparation(
        { status: "draft", audienceBuild: { count: 400, updatedAt: NOW - 3000 } },
        NOW
      )
    ).toEqual({ recipients: 400, stalled: false });
  });

  it("flags a build with no progress for a minute", () => {
    expect(
      getEmailCampaignPreparation(
        { status: "draft", audienceBuild: { count: 400, updatedAt: NOW - AUDIENCE_STALL_MS - 1 } },
        NOW
      )
    ).toEqual({ recipients: 400, stalled: true });
  });
});

describe("EmailCampaignPreparationNotice", () => {
  it("explains that the audience is being prepared, with its progress", () => {
    render(<EmailCampaignPreparationNotice preparation={{ recipients: 12400, stalled: false }} />);
    const notice = screen.getByTestId("email-campaign-preparing");
    expect(notice.textContent).toContain("Preparing the audience");
    expect(notice.textContent).toContain("12,400 recipients");
  });

  it("tells how to continue when the build stopped", () => {
    render(<EmailCampaignPreparationNotice preparation={{ recipients: 400, stalled: true }} />);
    expect(screen.getByTestId("email-campaign-preparing").textContent).toContain(
      "Resume preparation"
    );
  });
});
