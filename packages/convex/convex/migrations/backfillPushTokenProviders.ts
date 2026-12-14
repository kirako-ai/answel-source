import { internalMutation } from "../_generated/server";
import { v } from "convex/values";
import { inferPushProvider } from "../lib/pushProviders";

// Sets the explicit `provider` ("expo", "fcm", "apns") on existing push tokens stored before
// #311. Expo tokens are recognized by their `ExponentPushToken[...]` / `ExpoPushToken[...]`
// prefix; other tokens take "apns" on iOS and "fcm" on Android.
// Run until it reports "complete":
//   npx convex run migrations/backfillPushTokenProviders:migrate

export const migrate = internalMutation({
  args: {
    batchSize: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const batchSize = Math.max(1, Math.min(args.batchSize ?? 200, 1000));
    let visitorTokensProcessed = 0;
    let userTokensProcessed = 0;
    let processed = 0;
    let remaining = 0;

    for await (const token of ctx.db.query("visitorPushTokens")) {
      if (token.provider !== undefined) {
        continue;
      }
      if (processed >= batchSize) {
        remaining += 1;
        continue;
      }
      await ctx.db.patch(token._id, {
        provider: inferPushProvider(token.token, token.platform),
      });
      visitorTokensProcessed += 1;
      processed += 1;
    }

    for await (const token of ctx.db.query("pushTokens")) {
      if (token.provider !== undefined) {
        continue;
      }
      if (processed >= batchSize) {
        remaining += 1;
        continue;
      }
      await ctx.db.patch(token._id, {
        provider: inferPushProvider(token.token, token.platform),
      });
      userTokensProcessed += 1;
      processed += 1;
    }

    return {
      status: remaining > 0 ? ("in_progress" as const) : ("complete" as const),
      message: `Processed ${processed} push tokens (${visitorTokensProcessed} visitor, ${userTokensProcessed} user), ${remaining} remaining`,
      processed,
      visitorTokensProcessed,
      userTokensProcessed,
      remaining,
    };
  },
});
