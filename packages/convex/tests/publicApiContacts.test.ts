import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  addMember,
  call,
  insertContact,
  insertConversation,
  newTestConvex,
  seedWorkspace,
  type TestConvex,
} from "./helpers/publicApi";

/** Public API (#33): workspace, members and contacts. */

let t: TestConvex;
let previousStripeKey: string | undefined;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  previousStripeKey = process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_SECRET_KEY;
  t = newTestConvex();
});

afterEach(() => {
  vi.useRealTimers();
  if (previousStripeKey !== undefined) {
    process.env.STRIPE_SECRET_KEY = previousStripeKey;
  }
});

describe("workspace and members", () => {
  it("says which workspace and key the request uses", async () => {
    const acme = await seedWorkspace(t);
    const me = await call(t, acme.readKey, "GET", "/v1/me");
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({
      object: "me",
      workspace: {
        object: "workspace",
        id: acme.workspaceId,
        name: "Acme",
        access: "full",
        helpCenterDefaultLanguage: "en",
      },
      apiKey: { object: "api_key", name: "Reader", scope: "read" },
      defaultAuthor: { object: "member", id: acme.admin.userId, role: "admin" },
    });
    expect(me.body.apiKey.prefix).toBe(acme.readKey.slice(0, "ans_live_".length + 4));
  });

  it("lists the members and gets one", async () => {
    const acme = await seedWorkspace(t);
    const agent = await addMember(t, acme.workspaceId, "agent", "Bob");
    const list = await call(t, acme.readKey, "GET", "/v1/members");
    expect(list.body.data.map((member: { id: string }) => member.id).sort()).toEqual(
      [acme.owner.userId, acme.admin.userId, agent.userId].sort()
    );
    const one = await call(t, acme.readKey, "GET", `/v1/members/${agent.userId}`);
    expect(one.body).toMatchObject({ id: agent.userId, name: "Bob", role: "agent" });
    expect((await call(t, acme.readKey, "GET", "/v1/members/nobody")).status).toBe(404);
  });
});

