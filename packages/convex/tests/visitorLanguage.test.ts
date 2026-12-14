import { beforeEach, describe, expect, it } from "vitest";
import { convexTest } from "convex-test";
import { makeFunctionReference } from "convex/server";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";

const modules = import.meta.glob("../convex/**/*.ts");

type TestConvex = ReturnType<typeof convexTest>;
let t: TestConvex;

const SET_LANGUAGE = makeFunctionReference<
  "mutation",
  { visitorId: Id<"visitors">; sessionToken?: string; language: string },
  null
>("visitors:setLanguage");

beforeEach(() => {
  t = convexTest(schema, modules);
});

async function seedVisitor(token: string) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: now });
    const visitorId = await ctx.db.insert("visitors", {
      sessionId: `session-${token}`,
      workspaceId,
      createdAt: now,
    });
    await ctx.db.insert("widgetSessions", {
      token,
      visitorId,
      workspaceId,
      identityVerified: false,
      expiresAt: now + 60_000,
      createdAt: now,
    });
    return { workspaceId, visitorId };
  });
}

async function readLanguage(visitorId: Id<"visitors">) {
  return await t.run(async (ctx) => (await ctx.db.get(visitorId))?.language ?? null);
}

describe("visitors:setLanguage", () => {
  it("stores the widget language on the visitor", async () => {
    const { visitorId } = await seedVisitor("wst_lang_a");

    await t.mutation(SET_LANGUAGE, { visitorId, sessionToken: "wst_lang_a", language: "fr" });
    expect(await readLanguage(visitorId)).toBe("fr");

    await t.mutation(SET_LANGUAGE, { visitorId, sessionToken: "wst_lang_a", language: "de" });
    expect(await readLanguage(visitorId)).toBe("de");
  });

  it("rejects a language the widget does not speak", async () => {
    const { visitorId } = await seedVisitor("wst_lang_b");

    for (const language of ["it", "fr-FR", "FR", ""]) {
      await expect(
        t.mutation(SET_LANGUAGE, { visitorId, sessionToken: "wst_lang_b", language })
      ).rejects.toThrow();
    }
    expect(await readLanguage(visitorId)).toBeNull();
  });

  it("refuses to change another visitor", async () => {
    const { visitorId: target } = await seedVisitor("wst_lang_c");
    await seedVisitor("wst_lang_d");

    await expect(
      t.mutation(SET_LANGUAGE, { visitorId: target, sessionToken: "wst_lang_d", language: "es" })
    ).rejects.toThrow();
    await expect(t.mutation(SET_LANGUAGE, { visitorId: target, language: "es" })).rejects.toThrow();
    expect(await readLanguage(target)).toBeNull();
  });
});
