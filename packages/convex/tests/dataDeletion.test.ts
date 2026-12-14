import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { WORKSPACE_EXPORT_TABLES } from "../convex/privacy";

/**
 * Deletion of a visitor and of a workspace (#60). Every table of the schema gets one generated
 * document per "universe" (a workspace with one member and one visitor), each id field pointing
 * into the same universe. After a deletion, no document may still reference what was deleted,
 * in any table, and the stored files are gone.
 */

const modules = import.meta.glob("../convex/**/*.ts");

type FieldType =
  | { type: "string" | "number" | "boolean" | "null" | "bigint" | "bytes" | "any" }
  | { type: "literal"; value: string | number | boolean }
  | { type: "id"; tableName: string }
  | { type: "array"; value: FieldType }
  | { type: "record"; keys: FieldType; values: { fieldType: FieldType } }
  | { type: "object"; value: Record<string, { fieldType: FieldType; optional: boolean }> }
  | { type: "union"; value: FieldType[] };

// Kept on purpose when a workspace is deleted: accounting records and the deletion log
const KEPT_TABLES = new Set([
  "workspaceSubscriptions",
  "aiReplyPacks",
  "emailCreditPacks",
  "dataDeletionJobs",
]);

const tables = schema.tables as unknown as Record<string, { validator: { json: FieldType } }>;

type Universe = {
  ids: Map<string, string>;
  files: string[];
};

class MissingParent extends Error {}

function generate(
  fieldType: FieldType,
  universe: Universe,
  required: boolean,
  storage: () => string
): unknown {
  switch (fieldType.type) {
    case "string":
      return "x";
    case "number":
      return Date.now();
    case "boolean":
      return false;
    case "null":
      return null;
    case "bigint":
      return 0n;
    case "bytes":
      return new ArrayBuffer(1);
    case "any":
      return {};
    case "literal":
      return fieldType.value;
    case "id": {
      if (fieldType.tableName === "_storage") {
        return storage();
      }
      const id = universe.ids.get(fieldType.tableName);
      if (!id && required) {
        throw new MissingParent(fieldType.tableName);
      }
      return id;
    }
    case "array":
      return [];
    case "record":
      return {};
    case "union":
      return generate(fieldType.value[0], universe, required, storage);
    case "object": {
      const doc: Record<string, unknown> = {};
      for (const [name, field] of Object.entries(fieldType.value)) {
        const value = generate(field.fieldType, universe, !field.optional, storage);
        if (value !== undefined) {
          doc[name] = value;
        }
      }
      return doc;
    }
  }
}

async function seedUniverse(t: ReturnType<typeof convexTest>): Promise<Universe> {
  const seeded = await t.run(async (ctx) => {
    const universe: Universe = { ids: new Map(), files: [] };
    const pending = new Set(Object.keys(tables));
    // Insert a table once every table its required ids point to has a document
    while (pending.size > 0) {
      let progressed = false;
      for (const table of [...pending]) {
        const files: Array<Promise<string>> = [];
        let doc: Record<string, unknown>;
        try {
          const placeholders: string[] = [];
          doc = generate(tables[table].validator.json, universe, true, () => {
            const placeholder = `__file_${placeholders.length}`;
            placeholders.push(placeholder);
            files.push(ctx.storage.store(new Blob(["file"])).then((id) => id as string));
            return placeholder;
          }) as Record<string, unknown>;
          const storageIds = await Promise.all(files);
          let json = JSON.stringify(doc, (_key, value: unknown) =>
            typeof value === "bigint" ? `__bigint_${value}` : value
          );
          placeholders.forEach((placeholder, index) => {
            json = json.replaceAll(`"${placeholder}"`, `"${storageIds[index]}"`);
          });
          universe.files.push(...storageIds);
          doc = JSON.parse(json, (_key, value: unknown) =>
            typeof value === "string" && value.startsWith("__bigint_") ? 0n : value
          ) as Record<string, unknown>;
        } catch (error) {
          if (error instanceof MissingParent) continue;
          throw error;
        }
        const id = await ctx.db.insert(table as "tags", doc as never);
        universe.ids.set(table, id);
        pending.delete(table);
        progressed = true;
      }
      if (!progressed) {
        throw new Error(`Cannot seed tables: ${[...pending].join(", ")}`);
      }
    }
    // Second pass: fill the optional ids that pointed to tables inserted later
    for (const [table, id] of universe.ids) {
      const doc = (await ctx.db.get(id as Id<"tags">)) as Record<string, unknown>;
      const shape = tables[table].validator.json;
      if (shape.type !== "object") continue;
      const patch: Record<string, unknown> = {};
      for (const [name, field] of Object.entries(shape.value)) {
        if (doc[name] === undefined && field.fieldType.type === "id") {
          const target = universe.ids.get(field.fieldType.tableName);
          if (target) patch[name] = target;
        }
      }
      if (Object.keys(patch).length > 0) {
        await ctx.db.patch(id as Id<"tags">, patch as never);
      }
    }
    // Convex functions return plain objects, not maps
    return { ids: Object.fromEntries(universe.ids), files: universe.files };
  });
  return { ids: new Map(Object.entries(seeded.ids)), files: seeded.files };
}