describe("contacts", () => {
  it("creates a contact, then updates it found by its external id", async () => {
    const acme = await seedWorkspace(t);
    const created = await call(t, acme.writeKey, "POST", "/v1/contacts", {
      body: {
        externalUserId: "user_42",
        email: "ada@example.test",
        name: "Ada",
        language: "fr",
        customAttributes: { plan: "pro", seats: 3 },
      },
    });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      object: "contact",
      externalUserId: "user_42",
      email: "ada@example.test",
      name: "Ada",
      language: "fr",
      customAttributes: { plan: "pro", seats: 3 },
      identityVerified: true,
    });
    expect(created.body.readableId).toEqual(expect.any(String));
    expect(created.body.createdAt).toMatch(/Z$/);

    const updated = await call(t, acme.writeKey, "POST", "/v1/contacts", {
      body: { externalUserId: "user_42", customAttributes: { plan: "business", seats: null } },
    });
    expect(updated.status).toBe(200);
    expect(updated.body.id).toBe(created.body.id);
    expect(updated.body.customAttributes).toEqual({ plan: "business" });
    expect(updated.body.name).toBe("Ada");

    // Found by e-mail when no external id is given
    const byEmail = await call(t, acme.writeKey, "POST", "/v1/contacts", {
      body: { email: "ada@example.test", name: "Ada Lovelace" },
    });
    expect(byEmail.status).toBe(200);
    expect(byEmail.body).toMatchObject({ id: created.body.id, name: "Ada Lovelace" });

    const missing = await call(t, acme.writeKey, "POST", "/v1/contacts", { body: { name: "X" } });
    expect(missing.status).toBe(400);
    expect(missing.body.error.param).toBe("externalUserId");
  });

  it("updates a contact and never merges two contacts", async () => {
    const acme = await seedWorkspace(t);
    const ada = await insertContact(t, acme.workspaceId, { name: "Ada", email: "ada@example.test" });
    await insertContact(t, acme.workspaceId, {
      name: "Bob",
      email: "bob@example.test",
      trustedEmail: true,
    });

    const patched = await call(t, acme.writeKey, "PATCH", `/v1/contacts/${ada}`, {
      body: { name: "Ada L.", customAttributes: { company: "Acme" } },
    });
    expect(patched.body).toMatchObject({
      name: "Ada L.",
      email: "ada@example.test",
      customAttributes: { company: "Acme" },
    });

    const taken = await call(t, acme.writeKey, "PATCH", `/v1/contacts/${ada}`, {
      body: { email: "bob@example.test" },
    });
    expect(taken.status).toBe(409);
    expect(taken.body.error).toMatchObject({ code: "contact_email_taken", param: "email" });

    const invalid = await call(t, acme.writeKey, "PATCH", `/v1/contacts/${ada}`, {
      body: { customAttributes: { $bad: 1 } },
    });
    expect(invalid.status).toBe(400);
  });

  it("refuses an upsert whose e-mail belongs to a contact with another externalUserId", async () => {
    const acme = await seedWorkspace(t);
    const ada = await insertContact(t, acme.workspaceId, {
      name: "Ada",
      email: "ada@example.test",
      externalUserId: "u_1",
      trustedEmail: true,
    });
    const response = await call(t, acme.writeKey, "POST", "/v1/contacts", {
      body: { externalUserId: "u_2", email: "ada@example.test", name: "Eve" },
    });
    expect(response.status).toBe(409);
    expect(response.body.error).toMatchObject({ code: "contact_email_taken", param: "email" });
    const unchanged = await t.run((ctx) => ctx.db.get(ada));
    expect(unchanged).toMatchObject({ name: "Ada", externalUserId: "u_1" });

    // A contact found by e-mail without an externalUserId takes the one given
    const grace = await insertContact(t, acme.workspaceId, {
      email: "grace@example.test",
      trustedEmail: true,
    });
    const linked = await call(t, acme.writeKey, "POST", "/v1/contacts", {
      body: { externalUserId: "u_3", email: "grace@example.test" },
    });
    expect(linked.status).toBe(200);
    expect(linked.body).toMatchObject({ id: grace, externalUserId: "u_3" });
  });

  it("verifies a contact only when created or found by externalUserId", async () => {
    const acme = await seedWorkspace(t);
    // A contact with a trusted e-mail (e-mail channel) but no verified identity: found by e-mail,
    // it keeps its state
    const visitor = await insertContact(t, acme.workspaceId, {
      email: "typed@example.test",
      trustedEmail: true,
    });
    const byEmail = await call(t, acme.writeKey, "POST", "/v1/contacts", {
      body: { email: "typed@example.test", name: "Typed" },
    });
    expect(byEmail.status).toBe(200);
    expect(byEmail.body).toMatchObject({ id: visitor, name: "Typed", identityVerified: false });

    const patched = await call(t, acme.writeKey, "PATCH", `/v1/contacts/${visitor}`, {
      body: { name: "Patched" },
    });
    expect(patched.body.identityVerified).toBe(false);

    const known = await insertContact(t, acme.workspaceId, { externalUserId: "u_known" });
    const byExternal = await call(t, acme.writeKey, "POST", "/v1/contacts", {
      body: { externalUserId: "u_known", name: "Known" },
    });
    expect(byExternal.body).toMatchObject({ id: known, identityVerified: true });

    const created = await call(t, acme.writeKey, "POST", "/v1/contacts", {
      body: { email: "new@example.test" },
    });
    expect(created.status).toBe(201);
    expect(created.body.identityVerified).toBe(true);
  });

  it("stores and finds e-mails lowercase", async () => {
    const acme = await seedWorkspace(t);
    const created = await call(t, acme.writeKey, "POST", "/v1/contacts", {
      body: { email: "Ada@Example.TEST" },
    });
    expect(created.status).toBe(201);
    expect(created.body.email).toBe("ada@example.test");

    const again = await call(t, acme.writeKey, "POST", "/v1/contacts", {
      body: { email: "ADA@example.test", name: "Ada" },
    });
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ id: created.body.id, email: "ada@example.test" });

    const listed = await call(
      t,
      acme.readKey,
      "GET",
      `/v1/contacts?email=${encodeURIComponent("ADA@Example.test")}`
    );
    expect(listed.body.data.map((contact: { id: string }) => contact.id)).toEqual([created.body.id]);

    const other = await insertContact(t, acme.workspaceId, { email: "grace@example.test" });
    const taken = await call(t, acme.writeKey, "PATCH", `/v1/contacts/${other}`, {
      body: { email: "ADA@EXAMPLE.TEST" },
    });
    expect(taken.status).toBe(409);
  });

  it("ignores an e-mail only typed in a widget, and still refuses a trusted one (#276)", async () => {
    const acme = await seedWorkspace(t);
    const typed = await insertContact(t, acme.workspaceId, {
      name: "Anonymous",
      email: "ada@example.test",
    });

    // A visitor typed the address first: the API creates its own contact, 201 and not 409
    const created = await call(t, acme.writeKey, "POST", "/v1/contacts", {
      body: { email: "ada@example.test", name: "Ada", externalUserId: "u_1" },
    });
    expect(created.status).toBe(201);
    expect(created.body.id).not.toBe(typed);
    expect(created.body).toMatchObject({ name: "Ada", identityVerified: true });
    const stored = await t.run(async (ctx) => ({
      typed: await ctx.db.get(typed),
      created: await ctx.db.get(created.body.id),
    }));
    expect(stored.typed).toMatchObject({ name: "Anonymous", email: "ada@example.test" });
    expect(stored.typed?.emailProvenance).toBeUndefined();
    expect(stored.typed?.externalUserId).toBeUndefined();
    expect(stored.created?.emailProvenance).toEqual({ email: "ada@example.test", source: "api" });

    // The team (and a read of the list) sees both contacts
    const listed = await call(t, acme.readKey, "GET", "/v1/contacts?email=ada@example.test");
    expect(listed.body.data.map((contact: { id: string }) => contact.id).sort()).toEqual(
      [typed, created.body.id].sort()
    );

    // Next upsert finds the trusted contact, never the typed one
    const again = await call(t, acme.writeKey, "POST", "/v1/contacts", {
      body: { email: "ada@example.test", name: "Ada L." },
    });
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ id: created.body.id, name: "Ada L." });
    expect((await t.run((ctx) => ctx.db.get(typed)))?.name).toBe("Anonymous");

    // A trusted address held by another contact is still refused
    const grace = await insertContact(t, acme.workspaceId, { email: "grace@example.test" });
    const taken = await call(t, acme.writeKey, "PATCH", `/v1/contacts/${grace}`, {
      body: { email: "ada@example.test" },
    });
    expect(taken.status).toBe(409);
    expect(taken.body.error).toMatchObject({ code: "contact_email_taken", param: "email" });

    // An address typed in a widget does not block a PATCH either
    const bob = await insertContact(t, acme.workspaceId, { email: "bob@example.test" });
    const free = await call(t, acme.writeKey, "PATCH", `/v1/contacts/${grace}`, {
      body: { email: "bob@example.test" },
    });
    expect(free.status).toBe(200);
    expect((await t.run((ctx) => ctx.db.get(grace)))?.emailProvenance).toEqual({
      email: "bob@example.test",
      source: "api",
    });
    expect((await t.run((ctx) => ctx.db.get(bob)))?.emailProvenance).toBeUndefined();
  });

  it("lists, filters and searches contacts", async () => {
    const acme = await seedWorkspace(t);
    await insertContact(t, acme.workspaceId, { name: "Ada Lovelace", email: "ada@example.test" });
    await insertContact(t, acme.workspaceId, {
      name: "Grace Hopper",
      email: "grace@example.test",
      externalUserId: "u_grace",
    });

    expect((await call(t, acme.readKey, "GET", "/v1/contacts")).body.data).toHaveLength(2);
    const byEmail = await call(t, acme.readKey, "GET", "/v1/contacts?email=ada@example.test");
    expect(byEmail.body.data.map((contact: { name: string }) => contact.name)).toEqual([
      "Ada Lovelace",
    ]);
    const byExternal = await call(t, acme.readKey, "GET", "/v1/contacts?externalUserId=u_grace");
    expect(byExternal.body.data.map((contact: { name: string }) => contact.name)).toEqual([
      "Grace Hopper",
    ]);
    const search = await call(t, acme.readKey, "GET", "/v1/contacts/search?q=grace");
    expect(search.status).toBe(200);
    expect(search.body.data.map((contact: { name: string }) => contact.name)).toContain(
      "Grace Hopper"
    );
  });

  it("exports a contact's data with ISO dates", async () => {
    const acme = await seedWorkspace(t);
    const ada = await insertContact(t, acme.workspaceId, { name: "Ada", email: "ada@example.test" });
    await insertConversation(t, acme.workspaceId, ada);
    const exported = await call(t, acme.readKey, "GET", `/v1/contacts/${ada}/export`);
    expect(exported.status).toBe(200);
    expect(exported.body).toMatchObject({
      object: "contact_export",
      truncated: false,
      visitor: { id: ada, name: "Ada", email: "ada@example.test" },
    });
    expect(exported.body.exportedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(exported.body.conversations[0].messages[0].content).toBe("Hello, my invoice is wrong");
    expect(exported.body.conversations[0].createdAt).toMatch(/Z$/);
  });

  it("leaves custom attributes and event properties as they are in the export", async () => {
    const acme = await seedWorkspace(t);
    const ada = await insertContact(t, acme.workspaceId, { name: "Ada" });
    await t.run((ctx) =>
      ctx.db.patch(ada, { customAttributes: { renewedAt: 1_700_000_000_000, plan: "pro" } })
    );
    await call(t, acme.writeKey, "POST", `/v1/contacts/${ada}/events`, {
      body: { name: "paid", properties: { paidAt: 1_700_000_000_000 } },
    });
    const exported = await call(t, acme.readKey, "GET", `/v1/contacts/${ada}/export`);
    expect(exported.body.visitor.customAttributes).toEqual({
      renewedAt: 1_700_000_000_000,
      plan: "pro",
    });
    expect(exported.body.events[0].properties).toEqual({ paidAt: 1_700_000_000_000 });
    expect(exported.body.events[0].createdAt).toMatch(/Z$/);
    expect(exported.body.visitor.createdAt).toMatch(/Z$/);
  });

  it("deletes a contact and their data in the background", async () => {
    const acme = await seedWorkspace(t);
    const ada = await insertContact(t, acme.workspaceId, { name: "Ada" });
    await insertConversation(t, acme.workspaceId, ada);
    const deleted = await call(t, acme.writeKey, "DELETE", `/v1/contacts/${ada}`);
    expect(deleted.status).toBe(202);
    expect(deleted.body).toMatchObject({ object: "contact", id: ada, deleted: true });
    const job = await t.run((ctx) => ctx.db.get(deleted.body.deletionJobId));
    expect(job).toMatchObject({ scope: "visitor", visitorId: ada, workspaceId: acme.workspaceId });
    expect((await call(t, acme.readKey, "GET", `/v1/contacts/${ada}`)).status).toBe(404);
  });

  it("records events of a contact and lists them", async () => {
    const acme = await seedWorkspace(t);
    const ada = await insertContact(t, acme.workspaceId, { name: "Ada" });
    const sent = await call(t, acme.writeKey, "POST", `/v1/contacts/${ada}/events`, {
      body: { name: "subscription_paid", properties: { amount: 49, plan: "pro" } },
    });
    expect(sent.status).toBe(201);
    expect(sent.body).toMatchObject({
      object: "event",
      contactId: ada,
      name: "subscription_paid",
      type: "manual",
      properties: { amount: 49, plan: "pro" },
    });
    const listed = await call(t, acme.readKey, "GET", `/v1/contacts/${ada}/events`);
    expect(listed.body.data.map((event: { name: string }) => event.name)).toEqual([
      "subscription_paid",
    ]);
    // Like an event from the widget, it can start series: their evaluation is scheduled
    const scheduled = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
    expect(scheduled.length).toBeGreaterThan(0);
  });
});
