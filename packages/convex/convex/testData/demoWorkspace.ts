import { internalMutation, type MutationCtx } from "../_generated/server";
import { v } from "convex/values";
import { Id } from "../_generated/dataModel";
import { formatReadableVisitorId } from "../visitorReadableId";
import { createError } from "../utils/errors";
import { currentWindow, usageAnchor } from "../billing/aiUsage";
import { dayKey } from "../articleStats";

const E2E_TEST_PREFIX = "e2e_test_";

function requireTestDataEnabled() {
  if (process.env.ALLOW_TEST_DATA !== "true") {
    throw createError("CONFLICT", "Test data mutations are disabled");
  }
}

// ── Organic activity for reports and screenshots ─────────────────────
// Deterministic (seeded) so two runs give the same charts.
function createRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

const DEMO_TOPICS: Array<{
  question: string;
  answer: string;
  articleIdx: number;
}> = [
  {
    question: "How do I install the widget on my Next.js site?",
    answer:
      "Add the answel snippet to your root layout, or install @answel/react and render <Answel /> once. The Installing the Widget guide has both versions.",
    articleIdx: 1,
  },
  {
    question: "Can I invite my cofounder as an admin?",
    answer:
      "Yes. Go to Settings > Team, enter their email and pick the Admin role. They get an invitation link right away.",
    articleIdx: 2,
  },
  {
    question: "How do I assign a conversation to a teammate?",
    answer:
      "Open the conversation and use the assignee menu at the top of the thread, or press A to pick a teammate.",
    articleIdx: 3,
  },
  {
    question: "Can I show a banner only to users on the free plan?",
    answer:
      "Yes. Create an outbound banner and add an audience rule on the plan attribute equal to free.",
    articleIdx: 4,
  },
  {
    question: "Do help center articles support code blocks?",
    answer:
      "They do. Articles are written in Markdown, so fenced code blocks, tables and images all work.",
    articleIdx: 5,
  },
  {
    question: "How do I group articles by topic?",
    answer:
      "Create collections in the help center and move each article into one. You can reorder them by drag and drop.",
    articleIdx: 6,
  },
  {
    question: "Where do I find the quick start?",
    answer:
      "The Quick Start Guide walks you through install, messenger setup and your first conversation in about five minutes.",
    articleIdx: 0,
  },
];

// Questions the help center does not answer yet: low confidence, handed off, repeated.
const DEMO_GAP_QUESTIONS = [
  "Do you support SAML single sign-on?",
  "Can I export all conversations to my data warehouse?",
  "Is there a HIPAA compliant plan?",
];

const DEMO_AGENT_REPLIES = [
  "Thanks for the details. I checked your workspace and it's fixed on our side, can you try again?",
  "Good question. I've passed it to the team and will get back to you today.",
  "That's on our roadmap. I've added your vote and will let you know when it ships.",
  "Happy to help. I've updated the setting for you, it should apply within a minute.",
];

const DEMO_CSAT_COMMENTS = [
  "Super fast answer, thanks!",
  "Exactly what I needed.",
  "The AI got it right on the first try.",
  "Helpful, but I had to ask twice.",
  "Great support as always.",
  "Took a while to get a human.",
];

const DEMO_SEARCHES = [
  { query: "install widget", zero: false },
  { query: "invite teammate", zero: false },
  { query: "webhooks", zero: false },
  { query: "export csv", zero: false },
  { query: "saml sso", zero: true },
  { query: "hipaa", zero: true },
  { query: "dark mode", zero: true },
];