type Snapshot = Map<string, Array<{ _id: string; json: string }>>;

async function snapshot(t: ReturnType<typeof convexTest>): Promise<Snapshot> {
  const tablesDocs = await t.run(async (ctx) => {
    const result: Record<string, Array<{ _id: string; json: string }>> = {};
    for (const table of Object.keys(tables)) {
      const docs = await ctx.db.query(table as "tags").collect();
      result[table] = docs.map((doc) => ({
        _id: doc._id,
        json: JSON.stringify(doc, (_key, value: unknown) =>
          typeof value === "bigint" ? value.toString() : value
        ),
      }));
    }
    return result;
  });
  return new Map(Object.entries(tablesDocs));
}

/** Documents that reference `roots`, directly or through other such documents. */
function closure(data: Snapshot, roots: string[], excludedTables: Set<string>): Set<string> {
  const ids = new Set(roots);
  for (let changed = true; changed; ) {
    changed = false;
    for (const [table, docs] of data) {
      if (excludedTables.has(table)) continue;
      for (const doc of docs) {
        if (ids.has(doc._id)) continue;
        for (const id of ids) {
          if (doc.json.includes(`"${id}"`)) {
            ids.add(doc._id);
            changed = true;
            break;
          }
        }
      }
    }
  }
  return ids;
}

function remaining(data: Snapshot, ids: Set<string>, excludedTables: Set<string>): string[] {
  const found: string[] = [];
  for (const [table, docs] of data) {
    if (excludedTables.has(table)) continue;
    for (const doc of docs) {
      if (ids.has(doc._id)) {
        found.push(`${table} ${doc._id}`);
        continue;
      }
      for (const id of ids) {
        if (doc.json.includes(`"${id}"`)) {
          found.push(`${table} ${doc._id} references ${id}`);
          break;
        }
      }
    }
  }
  return found;
}

async function existingFiles(t: ReturnType<typeof convexTest>, files: string[]) {
  return await t.run(async (ctx) => {
    const present: string[] = [];
    for (const file of files) {
      if (await ctx.db.system.get(file as Id<"_storage">)) present.push(file);
    }
    return present;
  });
}

function signIn(t: ReturnType<typeof convexTest>, userId: string) {
  return t.withIdentity({ subject: `${userId}|session`, tokenIdentifier: `test|${userId}` });
}

async function makeOwner(
  t: ReturnType<typeof convexTest>,
  universe: Universe,
  role: "owner" | "agent" = "owner"
) {
  await t.run(async (ctx) => {
    await ctx.db.patch(universe.ids.get("workspaceMembers") as Id<"workspaceMembers">, {
      role,
      permissions: undefined,
    });
    await ctx.db.patch(universe.ids.get("workspaces") as Id<"workspaces">, { name: "Acme" });
  });
}

let t: ReturnType<typeof convexTest>;

