import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeFunctionReference } from "convex/server";
import { api, internal } from "../convex/_generated/api";
import type { Doc, Id } from "../convex/_generated/dataModel";
import type { DuplicateContactSummary } from "../convex/visitors/directoryQueries";
import type { MergeVisitorsResult } from "../convex/visitors/mutations";
import { addMember, newTestConvex, seedWorkspace, type Member, type TestConvex } from "./helpers/publicApi";

type BootResult = { visitor: Doc<"visitors">; sessionToken: string; expiresAt: number };

const BOOT = makeFunctionReference<
  "mutation",
  {
    workspaceId: Id<"workspaces">;
    sessionId: string;
    email?: string;
    name?: string;
    externalUserId?: string;
    userHash?: string;
  },
  BootResult
>("widgetSessions:boot");

const FIND_DUPLICATES_BY_EMAIL = makeFunctionReference<
  "query",
  { workspaceId: Id<"workspaces">; visitorId: Id<"visitors"> },
  DuplicateContactSummary[]
>("visitors:findDuplicatesByEmail");

const MERGE_VISITORS = makeFunctionReference<
  "mutation",
  {
    workspaceId: Id<"workspaces">;
    sourceVisitorId: Id<"visitors">;
    targetVisitorId: Id<"visitors">;
  },
  MergeVisitorsResult
>("visitors:merge");

const SECRET = "duplicate-merge-identity-secret";

let t: TestConvex;

function as(member: Member) {
  return t.withIdentity({ subject: `${member.userId}|${member.sessionId}` });
}

async function receiveInboundEmail(
  workspaceId: Id<"workspaces">,
  from: string,
  messageId: string,
  subject = "Support question"
) {
  const result = await t.mutation(internal.emailChannel.processInboundEmail, {
    workspaceId,
    from,
    to: ["support@inbound.test"],
    subject,
    textBody: "Hello from email",
    messageId,
  });
  const conversation = await t.run(async (ctx) => ctx.db.get(result.conversationId));
  return { conversationId: result.conversationId, visitorId: conversation!.visitorId! };
}

beforeEach(() => {
  vi.useFakeTimers();
  t = newTestConvex();
});

afterEach(async () => {
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  vi.useRealTimers();
});

describe("visitors:findDuplicatesByEmail (#425)", () => {
  it("lists other contacts sharing the same e-mail in the workspace, case-insensitively", async () => {
    const acme = await seedWorkspace(t, "Acme");
    const other = await seedWorkspace(t, "Other");
    const agent = await addMember(t, acme.workspaceId, "agent", "Acme Agent");

    await t.run(async (ctx) =>
      ctx.db.patch(acme.workspaceId, {
        identityVerificationEnabled: true,
        identityVerificationMode: "optional",
        identitySecret: SECRET,
      })
    );

    const widgetBoot = await t.mutation(BOOT, {
      workspaceId: acme.workspaceId,
      sessionId: "widget-session-ada",
      email: "Ada.Lovelace@Example.TEST",
      name: "Ada Lovelace",
      externalUserId: "user-ada",
      userHash: createHmac("sha256", SECRET).update("user-ada").digest("hex"),
    });

    const inbound = await receiveInboundEmail(
      acme.workspaceId,
      "Ada <ada.lovelace@example.test>",
      "<msg-1@example.test>"
    );

    // Same email in another workspace must not appear
    await receiveInboundEmail(
      other.workspaceId,
      "Ada <ada.lovelace@example.test>",
      "<msg-other-ws@example.test>"
    );

    // Different email in same workspace must not appear
    await receiveInboundEmail(
      acme.workspaceId,
      "Grace <grace@example.test>",
      "<msg-grace@example.test>"
    );

    // From the widget contact, the inbound email contact is returned
    const duplicatesFromWidget = await as(agent).query(FIND_DUPLICATES_BY_EMAIL, {
      workspaceId: acme.workspaceId,
      visitorId: widgetBoot.visitor._id,
    });
    expect(duplicatesFromWidget).toHaveLength(1);
    expect(duplicatesFromWidget[0]).toMatchObject({
      _id: inbound.visitorId,
      email: "ada.lovelace@example.test",
      hasTrustedEmail: true,
    });
    expect(duplicatesFromWidget[0]!.readableId).toBeTruthy();

    // From the inbound email contact, the widget contact (mixed case) is returned
    const duplicatesFromEmail = await as(agent).query(FIND_DUPLICATES_BY_EMAIL, {
      workspaceId: acme.workspaceId,
      visitorId: inbound.visitorId,
    });
    expect(duplicatesFromEmail).toHaveLength(1);
    expect(duplicatesFromEmail[0]).toMatchObject({
      _id: widgetBoot.visitor._id,
      name: "Ada Lovelace",
      email: "Ada.Lovelace@Example.TEST",
      externalUserId: "user-ada",
      identityVerified: true,
      hasTrustedEmail: false,
    });
  });

  it("refuses unauthenticated callers and non-members", async () => {
    const acme = await seedWorkspace(t, "Acme");
    const other = await seedWorkspace(t, "Other");
    const inbound = await receiveInboundEmail(
      acme.workspaceId,
      "ada@example.test",
      "<msg-auth@example.test>"
    );

    await expect(
      t.query(FIND_DUPLICATES_BY_EMAIL, {
        workspaceId: acme.workspaceId,
        visitorId: inbound.visitorId,
      })
    ).rejects.toThrow(/Not authenticated/);

    await expect(
      as(other.admin).query(FIND_DUPLICATES_BY_EMAIL, {
        workspaceId: acme.workspaceId,
        visitorId: inbound.visitorId,
      })
    ).rejects.toThrow(/Not a member/);
  });
});