async function seedDemoActivity(
  ctx: MutationCtx,
  params: {
    workspaceId: Id<"workspaces">;
    now: number;
    visitors: Id<"visitors">[];
    articles: Array<{ id: Id<"articles">; title: string }>;
  }
) {
  const { workspaceId, now, visitors, articles } = params;
  const DAY = 86400000;
  const MINUTE = 60000;
  const random = createRandom(20261214);
  const pick = <T>(items: T[]): T => items[Math.floor(random() * items.length)];

  // Workspace owner and admins handle the conversations and are mentioned in notes.
  const members = await ctx.db
    .query("workspaceMembers")
    .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
    .take(50);
  const agents = members
    .filter((m) => m.role === "owner" || m.role === "admin")
    .sort((a, b) => (a.role === b.role ? 0 : a.role === "owner" ? -1 : 1))
    .map((m) => m.userId);
  const owner = agents[0];

  const articleSource = (idx: number) => {
    const article = articles[idx % Math.max(articles.length, 1)];
    return article
      ? [
          {
            type: "article",
            id: String(article.id),
            title: article.title,
            articleId: String(article.id),
          },
        ]
      : [];
  };

  let conversations = 0;
  let messages = 0;
  let aiResponses = 0;
  let csatResponses = 0;
  const aiResponseTimes: number[] = [];
  const recentConversations: Id<"conversations">[] = [];

  for (let daysAgo = 27; daysAgo >= 0; daysAgo--) {
    const perDay = 2 + Math.floor(random() * 4);
    for (let n = 0; n < perDay; n++) {
      const createdAt = now - daysAgo * DAY - Math.floor(random() * 10 * 60) * MINUTE;
      const visitorId = pick(visitors);
      const isGap = random() < 0.15;
      const roll = random();
      const workflow: "ai_handled" | "handoff" | "none" = isGap
        ? "handoff"
        : roll < 0.6
          ? "ai_handled"
          : roll < 0.75
            ? "handoff"
            : "none";
      const topic = pick(DEMO_TOPICS);
      const question = isGap ? pick(DEMO_GAP_QUESTIONS) : topic.question;
      const channel: "chat" | "email" = random() < 0.85 ? "chat" : "email";
      const agentId = workflow === "ai_handled" || agents.length === 0 ? undefined : pick(agents);
      const isOpen = daysAgo <= 1 && random() < 0.6;
      const firstResponseAt =
        createdAt + (workflow === "none" ? 3 + Math.floor(random() * 25) : 0.2) * MINUTE;
      const lastAt = createdAt + (workflow === "none" ? 30 : 12) * MINUTE;
      const resolvedAt = isOpen ? undefined : lastAt + Math.floor(random() * 120) * MINUTE;

      const conversationId = await ctx.db.insert("conversations", {
        workspaceId,
        visitorId,
        assignedAgentId: agentId,
        status: isOpen ? "open" : "closed",
        channel,
        createdAt,
        updatedAt: resolvedAt ?? lastAt,
        lastMessageAt: lastAt,
        unreadByAgent: isOpen ? 1 : 0,
        firstResponseAt,
        resolvedAt,
        aiWorkflowState: workflow,
        aiHandoffReason:
          workflow === "handoff"
            ? isGap
              ? "Low confidence"
              : "Visitor asked for a human"
            : undefined,
        aiLastConfidence: workflow === "none" ? undefined : isGap ? 0.32 : 0.88,
        aiLastResponseAt: workflow === "none" ? undefined : firstResponseAt,
      });
      conversations++;
      if (daysAgo <= 3) recentConversations.push(conversationId);

      await ctx.db.insert("messages", {
        conversationId,
        workspaceId,
        senderId: String(visitorId),
        senderType: "visitor",
        content: question,
        channel,
        createdAt,
      });
      messages++;

      if (workflow !== "none") {
        const confidence = isGap
          ? 0.25 + random() * 0.2
          : workflow === "handoff"
            ? 0.45 + random() * 0.15
            : 0.8 + random() * 0.18;
        const response = isGap
          ? "I'm not sure about that one. Let me bring in someone from the team."
          : topic.answer;
        const botMessageId = await ctx.db.insert("messages", {
          conversationId,
          workspaceId,
          senderId: "system",
          senderType: "bot",
          content: response,
          channel,
          createdAt: firstResponseAt,
        });
        messages++;
        const feedbackRoll = random();
        const generationTimeMs = 900 + Math.floor(random() * 2200);
        await ctx.db.insert("aiResponses", {
          conversationId,
          messageId: botMessageId,
          query: question,
          response,
          sources: isGap ? [] : articleSource(topic.articleIdx),
          confidence,
          feedback:
            workflow === "ai_handled"
              ? feedbackRoll < 0.55
                ? "helpful"
                : feedbackRoll < 0.65
                  ? "not_helpful"
                  : undefined
              : feedbackRoll < 0.3
                ? "not_helpful"
                : undefined,
          handedOff: workflow === "handoff",
          handoffReason:
            workflow === "handoff"
              ? isGap
                ? "low_confidence"
                : "visitor_requested_human"
              : undefined,
          generationTimeMs,
          tokensUsed: 600 + Math.floor(random() * 900),
          model: "anthropic/claude-haiku-5-5",
          provider: "anthropic",
          createdAt: firstResponseAt,
        });
        aiResponses++;
        aiResponseTimes.push(firstResponseAt);
      }

      if (workflow !== "ai_handled" && agentId) {
        await ctx.db.insert("messages", {
          conversationId,
          workspaceId,
          senderId: String(agentId),
          senderType: "agent",
          content: pick(DEMO_AGENT_REPLIES),
          channel,
          createdAt: workflow === "none" ? firstResponseAt : lastAt - 5 * MINUTE,
        });
        messages++;
      }

      if (!isOpen && random() < 0.45) {
        const r = random();
        const rating = r < 0.68 ? 5 : r < 0.88 ? 4 : r < 0.95 ? 3 : r < 0.98 ? 2 : 1;
        const csatId = await ctx.db.insert("csatResponses", {
          workspaceId,
          conversationId,
          visitorId,
          agentId,
          rating,
          feedback:
            random() < 0.5
              ? DEMO_CSAT_COMMENTS[
                  rating >= 4 ? Math.floor(random() * 4) : 3 + Math.floor(random() * 3)
                ]
              : undefined,
          createdAt: (resolvedAt ?? lastAt) + 2 * MINUTE,
        });
        await ctx.db.patch(conversationId, {
          csatCompletedAt: (resolvedAt ?? lastAt) + 2 * MINUTE,
          csatResponseId: csatId,
        });
        csatResponses++;
      }
    }
  }

  // ── Internal notes mentioning the owner (Inbox > Mentions) ─────────
  let notes = 0;
  if (owner) {
    const author = agents[1] ?? owner;
    const ownerUser = await ctx.db.get(owner);
    const ownerHandle = `@${ownerUser?.name?.split(" ")[0] ?? "Owner"}`;
    const noteTexts = [
      "Can you take this one? They're on the Enterprise trial and asking about SSO.",
      "Same question as last week, we should write an article on this.",
      "Customer is blocked on the webhook setup, worth a quick call?",
    ];
    for (let i = 0; i < Math.min(noteTexts.length, recentConversations.length); i++) {
      await ctx.db.insert("conversationNotes", {
        workspaceId,
        conversationId: recentConversations[recentConversations.length - 1 - i],
        authorId: author,
        content: `${ownerHandle} ${noteTexts[i]}`,
        mentionedUserIds: [owner],
        createdAt: now - (i + 1) * 45 * MINUTE,
      });
      notes++;
    }
  }

  // ── Help center statistics ─────────────────────────────────────────
  let articleStatRows = 0;
  for (let ai = 0; ai < articles.length; ai++) {
    const popularity = Math.max(1, 8 - ai);
    let totalViews = 0;
    let totalHelpful = 0;
    let totalNotHelpful = 0;
    for (let daysAgo = 27; daysAgo >= 0; daysAgo--) {
      const views = Math.floor(random() * popularity * 3);
      if (views === 0) continue;
      const helpful = Math.floor(views * (0.15 + random() * 0.15));
      const notHelpful = random() < 0.25 ? 1 : 0;
      await ctx.db.insert("articleDailyStats", {
        workspaceId,
        articleId: articles[ai].id,
        day: dayKey(now - daysAgo * DAY),
        views,
        helpful,
        notHelpful,
      });
      articleStatRows++;
      totalViews += views;
      totalHelpful += helpful;
      totalNotHelpful += notHelpful;
    }
    await ctx.db.insert("articleStatsTotals", {
      workspaceId,
      articleId: articles[ai].id,
      views: totalViews,
      helpful: totalHelpful,
      notHelpful: totalNotHelpful,
    });
  }

  let searchRows = 0;
  for (let daysAgo = 27; daysAgo >= 0; daysAgo--) {
    for (const search of DEMO_SEARCHES) {
      if (random() < 0.4) continue;
      const searches = 1 + Math.floor(random() * (search.zero ? 3 : 6));
      const day = dayKey(now - daysAgo * DAY);
      const existing = await ctx.db
        .query("helpCenterSearchDaily")
        .withIndex("by_workspace_and_day_and_query", (q) =>
          q.eq("workspaceId", workspaceId).eq("day", day).eq("query", search.query)
        )
        .first();
      if (existing) {
        await ctx.db.patch(existing._id, {
          searches,
          zeroResultSearches: search.zero ? searches : 0,
        });
      } else {
        await ctx.db.insert("helpCenterSearchDaily", {
          workspaceId,
          day,
          query: search.query,
          searches,
          zeroResultSearches: search.zero ? searches : 0,
        });
      }
      searchRows++;
    }
  }

  // ── Audit log ──────────────────────────────────────────────────────
  const auditEvents: Array<{
    action: string;
    resourceType: string;
    daysAgo: number;
    metadata?: Record<string, string>;
  }> = [
    { action: "workspace.created", resourceType: "workspace", daysAgo: 30 },
    {
      action: "member.invited",
      resourceType: "workspaceInvitation",
      daysAgo: 29,
      metadata: { role: "admin" },
    },
    { action: "member.joined", resourceType: "workspaceMember", daysAgo: 28 },
    {
      action: "workspace.settings.changed",
      resourceType: "workspace",
      daysAgo: 27,
      metadata: { setting: "messenger" },
    },
    {
      action: "ai.settings.changed",
      resourceType: "aiAgentSettings",
      daysAgo: 26,
      metadata: { enabled: "true" },
    },
    { action: "article.published", resourceType: "article", daysAgo: 25 },
    { action: "article.published", resourceType: "article", daysAgo: 24 },
    {
      action: "apiKey.created",
      resourceType: "apiKey",
      daysAgo: 21,
      metadata: { name: "Production" },
    },
    { action: "webhook.created", resourceType: "webhook", daysAgo: 18 },
    {
      action: "member.role_changed",
      resourceType: "workspaceMember",
      daysAgo: 14,
      metadata: { role: "agent" },
    },
    {
      action: "workspace.settings.changed",
      resourceType: "workspace",
      daysAgo: 10,
      metadata: { setting: "allowedOrigins" },
    },
    { action: "article.updated", resourceType: "article", daysAgo: 7 },
    { action: "campaign.sent", resourceType: "emailCampaign", daysAgo: 3 },
    {
      action: "data.exported",
      resourceType: "conversation",
      daysAgo: 2,
      metadata: { format: "csv" },
    },
    { action: "apiKey.revoked", resourceType: "apiKey", daysAgo: 1, metadata: { name: "Staging" } },
  ];
  for (const event of auditEvents) {
    await ctx.db.insert("auditLogs", {
      workspaceId,
      actorId: owner,
      actorType: owner ? "user" : "system",
      action: event.action,
      resourceType: event.resourceType,
      metadata: event.metadata,
      timestamp: now - event.daysAgo * DAY + 9 * 60 * MINUTE,
    });
  }

  // ── AI usage of the current period, aligned with the seeded replies ──
  const subscription = await ctx.db
    .query("workspaceSubscriptions")
    .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
    .first();
  const lastPeriod = await ctx.db
    .query("aiUsagePeriods")
    .withIndex("by_workspace_and_period_start", (q) => q.eq("workspaceId", workspaceId))
    .order("desc")
    .first();
  const window = currentWindow(lastPeriod, usageAnchor(subscription), now);
  const responsesInPeriod = aiResponseTimes.filter(
    (t) => t >= window.periodStart && t < window.periodEnd
  ).length;
  if (lastPeriod && lastPeriod.periodStart === window.periodStart) {
    await ctx.db.patch(lastPeriod._id, {
      responses: lastPeriod.responses + responsesInPeriod,
      updatedAt: now,
    });
  } else {
    await ctx.db.insert("aiUsagePeriods", {
      workspaceId,
      ...window,
      responses: responsesInPeriod,
      updatedAt: now,
    });
  }

  return {
    organicConversations: conversations,
    organicMessages: messages,
    aiResponses,
    csatResponses,
    mentionNotes: notes,
    articleDailyStats: articleStatRows,
    helpCenterSearches: searchRows,
    auditLogs: auditEvents.length,
  };
}