beforeEach(() => {
  vi.useFakeTimers();
  t = convexTest(schema, modules);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("workspace deletion (#60)", () => {
  it("leaves no document or file of the deleted workspace, and keeps the other one", async () => {
    const deleted = await seedUniverse(t);
    const kept = await seedUniverse(t);
    await makeOwner(t, deleted);
    const before = await snapshot(t);
    const deletedIds = closure(before, [deleted.ids.get("workspaces")!], KEPT_TABLES);
    const keptIds = closure(before, [kept.ids.get("workspaces")!], KEPT_TABLES);

    const owner = signIn(t, deleted.ids.get("users")!);
    await owner.mutation(api.privacy.deleteWorkspace, {
      workspaceId: deleted.ids.get("workspaces") as Id<"workspaces">,
      confirmName: "Acme",
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    const after = await snapshot(t);
    expect(remaining(after, deletedIds, KEPT_TABLES)).toEqual([]);
    expect(await existingFiles(t, deleted.files)).toEqual([]);

    const survivors = new Set([...after.values()].flat().map((doc) => doc._id));
    expect([...keptIds].filter((id) => !survivors.has(id))).toEqual([]);
    expect(await existingFiles(t, kept.files)).toEqual(kept.files);

    // Accounting records stay
    expect(after.get("workspaceSubscriptions")?.length).toBe(2);
    const jobs = after.get("dataDeletionJobs") ?? [];
    expect(jobs.some((job) => job.json.includes('"completedAt"'))).toBe(true);
  });

  it("refuses a member who is not the owner, or a wrong confirmation name", async () => {
    const universe = await seedUniverse(t);
    const workspaceId = universe.ids.get("workspaces") as Id<"workspaces">;
    await makeOwner(t, universe, "agent");
    const agent = signIn(t, universe.ids.get("users")!);
    await expect(
      agent.mutation(api.privacy.deleteWorkspace, { workspaceId, confirmName: "Acme" })
    ).rejects.toThrow();

    await makeOwner(t, universe, "owner");
    await expect(
      agent.mutation(api.privacy.deleteWorkspace, { workspaceId, confirmName: "Other" })
    ).rejects.toThrow(/does not match/);
    expect(await t.run((ctx) => ctx.db.get(workspaceId))).not.toBeNull();
  });
});

describe("visitor deletion (#60)", () => {
  it("leaves no document or file of the visitor and keeps the rest of the workspace", async () => {
    const universe = await seedUniverse(t);
    await makeOwner(t, universe);
    const visitorId = universe.ids.get("visitors")!;
    const before = await snapshot(t);
    const visitorData = closure(before, [visitorId], new Set(["dataDeletionJobs"]));

    const owner = signIn(t, universe.ids.get("users")!);
    const exported = await owner.query(api.privacy.exportVisitorData, {
      visitorId: visitorId as Id<"visitors">,
    });
    expect(exported.visitor.id).toBe(visitorId);
    expect(exported.conversations).toHaveLength(1);
    expect(exported.conversations[0].messages).toHaveLength(1);

    await owner.mutation(api.privacy.deleteVisitorData, {
      visitorId: visitorId as Id<"visitors">,
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    const after = await snapshot(t);
    expect(remaining(after, visitorData, new Set(["dataDeletionJobs"]))).toEqual([]);
    const survivors = new Set([...after.values()].flat().map((doc) => doc._id));
    for (const table of ["workspaces", "users", "workspaceMembers", "articles", "tours"]) {
      expect(survivors.has(universe.ids.get(table)!)).toBe(true);
    }
    // Files attached to the visitor's messages and tickets are gone
    const visitorFiles = (await existingFiles(t, universe.files)).filter((file) =>
      visitorData.has(file)
    );
    expect(visitorFiles).toEqual([]);
  });
});

describe("account deletion (#36)", () => {
  it("deletes the account and the workspace it is alone in, and nothing else", async () => {
    const deleted = await seedUniverse(t);
    const kept = await seedUniverse(t);
    await makeOwner(t, deleted);
    const userId = deleted.ids.get("users") as Id<"users">;
    const workspaceId = deleted.ids.get("workspaces") as Id<"workspaces">;
    // A real address, distinct from the generated values the other universe shares
    await t.run(async (ctx) => {
      await ctx.db.patch(userId, { email: "alone@example.com" });
      await ctx.db.patch(deleted.ids.get("authAccounts") as Id<"authAccounts">, {
        providerAccountId: "alone@example.com",
      });
    });
    const before = await snapshot(t);
    const deletedIds = closure(before, [workspaceId, userId], KEPT_TABLES);
    const keptIds = closure(before, [kept.ids.get("workspaces")!], KEPT_TABLES);

    const member = signIn(t, userId);
    const plan = await member.query(api.accountDeletion.getDeletionPlan, {});
    expect(plan.canDelete).toBe(true);
    expect(plan.workspaces).toEqual([
      expect.objectContaining({ workspaceId, outcome: "delete_workspace", otherMemberCount: 0 }),
    ]);

    await member.mutation(api.accountDeletion.deleteMyAccount, {
      confirmEmail: " Alone@example.com",
      deleteWorkspaceIds: [workspaceId],
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    const after = await snapshot(t);
    expect(remaining(after, deletedIds, KEPT_TABLES)).toEqual([]);
    expect(await existingFiles(t, deleted.files)).toEqual([]);
    const survivors = new Set([...after.values()].flat().map((doc) => doc._id));
    expect([...keptIds].filter((id) => !survivors.has(id))).toEqual([]);
    // The account job and the workspace job, both done (each universe holds a generated row)
    const seededJobs = new Set([
      deleted.ids.get("dataDeletionJobs"),
      kept.ids.get("dataDeletionJobs"),
    ]);
    const jobs = (after.get("dataDeletionJobs") ?? []).filter((job) => !seededJobs.has(job._id));
    expect(jobs.map((job) => JSON.parse(job.json).scope).sort()).toEqual(["account", "workspace"]);
    expect(jobs.every((job) => job.json.includes('"completedAt"'))).toBe(true);
  });
});

describe("deletion in batches (#60)", () => {
  it("resumes across mutations until a large conversation is gone", async () => {
    const universe = await seedUniverse(t);
    await makeOwner(t, universe);
    const conversationId = universe.ids.get("conversations") as Id<"conversations">;
    await t.run(async (ctx) => {
      for (let index = 0; index < 1000; index += 1) {
        await ctx.db.insert("messages", {
          conversationId,
          senderId: "visitor",
          senderType: "visitor",
          content: `message ${index}`,
          createdAt: index,
        });
      }
    });

    const owner = signIn(t, universe.ids.get("users")!);
    await owner.mutation(api.privacy.deleteVisitorData, {
      visitorId: universe.ids.get("visitors") as Id<"visitors">,
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    const { messages, job } = await t.run(async (ctx) => ({
      messages: await ctx.db.query("messages").collect(),
      job: await ctx.db.query("dataDeletionJobs").first(),
    }));
    expect(messages).toEqual([]);
    expect(job?.completedAt).toBeDefined();
    expect(job?.deletedCount).toBeGreaterThan(1000);
  });
});

describe("workspace export (#60)", () => {
  it("reads every exported table through its by_workspace index", async () => {
    const universe = await seedUniverse(t);
    await makeOwner(t, universe);
    const owner = signIn(t, universe.ids.get("users")!);
    const workspaceId = universe.ids.get("workspaces") as Id<"workspaces">;
    const seen: string[] = [];
    let table: (typeof WORKSPACE_EXPORT_TABLES)[number] | undefined;
    let cursor: string | null = null;
    for (;;) {
      const page = await owner.query(api.privacy.exportWorkspaceDataPage, {
        workspaceId,
        table,
        paginationOpts: { numItems: 50, cursor },
      });
      expect(page.rows.length, page.table).toBe(1);
      seen.push(page.table);
      if (page.nextTable === null) break;
      cursor = page.nextTable === page.table ? page.continueCursor : null;
      table = page.nextTable;
    }
    expect(seen).toEqual([...WORKSPACE_EXPORT_TABLES]);
  });
});