describe("visitors:merge (#425)", () => {
  it("merges an inbound e-mail contact into a verified widget contact, moving conversations, tickets, events, preserving verified identity and trusted e-mail, and logging audit", async () => {
    const acme = await seedWorkspace(t, "Acme");
    await t.run(async (ctx) =>
      ctx.db.patch(acme.workspaceId, {
        identityVerificationEnabled: true,
        identityVerificationMode: "optional",
        identitySecret: SECRET,
      })
    );

    const widgetBoot = await t.mutation(BOOT, {
      workspaceId: acme.workspaceId,
      sessionId: "widget-session-merge-target",
      email: "Ada@Example.TEST",
      name: "Ada Lovelace",
      externalUserId: "user-ada-1",
      userHash: createHmac("sha256", SECRET).update("user-ada-1").digest("hex"),
    });
    const targetId = widgetBoot.visitor._id;

    const inbound = await receiveInboundEmail(
      acme.workspaceId,
      "Ada <ada@example.test>",
      "<msg-merge-1@example.test>"
    );
    const sourceId = inbound.visitorId;

    const { ticketId, eventId } = await t.run(async (ctx) => {
      const now = Date.now();
      await ctx.db.patch(sourceId, {
        customAttributes: { plan: "pro", sourceOnly: "yes" },
      });
      await ctx.db.patch(targetId, {
        customAttributes: { plan: "enterprise" },
      });
      const tId = await ctx.db.insert("tickets", {
        workspaceId: acme.workspaceId,
        visitorId: sourceId,
        subject: "Billing question",
        status: "submitted",
        priority: "normal",
        createdAt: now,
        updatedAt: now,
      });
      const eId = await ctx.db.insert("events", {
        workspaceId: acme.workspaceId,
        visitorId: sourceId,
        name: "email_opened",
        eventType: "manual",
        timestamp: now,
      });
      return { ticketId: tId, eventId: eId };
    });

    const result = await as(acme.admin).mutation(MERGE_VISITORS, {
      workspaceId: acme.workspaceId,
      sourceVisitorId: sourceId,
      targetVisitorId: targetId,
    });

    expect(result).toMatchObject({
      targetVisitorId: targetId,
      sourceVisitorId: sourceId,
      reassignedConversations: 1,
      reassignedTickets: 1,
      reassignedEvents: 1,
    });

    // Source is deleted
    const deletedSource = await t.run(async (ctx) => ctx.db.get(sourceId));
    expect(deletedSource).toBeNull();

    // Target keeps verified identity & target data, gains trusted normalized email & missing custom attributes
    const mergedTarget = await t.run(async (ctx) => ctx.db.get(targetId));
    expect(mergedTarget).toMatchObject({
      name: "Ada Lovelace",
      email: "ada@example.test",
      externalUserId: "user-ada-1",
      identityVerified: true,
      emailProvenance: { email: "ada@example.test", source: "email" },
      customAttributes: { plan: "enterprise", sourceOnly: "yes" },
    });

    // Conversation, ticket, and event moved to target
    const [movedConversation, movedTicket, movedEvent] = await t.run(async (ctx) =>
      Promise.all([
        ctx.db.get(inbound.conversationId),
        ctx.db.get(ticketId),
        ctx.db.get(eventId),
      ])
    );
    expect(movedConversation?.visitorId).toBe(targetId);
    expect(movedTicket?.visitorId).toBe(targetId);
    expect(movedEvent?.visitorId).toBe(targetId);

    // Subsequent inbound e-mail now attaches to the merged contact directly (trusted provenance)
    const followUp = await receiveInboundEmail(
      acme.workspaceId,
      "Ada <ada@example.test>",
      "<msg-merge-2@example.test>",
      "Second question"
    );
    expect(followUp.visitorId).toBe(targetId);

    // No remaining duplicates
    const remainingDuplicates = await as(acme.admin).query(FIND_DUPLICATES_BY_EMAIL, {
      workspaceId: acme.workspaceId,
      visitorId: targetId,
    });
    expect(remainingDuplicates).toEqual([]);

    // Audit log recorded with actorType="user", actorId=admin, reason="manual"
    const auditLogs = await t.run(async (ctx) =>
      ctx.db
        .query("auditLogs")
        .withIndex("by_workspace_timestamp", (q) =>
          q.eq("workspaceId", acme.workspaceId).gte("timestamp", 0)
        )
        .collect()
    );
    const mergeLog = auditLogs.find((log) => log.action === "visitor.merged");
    expect(mergeLog).toBeDefined();
    expect(mergeLog?.actorType).toBe("user");
    expect(mergeLog?.actorId).toBe(acme.admin.userId);
    expect(mergeLog?.resourceId).toBe(targetId);
    expect(mergeLog?.metadata).toMatchObject({
      sourceVisitorId: sourceId,
      targetVisitorId: targetId,
      reason: "manual",
      reassignedConversations: 1,
      reassignedTickets: 1,
      reassignedEvents: 1,
    });

    // Visible via getMergeHistory
    const history = await as(acme.admin).query(api.visitors.getMergeHistory, {
      workspaceId: acme.workspaceId,
      visitorId: targetId,
    });
    expect(history.status).toBe("ok");
    if (history.status === "ok") {
      expect(history.entries).toHaveLength(1);
      expect(history.entries[0]?.reason).toBe("manual");
      expect(history.entries[0]?.sourceVisitorId).toBe(sourceId);
    }
  });

  it("preserves verified identity and fills missing name when merging widget contact into e-mail contact", async () => {
    const acme = await seedWorkspace(t, "Acme");
    await t.run(async (ctx) =>
      ctx.db.patch(acme.workspaceId, {
        identityVerificationEnabled: true,
        identityVerificationMode: "optional",
        identitySecret: SECRET,
      })
    );

    const inbound = await receiveInboundEmail(
      acme.workspaceId,
      "ada@example.test",
      "<msg-dir2@example.test>"
    );
    const widgetBoot = await t.mutation(BOOT, {
      workspaceId: acme.workspaceId,
      sessionId: "widget-session-dir2",
      email: "ada@example.test",
      name: "Ada from Widget",
      externalUserId: "user-ada-2",
      userHash: createHmac("sha256", SECRET).update("user-ada-2").digest("hex"),
    });

    await as(acme.owner).mutation(MERGE_VISITORS, {
      workspaceId: acme.workspaceId,
      sourceVisitorId: widgetBoot.visitor._id,
      targetVisitorId: inbound.visitorId,
    });

    const targetAfter = await t.run(async (ctx) => ctx.db.get(inbound.visitorId));
    expect(targetAfter).toMatchObject({
      name: "Ada from Widget",
      email: "ada@example.test",
      externalUserId: "user-ada-2",
      identityVerified: true,
      emailProvenance: { email: "ada@example.test", source: "email" },
    });
  });

  it("does not fabricate trusted e-mail provenance when neither contact had a trusted e-mail", async () => {
    const acme = await seedWorkspace(t, "Acme");
    const first = await t.mutation(BOOT, {
      workspaceId: acme.workspaceId,
      sessionId: "widget-untrusted-1",
      email: "bob@example.test",
    });
    const second = await t.mutation(BOOT, {
      workspaceId: acme.workspaceId,
      sessionId: "widget-untrusted-2",
      email: "bob@example.test",
      name: "Bob",
    });

    await as(acme.admin).mutation(MERGE_VISITORS, {
      workspaceId: acme.workspaceId,
      sourceVisitorId: second.visitor._id,
      targetVisitorId: first.visitor._id,
    });

    const merged = await t.run(async (ctx) => ctx.db.get(first.visitor._id));
    expect(merged?.name).toBe("Bob");
    expect(merged?.emailProvenance).toBeUndefined();
  });

  it("refuses merge across workspaces", async () => {
    const acme = await seedWorkspace(t, "Acme");
    const other = await seedWorkspace(t, "Other");

    const acmeContact = await receiveInboundEmail(
      acme.workspaceId,
      "same@example.test",
      "<msg-ws1@example.test>"
    );
    const otherContact = await receiveInboundEmail(
      other.workspaceId,
      "same@example.test",
      "<msg-ws2@example.test>"
    );

    await expect(
      as(acme.admin).mutation(MERGE_VISITORS, {
        workspaceId: acme.workspaceId,
        sourceVisitorId: otherContact.visitorId,
        targetVisitorId: acmeContact.visitorId,
      })
    ).rejects.toThrow(/Permission denied/);

    await expect(
      as(acme.admin).mutation(MERGE_VISITORS, {
        workspaceId: acme.workspaceId,
        sourceVisitorId: acmeContact.visitorId,
        targetVisitorId: otherContact.visitorId,
      })
    ).rejects.toThrow(/Permission denied/);
  });

  it("refuses merge when e-mails differ or when merging a contact into itself", async () => {
    const acme = await seedWorkspace(t, "Acme");
    const alice = await receiveInboundEmail(
      acme.workspaceId,
      "alice@example.test",
      "<msg-alice@example.test>"
    );
    const bob = await receiveInboundEmail(
      acme.workspaceId,
      "bob@example.test",
      "<msg-bob@example.test>"
    );

    await expect(
      as(acme.admin).mutation(MERGE_VISITORS, {
        workspaceId: acme.workspaceId,
        sourceVisitorId: bob.visitorId,
        targetVisitorId: alice.visitorId,
      })
    ).rejects.toThrow(/same email/i);

    await expect(
      as(acme.admin).mutation(MERGE_VISITORS, {
        workspaceId: acme.workspaceId,
        sourceVisitorId: alice.visitorId,
        targetVisitorId: alice.visitorId,
      })
    ).rejects.toThrow(/into itself/i);
  });

  it("refuses merge without data.delete permission (agent, viewer, non-member, unauthenticated)", async () => {
    const acme = await seedWorkspace(t, "Acme");
    const other = await seedWorkspace(t, "Other");
    const agent = await addMember(t, acme.workspaceId, "agent", "Acme Agent");
    const viewer = await addMember(t, acme.workspaceId, "viewer", "Acme Viewer");

    const widgetContact = await t.mutation(BOOT, {
      workspaceId: acme.workspaceId,
      sessionId: "widget-perm-check",
      email: "perm@example.test",
    });
    const emailContact = await receiveInboundEmail(
      acme.workspaceId,
      "perm@example.test",
      "<msg-perm@example.test>"
    );

    for (const actor of [agent, viewer]) {
      await expect(
        as(actor).mutation(MERGE_VISITORS, {
          workspaceId: acme.workspaceId,
          sourceVisitorId: emailContact.visitorId,
          targetVisitorId: widgetContact.visitor._id,
        })
      ).rejects.toThrow(/Permission denied/);
    }

    await expect(
      as(other.admin).mutation(MERGE_VISITORS, {
        workspaceId: acme.workspaceId,
        sourceVisitorId: emailContact.visitorId,
        targetVisitorId: widgetContact.visitor._id,
      })
    ).rejects.toThrow(/Not a member/);

    await expect(
      t.mutation(MERGE_VISITORS, {
        workspaceId: acme.workspaceId,
        sourceVisitorId: emailContact.visitorId,
        targetVisitorId: widgetContact.visitor._id,
      })
    ).rejects.toThrow(/Not authenticated/);
  });
});