const seedDemoData = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    // Screenshots and demos want clean names (default). Pass false to keep the "e2e_test_"
    // prefix that the e2e cleanup relies on.
    cleanNames: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    requireTestDataEnabled();
    const { workspaceId } = args;
    const P = args.cleanNames === false ? E2E_TEST_PREFIX : "";
    const now = Date.now();
    const DAY = 86400000;

    // ── Clean up stale e2e_test segments from previous runs ────────
    const oldSegments = await ctx.db
      .query("segments")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .collect();
    for (const seg of oldSegments) {
      if (seg.name.startsWith(E2E_TEST_PREFIX)) {
        await ctx.db.delete(seg._id);
      }
    }

    // ── Visitors ────────────────────────────────────────────────────
    const visitors: Id<"visitors">[] = [];
    const visitorProfiles = [
      {
        name: "Sarah Chen",
        email: "sarah.chen@acme.io",
        city: "San Francisco",
        country: "United States",
        countryCode: "US",
        browser: "Chrome",
        os: "macOS",
        plan: "pro",
        company: "Acme Inc",
      },
      {
        name: "Marcus Johnson",
        email: "marcus@techstart.co",
        city: "Austin",
        country: "United States",
        countryCode: "US",
        browser: "Firefox",
        os: "Windows",
        plan: "free",
        company: "TechStart",
      },
      {
        name: "Priya Sharma",
        email: "priya@globalcorp.com",
        city: "London",
        country: "United Kingdom",
        countryCode: "GB",
        browser: "Safari",
        os: "macOS",
        plan: "enterprise",
        company: "GlobalCorp",
      },
      {
        name: "Alex Rivera",
        email: "alex@designhub.io",
        city: "New York",
        country: "United States",
        countryCode: "US",
        browser: "Chrome",
        os: "Windows",
        plan: "pro",
        company: "DesignHub",
      },
      {
        name: "Emma Wilson",
        email: "emma@retailplus.com",
        city: "Toronto",
        country: "Canada",
        countryCode: "CA",
        browser: "Edge",
        os: "Windows",
        plan: "free",
        company: "RetailPlus",
      },
      {
        name: "Kenji Tanaka",
        email: "kenji@appsol.jp",
        city: "Tokyo",
        country: "Japan",
        countryCode: "JP",
        browser: "Chrome",
        os: "macOS",
        plan: "pro",
        company: "AppSolutions",
      },
    ];

    for (let i = 0; i < visitorProfiles.length; i++) {
      const p = visitorProfiles[i];
      const vid = await ctx.db.insert("visitors", {
        sessionId: `${P}demo_session_${i}`,
        workspaceId,
        email: p.email,
        name: p.name,
        customAttributes: {
          plan: p.plan,
          company: p.company,
          signupDate: new Date(now - (i + 1) * 7 * DAY).toISOString(),
        },
        location: { city: p.city, country: p.country, countryCode: p.countryCode },
        device: { browser: p.browser, os: p.os, deviceType: "desktop" },
        firstSeenAt: now - (i + 1) * 7 * DAY,
        lastSeenAt: now - i * DAY,
        createdAt: now - (i + 1) * 7 * DAY,
      });
      await ctx.db.patch(vid, {
        readableId: formatReadableVisitorId(vid),
      });
      visitors.push(vid);
    }

    // ── Conversations + Messages ────────────────────────────────────
    const conversationData = [
      {
        visitorIdx: 0,
        status: "open" as const,
        msgs: [
          {
            sender: "visitor",
            content: "Hi! I'm having trouble setting up the API integration. Can you help?",
          },
          {
            sender: "bot",
            content:
              "Of course! I'd be happy to help with API integration. Could you tell me which endpoint you're working with?",
          },
          { sender: "visitor", content: "The webhooks endpoint — I keep getting 401 errors." },
        ],
      },
      {
        visitorIdx: 1,
        status: "open" as const,
        msgs: [
          { sender: "visitor", content: "Is there a way to export my analytics data as CSV?" },
          {
            sender: "bot",
            content:
              "Yes! You can export analytics from the Reports page. Click the export icon in the top right corner.",
          },
        ],
      },
      {
        visitorIdx: 2,
        status: "closed" as const,
        msgs: [
          {
            sender: "visitor",
            content: "We need to upgrade our plan to Enterprise. Who should I contact?",
          },
          {
            sender: "bot",
            content:
              "I'll connect you with our sales team right away. They typically respond within an hour.",
          },
          { sender: "visitor", content: "Great, thank you!" },
        ],
      },
      {
        visitorIdx: 3,
        status: "open" as const,
        msgs: [
          {
            sender: "visitor",
            content: "The tooltip builder is not loading on our staging environment.",
          },
        ],
      },
      {
        visitorIdx: 4,
        status: "snoozed" as const,
        msgs: [
          { sender: "visitor", content: "Can we customise the widget colours to match our brand?" },
          {
            sender: "bot",
            content:
              "Absolutely! Go to Settings → Messenger and update the primary colour. Changes apply instantly.",
          },
          { sender: "visitor", content: "Perfect, I'll try that after our deploy on Monday." },
        ],
      },
    ];

    const conversationIds: Id<"conversations">[] = [];
    for (const conv of conversationData) {
      const createdAt = now - (5 - conv.visitorIdx) * DAY;
      const cid = await ctx.db.insert("conversations", {
        workspaceId,
        visitorId: visitors[conv.visitorIdx],
        status: conv.status,
        createdAt,
        updatedAt: createdAt + conv.msgs.length * 60000,
        lastMessageAt: createdAt + conv.msgs.length * 60000,
        unreadByAgent: conv.status === "open" ? 1 : 0,
      });
      conversationIds.push(cid);

      for (let j = 0; j < conv.msgs.length; j++) {
        const m = conv.msgs[j];
        await ctx.db.insert("messages", {
          conversationId: cid,
          workspaceId,
          senderId:
            m.sender === "visitor" ? (visitors[conv.visitorIdx] as unknown as string) : "system",
          senderType: m.sender === "visitor" ? "visitor" : "bot",
          content: m.content,
          createdAt: createdAt + j * 60000,
        });
      }
    }

    // ── Tickets ──────────────────────────────────────────────────────
    const ticketData = [
      {
        visitorIdx: 0,
        subject: "API webhook returns 401 Unauthorized",
        priority: "high" as const,
        status: "in_progress" as const,
      },
      {
        visitorIdx: 1,
        subject: "CSV export missing date column",
        priority: "normal" as const,
        status: "submitted" as const,
      },
      {
        visitorIdx: 2,
        subject: "Enterprise plan upgrade request",
        priority: "normal" as const,
        status: "resolved" as const,
      },
      {
        visitorIdx: 3,
        subject: "Tooltip builder blank on staging",
        priority: "high" as const,
        status: "submitted" as const,
      },
      {
        visitorIdx: 4,
        subject: "Widget colour customisation help",
        priority: "low" as const,
        status: "waiting_on_customer" as const,
      },
      {
        visitorIdx: 5,
        subject: "SDK initialisation error on iOS 17",
        priority: "urgent" as const,
        status: "in_progress" as const,
      },
    ];

    for (let i = 0; i < ticketData.length; i++) {
      const t = ticketData[i];
      await ctx.db.insert("tickets", {
        workspaceId,
        visitorId: visitors[t.visitorIdx],
        subject: `${P}${t.subject}`,
        description: `Customer reported: ${t.subject}`,
        status: t.status,
        priority: t.priority,
        createdAt: now - (6 - i) * DAY,
        updatedAt: now - i * DAY,
        resolvedAt: t.status === "resolved" ? now - i * DAY : undefined,
      });
    }

    // ── Articles + Collections ───────────────────────────────────────
    const seededArticles: Array<{ id: Id<"articles">; title: string }> = [];
    const collections = [
      {
        name: "Getting Started",
        desc: "Everything you need to begin",
        articles: [
          {
            title: "Quick Start Guide",
            content:
              "# Quick Start Guide\n\nWelcome to Answel! Follow these steps to get started in under 5 minutes.\n\n## Step 1: Install the Widget\n\nAdd the JavaScript snippet to your website's `<head>` tag.\n\n## Step 2: Configure Your Messenger\n\nCustomise colours, welcome message, and team availability.\n\n## Step 3: Start Conversations\n\nYour visitors can now reach you through the widget!",
          },
          {
            title: "Installing the Widget",
            content:
              '# Installing the Widget\n\nThe answel widget can be installed on any website.\n\n## HTML Installation\n\n```html\n<script src="https://cdn.answel.com/widget.js"></script>\n```\n\n## React Installation\n\n```bash\nnpm install @answel/react\n```\n\nSee the SDK documentation for framework-specific guides.',
          },
          {
            title: "Setting Up Your Team",
            content:
              "# Setting Up Your Team\n\nInvite your team members and assign roles.\n\n## Roles\n\n- **Owner**: Full access\n- **Admin**: Manage settings and team\n- **Agent**: Handle conversations and tickets",
          },
        ],
      },
      {
        name: "Messaging & Inbox",
        desc: "Managing conversations and messages",
        articles: [
          {
            title: "Using the Inbox",
            content:
              "# Using the Inbox\n\nThe inbox is your central hub for all customer conversations.\n\n## Filtering Conversations\n\nUse the sidebar filters to view open, closed, or snoozed conversations.\n\n## Assigning Conversations\n\nClick the assignee dropdown to route conversations to specific agents.",
          },
          {
            title: "Outbound Messages",
            content:
              "# Outbound Messages\n\nSend targeted messages to your users based on behaviour and attributes.\n\n## Message Types\n\n- **Chat**: Appears as a chat bubble\n- **Post**: Rich content card\n- **Banner**: Top or bottom bar\n\n## Targeting\n\nUse audience rules to show messages to specific segments.",
          },
        ],
      },
      {
        name: "Help Center",
        desc: "Build a self-service knowledge base",
        articles: [
          {
            title: "Creating Articles",
            content:
              "# Creating Articles\n\nWrite help articles with our rich text editor.\n\n## Markdown Support\n\nArticles support full Markdown including code blocks, tables, and images.\n\n## Publishing\n\nSave as draft or publish immediately. Published articles appear in the widget.",
          },
          {
            title: "Organising Collections",
            content:
              "# Organising Collections\n\nGroup related articles into collections for easy browsing.\n\n## Collection Icons\n\nChoose an icon for each collection to make navigation intuitive.\n\n## Ordering\n\nDrag and drop to reorder collections and articles.",
          },
        ],
      },
    ];

    for (let ci = 0; ci < collections.length; ci++) {
      const c = collections[ci];
      const slug = `${P}${c.name.toLowerCase().replace(/\s+/g, "-")}`;
      const collectionId = await ctx.db.insert("collections", {
        workspaceId,
        name: `${P}${c.name}`,
        slug,
        description: c.desc,
        order: ci,
        createdAt: now - 30 * DAY,
        updatedAt: now,
      });

      for (let ai = 0; ai < c.articles.length; ai++) {
        const a = c.articles[ai];
        const articleId = await ctx.db.insert("articles", {
          workspaceId,
          collectionId,
          title: `${P}${a.title}`,
          slug: `${P}${a.title.toLowerCase().replace(/\s+/g, "-")}-${ci}-${ai}`,
          content: a.content,
          status: "published",
          order: ai,
          createdAt: now - 30 * DAY + ai * DAY,
          updatedAt: now,
          publishedAt: now - 30 * DAY + ai * DAY,
        });
        seededArticles.push({ id: articleId, title: a.title });
      }
    }

    // ── Snippets ─────────────────────────────────────────────────────
    const snippetData = [
      {
        name: "Greeting",
        shortcut: "hi",
        content: "Hi there! Thanks for reaching out. How can I help you today?",
      },
      {
        name: "Escalation",
        shortcut: "esc",
        content:
          "I'm going to loop in a specialist who can help with this. They'll follow up shortly.",
      },
      {
        name: "Follow Up",
        shortcut: "fu",
        content:
          "Just checking in — were you able to resolve the issue? Let me know if you need any further help.",
      },
      {
        name: "Closing",
        shortcut: "close",
        content: "Glad I could help! Feel free to reach out any time. Have a great day!",
      },
      {
        name: "Bug Report Ack",
        shortcut: "bug",
        content:
          "Thanks for reporting this. I've created a ticket and our engineering team will investigate. I'll keep you posted on progress.",
      },
    ];

    for (const s of snippetData) {
      await ctx.db.insert("snippets", {
        workspaceId,
        name: `${P}${s.name}`,
        shortcut: s.shortcut,
        content: s.content,
        createdAt: now - 14 * DAY,
        updatedAt: now,
      });
    }

    // ── Outbound Messages ────────────────────────────────────────────
    const outboundData = [
      {
        name: "Welcome Chat",
        type: "chat" as const,
        status: "active" as const,
        text: "Welcome! Let us know if you need help getting started.",
      },
      {
        name: "Feature Announcement",
        type: "post" as const,
        status: "active" as const,
        title: "New: AI-Powered Suggestions",
        body: "Our AI agent can now suggest help articles to your visitors automatically.",
      },
      {
        name: "Upgrade Banner",
        type: "banner" as const,
        status: "active" as const,
        text: "Unlock advanced analytics — upgrade to Pro today.",
      },
      {
        name: "Feedback Request",
        type: "chat" as const,
        status: "draft" as const,
        text: "We'd love to hear your feedback! How has your experience been so far?",
      },
    ];

    for (let i = 0; i < outboundData.length; i++) {
      const o = outboundData[i];
      const content: Record<string, unknown> = {};
      if (o.type === "chat") {
        content.text = o.text;
      } else if (o.type === "post") {
        content.title = o.title;
        content.body = o.body;
      } else {
        content.text = o.text;
        content.style = "floating";
        content.dismissible = true;
      }

      await ctx.db.insert("outboundMessages", {
        workspaceId,
        name: `${P}${o.name}`,
        type: o.type,
        content: content as any,
        status: o.status,
        triggers: { type: "immediate" },
        frequency: "once",
        priority: 100 - i * 10,
        createdAt: now - (10 - i) * DAY,
        updatedAt: now,
      });
    }

    // ── Tours ────────────────────────────────────────────────────────
    const tourData = [
      {
        name: "Product Walkthrough",
        status: "active" as const,
        targetPageUrl: undefined as string | undefined,
        steps: [
          {
            type: "post" as const,
            title: "Welcome to Answel!",
            content: "Let us show you around the key features.",
          },
          {
            type: "pointer" as const,
            title: "Your Inbox",
            content: "All customer conversations land here.",
            elementSelector: "[data-testid='nav-inbox']",
          },
          {
            type: "pointer" as const,
            title: "Knowledge Base",
            content: "Create help articles for self-service.",
            elementSelector: "[data-testid='nav-knowledge']",
          },
        ],
      },
      {
        name: "Widget Demo Tour",
        status: "active" as const,
        targetPageUrl: "*widget-demo*",
        steps: [
          {
            type: "post" as const,
            title: "Welcome to Answel!",
            content: "Let us give you a quick tour of our platform and show you the key features.",
          },
          {
            type: "pointer" as const,
            title: "Tour Target 1",
            content: "This is the first interactive element you can explore.",
            elementSelector: "#tour-target-1",
          },
          {
            type: "pointer" as const,
            title: "Tour Target 2",
            content: "Here's another feature worth checking out.",
            elementSelector: "#tour-target-2",
          },
          {
            type: "pointer" as const,
            title: "Tour Target 3",
            content: "And one more thing to discover!",
            elementSelector: "#tour-target-3",
          },
        ],
      },
      {
        name: "Inbox Tour",
        status: "active" as const,
        targetPageUrl: undefined as string | undefined,
        steps: [
          {
            type: "post" as const,
            title: "Master Your Inbox",
            content: "Learn how to manage conversations efficiently.",
          },
          {
            type: "pointer" as const,
            title: "Filters",
            content: "Filter by status, assignee, or channel.",
            elementSelector: "[data-testid='inbox-filters']",
          },
        ],
      },
      {
        name: "Settings Tour",
        status: "draft" as const,
        targetPageUrl: undefined as string | undefined,
        steps: [
          {
            type: "post" as const,
            title: "Customise Your Workspace",
            content: "Adjust settings to match your workflow.",
          },
        ],
      },
    ];

    for (let i = 0; i < tourData.length; i++) {
      const t = tourData[i];
      const tourId = await ctx.db.insert("tours", {
        workspaceId,
        name: `${P}${t.name}`,
        description: `Demo tour: ${t.name}`,
        status: t.status,
        targetingRules: t.targetPageUrl ? { pageUrl: t.targetPageUrl } : undefined,
        displayMode: "first_time_only",
        priority: 100 - i * 10,
        createdAt: now - 20 * DAY,
        updatedAt: now,
      });

      for (let si = 0; si < t.steps.length; si++) {
        const s = t.steps[si];
        await ctx.db.insert("tourSteps", {
          workspaceId: args.workspaceId,
          tourId,
          type: s.type,
          order: si,
          title: s.title,
          content: s.content,
          elementSelector: "elementSelector" in s ? s.elementSelector : undefined,
          position: "auto",
          advanceOn: "click",
          createdAt: now - 20 * DAY,
          updatedAt: now,
        });
      }
    }

    // ── Surveys ──────────────────────────────────────────────────────
    const surveyData = [
      {
        name: "NPS Survey",
        format: "small" as const,
        status: "active" as const,
        qType: "nps" as const,
        qTitle: "How likely are you to recommend answel?",
      },
      {
        name: "Feature Satisfaction",
        format: "large" as const,
        status: "active" as const,
        qType: "star_rating" as const,
        qTitle: "How would you rate our product tours feature?",
      },
      {
        name: "Onboarding Feedback",
        format: "small" as const,
        status: "draft" as const,
        qType: "multiple_choice" as const,
        qTitle: "How did you hear about us?",
      },
    ];

    for (const s of surveyData) {
      await ctx.db.insert("surveys", {
        workspaceId,
        name: `${P}${s.name}`,
        description: `Demo survey: ${s.name}`,
        format: s.format,
        status: s.status,
        questions: [
          {
            id: `q_demo_${s.name.toLowerCase().replace(/\s+/g, "_")}`,
            type: s.qType as
              | "nps"
              | "numeric_scale"
              | "star_rating"
              | "emoji_rating"
              | "dropdown"
              | "short_text"
              | "long_text"
              | "multiple_choice",
            title: s.qTitle,
            required: true,
            ...(s.qType === "multiple_choice"
              ? {
                  options: {
                    choices: [
                      "Google Search",
                      "Friend or Colleague",
                      "Social Media",
                      "Blog Post",
                      "Other",
                    ],
                  },
                }
              : {}),
          },
        ],
        introStep:
          s.format === "large"
            ? {
                title: s.name,
                description: "Help us improve by sharing your feedback",
                buttonText: "Start",
              }
            : undefined,
        thankYouStep: { title: "Thank you!", description: "Your feedback helps us improve." },
        triggers: { type: "immediate" },
        frequency: "once",
        createdAt: now - 15 * DAY,
        updatedAt: now,
      });
    }

    // ── Checklists ───────────────────────────────────────────────────
    await ctx.db.insert("checklists", {
      workspaceId,
      name: `${P}Onboarding Checklist`,
      description: "Get started with answel in 5 easy steps",
      tasks: [
        {
          id: "task_1",
          title: "Install the widget",
          description: "Add the snippet to your site",
          completionType: "manual",
        },
        {
          id: "task_2",
          title: "Customise your messenger",
          description: "Set brand colours and welcome message",
          completionType: "manual",
        },
        {
          id: "task_3",
          title: "Create your first article",
          description: "Write a help article for your users",
          completionType: "manual",
        },
        {
          id: "task_4",
          title: "Invite a teammate",
          description: "Add a colleague to your workspace",
          completionType: "manual",
        },
        {
          id: "task_5",
          title: "Send your first message",
          description: "Create an outbound message",
          completionType: "manual",
        },
      ],
      status: "active",
      createdAt: now - 14 * DAY,
      updatedAt: now,
    });

    await ctx.db.insert("checklists", {
      workspaceId,
      name: `${P}Advanced Setup`,
      description: "Unlock the full power of answel",
      tasks: [
        {
          id: "task_a1",
          title: "Set up audience segments",
          description: "Target users by attributes",
          completionType: "manual",
        },
        {
          id: "task_a2",
          title: "Create a product tour",
          description: "Guide users through features",
          completionType: "manual",
        },
        {
          id: "task_a3",
          title: "Configure AI agent",
          description: "Enable AI-powered responses",
          completionType: "manual",
        },
      ],
      status: "draft",
      createdAt: now - 7 * DAY,
      updatedAt: now,
    });

    // ── Tooltips ─────────────────────────────────────────────────────
    const tooltipData = [
      {
        name: "Inbox Filter Tip",
        selector: "[data-testid='inbox-filters']",
        content: "Use filters to quickly find conversations by status or assignee.",
        trigger: "hover" as const,
      },
      {
        name: "New Article Tip",
        selector: "[data-testid='new-article-btn']",
        content: "Click here to create a new help article for your knowledge base.",
        trigger: "hover" as const,
      },
      {
        name: "Export Data Tip",
        selector: "[data-testid='export-btn']",
        content: "Export your data as CSV or JSON for reporting.",
        trigger: "click" as const,
      },
    ];

    for (const t of tooltipData) {
      await ctx.db.insert("tooltips", {
        workspaceId,
        name: `${P}${t.name}`,
        elementSelector: t.selector,
        content: t.content,
        triggerType: t.trigger,
        createdAt: now - 10 * DAY,
        updatedAt: now,
      });
    }

    // ── Segments ─────────────────────────────────────────────────────
    const segmentData = [
      {
        name: "Active Users",
        desc: "Users seen in the last 7 days",
        rules: {
          type: "group" as const,
          operator: "and" as const,
          conditions: [
            {
              type: "condition" as const,
              property: { source: "system" as const, key: "lastSeenAt" },
              operator: "greater_than" as const,
              value: now - 7 * DAY,
            },
          ],
        },
      },
      {
        name: "Pro Plan Users",
        desc: "Users on the Pro plan",
        rules: {
          type: "group" as const,
          operator: "and" as const,
          conditions: [
            {
              type: "condition" as const,
              property: { source: "custom" as const, key: "plan" },
              operator: "equals" as const,
              value: "pro",
            },
          ],
        },
      },
      {
        name: "Enterprise Leads",
        desc: "Enterprise plan users",
        rules: {
          type: "group" as const,
          operator: "and" as const,
          conditions: [
            {
              type: "condition" as const,
              property: { source: "custom" as const, key: "plan" },
              operator: "equals" as const,
              value: "enterprise",
            },
          ],
        },
      },
    ];

    for (const s of segmentData) {
      await ctx.db.insert("segments", {
        workspaceId,
        name: `${P}${s.name}`,
        description: s.desc,
        audienceRules: s.rules,
        createdAt: now - 14 * DAY,
        updatedAt: now,
      });
    }

    // ── Email Campaigns ──────────────────────────────────────────────
    const campaignData = [
      {
        name: "Welcome Email",
        subject: "Welcome to Answel!",
        status: "sent" as const,
        content: "<h1>Welcome!</h1><p>Thanks for signing up. Here's how to get started...</p>",
        stats: {
          pending: 0,
          sent: 1240,
          delivered: 1210,
          opened: 845,
          clicked: 320,
          bounced: 12,
          unsubscribed: 3,
        },
      },
      {
        name: "Feature Update",
        subject: "New: AI Agent is here",
        status: "sent" as const,
        content: "<h1>AI Agent</h1><p>Your visitors can now get instant answers powered by AI.</p>",
        stats: {
          pending: 0,
          sent: 980,
          delivered: 965,
          opened: 612,
          clicked: 198,
          bounced: 5,
          unsubscribed: 1,
        },
      },
      {
        name: "Re-engagement",
        subject: "We miss you!",
        status: "draft" as const,
        content: "<h1>Come back!</h1><p>It's been a while. See what's new...</p>",
        stats: undefined,
      },
    ];

    for (const c of campaignData) {
      await ctx.db.insert("emailCampaigns", {
        workspaceId,
        name: `${P}${c.name}`,
        subject: c.subject,
        content: c.content,
        status: c.status,
        stats: c.stats,
        sentAt: c.status === "sent" ? now - 3 * DAY : undefined,
        createdAt: now - 10 * DAY,
        updatedAt: now,
      });
    }

    // ── Messenger Settings ───────────────────────────────────────────
    const existingSettings = await ctx.db
      .query("messengerSettings")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .first();

    if (existingSettings) {
      await ctx.db.patch(existingSettings._id, {
        primaryColor: "#0a0a0a",
        backgroundColor: "#0a0a0a",
        welcomeMessage: "Hi there! How can we help you today?",
        launcherPosition: "right",
        updatedAt: now,
      });
    } else {
      await ctx.db.insert("messengerSettings", {
        workspaceId,
        primaryColor: "#0a0a0a",
        backgroundColor: "#0a0a0a",
        themeMode: "light",
        launcherPosition: "right",
        launcherSideSpacing: 20,
        launcherBottomSpacing: 20,
        showLauncher: true,
        welcomeMessage: "Hi there! How can we help you today?",
        showTeammateAvatars: true,
        supportedLanguages: ["en"],
        defaultLanguage: "en",
        mobileEnabled: true,
        createdAt: now,
        updatedAt: now,
      });
    }

    // ── AI Agent Settings ────────────────────────────────────────────
    const existingAI = await ctx.db
      .query("aiAgentSettings")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .first();

    if (!existingAI) {
      await ctx.db.insert("aiAgentSettings", {
        workspaceId,
        enabled: true,
        knowledgeSources: ["articles"],
        confidenceThreshold: 0.7,
        personality: "helpful and friendly",
        handoffMessage: "Let me connect you with a human agent.",
        model: "anthropic/claude-haiku-5-5",
        suggestionsEnabled: true,
        createdAt: now,
        updatedAt: now,
      });
    }

    const activity = await seedDemoActivity(ctx, {
      workspaceId,
      now,
      visitors,
      articles: seededArticles,
    });

    return {
      visitors: visitors.length,
      conversations: conversationIds.length,
      tickets: ticketData.length,
      articles: collections.reduce((sum, c) => sum + c.articles.length, 0),
      collections: collections.length,
      snippets: snippetData.length,
      outboundMessages: outboundData.length,
      tours: tourData.length,
      surveys: surveyData.length,
      checklists: 2,
      tooltips: tooltipData.length,
      segments: segmentData.length,
      emailCampaigns: campaignData.length,
      ...activity,
    };
  },
});

