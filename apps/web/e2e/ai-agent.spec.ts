import { test, expect } from "./fixtures";
import type { Id } from "@answel/convex/dataModel";
import {
  cleanupTestData,
  createInboxConversationFixture,
  seedInboxAIResponse,
  setInboxSuggestionsEnabled,
} from "./helpers/test-data";
import {
  ensureAuthenticatedInPage,
  gotoWithAuthRecovery,
  refreshAuthState,
} from "./helpers/auth-refresh";
import { getTestState } from "./helpers/test-state";

const AUTH_ROUTE_RE = /\/(login|signup)(\/|$|\?)/;

function requireWorkspaceId(): Id<"workspaces"> {
  const state = getTestState();
  if (!state?.workspaceId) {
    throw new Error("Missing workspaceId in apps/web/e2e/.e2e-state.json");
  }
  return state.workspaceId as Id<"workspaces">;
}

function isAuthRoute(page: import("@playwright/test").Page): boolean {
  try {
    return AUTH_ROUTE_RE.test(new URL(page.url()).pathname);
  } catch {
    return AUTH_ROUTE_RE.test(page.url());
  }
}

async function openInbox(page: import("@playwright/test").Page): Promise<void> {
  const heading = page.getByRole("heading", { name: "Conversations", exact: true });
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await gotoWithAuthRecovery(page, "/inbox");

    if (isAuthRoute(page)) {
      const recovered = await ensureAuthenticatedInPage(page);
      if (!recovered) {
        await page.waitForTimeout(500);
      }
      continue;
    }

    // isVisible() does not wait: use waitFor so a slow first render is not mistaken for a failure.
    const ready = await heading
      .waitFor({ state: "visible", timeout: 10000 })
      .then(() => true)
      .catch(() => false);
    if (ready) {
      return;
    }
  }

  await expect(heading).toBeVisible({ timeout: 10000 });
}

function conversationRow(page: import("@playwright/test").Page, visitorName: string) {
  return page
    .locator("[data-testid^='conversation-item-']")
    .filter({ hasText: visitorName })
    .first();
}

async function openConversationThread(
  page: import("@playwright/test").Page,
  visitorName: string
): Promise<void> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const row = conversationRow(page, visitorName);
    if (!(await row.isVisible().catch(() => false))) {
      await page.waitForTimeout(400);
      continue;
    }
    await row.click();
    const inputVisible = await page
      .getByTestId("inbox-reply-input")
      .isVisible({ timeout: 3000 })
      .catch(() => false);
    if (inputVisible) {
      return;
    }
  }
  throw new Error(`Could not open conversation for ${visitorName}`);
}

type AIFilter = "all" | "ai_handled" | "handoff";

const AI_FILTER_LABELS: Record<AIFilter, string> = {
  all: "All conversations",
  ai_handled: "AI handled",
  handoff: "AI handoff",
};

async function setAIFilter(page: import("@playwright/test").Page, value: AIFilter): Promise<void> {
  const trigger = page.getByTestId("inbox-ai-filter");
  const label = AI_FILTER_LABELS[value];
  const current = (await trigger.textContent())?.trim() ?? "";
  if (current !== label) {
    await trigger.click();
    await page.getByRole("option", { name: label, exact: true }).click();
  }
  await expect(trigger).toContainText(label);
  await expect(page.getByText("Loading conversations...")).toHaveCount(0, { timeout: 10000 });
}

// Applies the AI filter and waits for the visitor's row. If the page was reloaded or the filter
// was reset in the meantime (auth recovery, late hydration), it opens the inbox and filters again.
async function expectFilteredRow(
  page: import("@playwright/test").Page,
  value: AIFilter,
  visitorName: string
) {
  const row = conversationRow(page, visitorName);
  await expect(async () => {
    if (isAuthRoute(page) || !(await page.getByTestId("inbox-ai-filter").isVisible())) {
      await openInbox(page);
    }
    await setAIFilter(page, value);
    await expect(row).toBeVisible({ timeout: 5000 });
  }).toPass({ timeout: 30000 });
  return row;
}