/**
 * Gets the count of tours for a workspace. Used for testing.
 */

function stripPrefix(value: string): string {
  return value.startsWith(E2E_TEST_PREFIX) ? value.slice(E2E_TEST_PREFIX.length) : value;
}

const polishDemoWorkspace = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    aiRepliesCount: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    requireTestDataEnabled();
    const { workspaceId } = args;
    let renamed = 0;

    const collections = await ctx.db
      .query("collections")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .collect();
    for (const row of collections) {
      if (row.name.startsWith(E2E_TEST_PREFIX) || row.slug.startsWith(E2E_TEST_PREFIX)) {
        await ctx.db.patch(row._id, {
          name: stripPrefix(row.name),
          slug: stripPrefix(row.slug),
        });
        renamed++;
      }
    }

    const articles = await ctx.db
      .query("articles")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .collect();
    for (const row of articles) {
      if (row.title.startsWith(E2E_TEST_PREFIX) || row.slug.startsWith(E2E_TEST_PREFIX)) {
        await ctx.db.patch(row._id, {
          title: stripPrefix(row.title),
          slug: stripPrefix(row.slug),
        });
        renamed++;
      }
    }

    const namedTables = [
      "snippets",
      "outboundMessages",
      "tours",
      "surveys",
      "checklists",
      "tooltips",
      "segments",
      "emailCampaigns",
    ] as const;

    for (const table of namedTables) {
      const rows = await ctx.db
        .query(table)
        .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
        .collect();
      for (const row of rows) {
        if ("name" in row && typeof row.name === "string" && row.name.startsWith(E2E_TEST_PREFIX)) {
          await ctx.db.patch(row._id, { name: stripPrefix(row.name) });
          renamed++;
        }
      }
    }

    const messenger = await ctx.db
      .query("messengerSettings")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .first();
    if (
      messenger &&
      (messenger.primaryColor === "#792cd4" || messenger.backgroundColor === "#792cd4")
    ) {
      await ctx.db.patch(messenger._id, {
        primaryColor: "#0a0a0a",
        backgroundColor: "#0a0a0a",
        updatedAt: Date.now(),
      });
    }

    if (args.aiRepliesCount !== undefined) {
      const now = Date.now();
      const subscription = await ctx.db
        .query("workspaceSubscriptions")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
        .first();
      const last = await ctx.db
        .query("aiUsagePeriods")
        .withIndex("by_workspace_and_period_start", (q) => q.eq("workspaceId", workspaceId))
        .order("desc")
        .first();
      const window = currentWindow(last, usageAnchor(subscription), now);
      if (last && last.periodStart === window.periodStart) {
        await ctx.db.patch(last._id, { responses: args.aiRepliesCount, updatedAt: now });
      } else {
        await ctx.db.insert("aiUsagePeriods", {
          workspaceId,
          ...window,
          responses: args.aiRepliesCount,
          updatedAt: now,
        });
      }
    }

    return { renamed };
  },
});

export const demoWorkspaceMutations: Record<string, ReturnType<typeof internalMutation>> = {
  seedDemoData,
  polishDemoWorkspace,
} as const;