test.describe("Inbox AI deterministic workflow", () => {
  let workspaceId: Id<"workspaces">;

  test.beforeAll(() => {
    workspaceId = requireWorkspaceId();
  });

  test.beforeEach(async ({ page }) => {
    await refreshAuthState();
    const authOk = await ensureAuthenticatedInPage(page);
    if (!authOk) {
      throw new Error("Failed to authenticate AI inbox E2E context");
    }
    await cleanupTestData(workspaceId);
    await setInboxSuggestionsEnabled(workspaceId, false);
  });

  test("shows AI-handled review metadata and deep-links to the source message", async ({
    page,
  }) => {
    const visitorName = "e2e_test_ai_handled";
    const fixture = await createInboxConversationFixture(workspaceId, {
      visitorName,
      visitorEmail: `${visitorName}@test.example.com`,
      initialMessages: [{ content: "How can I reset my password?", senderType: "visitor" }],
    });
    const seeded = await seedInboxAIResponse(fixture.conversationId, {
      visitorId: fixture.visitorId,
      visitorSessionToken: fixture.visitorSessionToken,
      query: "How can I reset my password?",
      response: "Open Settings, then choose Security and use the password reset option.",
      confidence: 0.87,
      feedback: "helpful",
      handedOff: false,
      sources: [{ type: "article", id: "article_reset_password", title: "Reset Password Guide" }],
    });

    await openInbox(page);
    const row = await expectFilteredRow(page, "ai_handled", visitorName);
    await expect(row).toContainText("AI handled");

    await openConversationThread(page, visitorName);
    const openReviewButton = page.getByTestId("inbox-open-ai-review");
    await expect(openReviewButton).toBeVisible({ timeout: 10000 });
    await openReviewButton.click();

    const reviewPanel = page.getByTestId("inbox-ai-review-panel");
    await expect(reviewPanel).toBeVisible({ timeout: 10000 });
    await expect(reviewPanel).toContainText("Open Settings, then choose Security");
    await expect(reviewPanel).toContainText("Confidence 87%");
    await expect(reviewPanel).toContainText("Feedback helpful");
    await expect(reviewPanel).toContainText("Reset Password Guide");

    const jumpButton = page.getByTestId(`inbox-ai-review-jump-${seeded.responseId}`);
    const sourceMessage = page.getByTestId(`message-item-${seeded.messageId}`);
    // The jump does nothing until the message is rendered, and the highlight clears after 2s:
    // wait for the message, then retry click and check together.
    await expect(sourceMessage).toBeAttached({ timeout: 10000 });
    await expect(async () => {
      await jumpButton.click();
      await expect(sourceMessage).toHaveAttribute("data-highlighted", "true", { timeout: 1500 });
    }).toPass({ timeout: 15000 });
    await expect(sourceMessage).toBeVisible();
  });

  test("filters handoff conversations and shows handoff reason consistency", async ({ page }) => {
    const handoffVisitor = "e2e_test_ai_handoff";
    const aiHandledVisitor = "e2e_test_ai_non_handoff";
    const handoffReason = "Low confidence response";

    const handoffFixture = await createInboxConversationFixture(workspaceId, {
      visitorName: handoffVisitor,
      visitorEmail: `${handoffVisitor}@test.example.com`,
      initialMessages: [{ content: "Can you help with billing?", senderType: "visitor" }],
    });
    await seedInboxAIResponse(handoffFixture.conversationId, {
      visitorId: handoffFixture.visitorId,
      visitorSessionToken: handoffFixture.visitorSessionToken,
      query: "Can you help with billing?",
      response: "I should connect you with a human specialist for billing support.",
      generatedCandidateResponse:
        "You can manage billing in Settings > Billing, but I should connect you with a specialist.",
      generatedCandidateSources: [
        { type: "article", id: "article_billing_candidate", title: "Billing Specialist Guide" },
      ],
      generatedCandidateConfidence: 0.22,
      confidence: 0.22,
      handedOff: true,
      handoffReason,
      sources: [{ type: "article", id: "article_billing", title: "Billing FAQ" }],
    });

    const handledFixture = await createInboxConversationFixture(workspaceId, {
      visitorName: aiHandledVisitor,
      visitorEmail: `${aiHandledVisitor}@test.example.com`,
      initialMessages: [{ content: "What are your support hours?", senderType: "visitor" }],
    });
    await seedInboxAIResponse(handledFixture.conversationId, {
      visitorId: handledFixture.visitorId,
      visitorSessionToken: handledFixture.visitorSessionToken,
      query: "What are your support hours?",
      response: "Support is available from 9am to 6pm on weekdays.",
      confidence: 0.9,
      handedOff: false,
    });

    await openInbox(page);
    const handoffRow = await expectFilteredRow(page, "handoff", handoffVisitor);
    await expect(handoffRow).toContainText("AI handoff");
    await expect(handoffRow).toContainText(handoffReason);

    await expect(conversationRow(page, aiHandledVisitor)).toHaveCount(0);

    await openConversationThread(page, handoffVisitor);
    const openReviewButton = page.getByTestId("inbox-open-ai-review");
    await expect(openReviewButton).toBeVisible({ timeout: 10000 });
    await openReviewButton.click();

    const reviewPanel = page.getByTestId("inbox-ai-review-panel");
    await expect(reviewPanel).toContainText("AI handoff");
    await expect(reviewPanel).toContainText("Delivered to visitor (handoff message)");
    await expect(reviewPanel).toContainText("Visitor message that triggered this handoff");
    await expect(reviewPanel).toContainText("Can you help with billing?");
    await expect(reviewPanel).toContainText("Generated candidate response (not sent)");
    await expect(reviewPanel).toContainText("Billing Specialist Guide");
    await expect(reviewPanel).toContainText("Candidate confidence 22%");
    await expect(reviewPanel).toContainText(`Handoff reason: ${handoffReason}`);
    // A handoff message cannot be rated (#304): no visitor feedback on it
    await expect(reviewPanel).not.toContainText("Feedback not helpful");
  });
});
