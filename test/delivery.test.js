const test = require("node:test");
const assert = require("node:assert/strict");
const { createLoanDelivery } = require("../dist/src/deliver-loan-emails.js");
const { studentRef } = require("../dist/src/subscribers.js");

const settings = {
  BREVO_API_KEY: "fake", BREVO_SENDER_NAME: "Loans", BREVO_SENDER_EMAIL: "sender@example.org",
  AUTH0_DOMAIN: "test.auth0.com", AUTH0_MANAGEMENT_CLIENT_ID: "test", AUTH0_MANAGEMENT_CLIENT_SECRET: "fake",
};
const loan = {
  reservationId: "r1", poolId: "test", deviceId: "d1", modelId: "dell",
  studentRef: studentRef("auth0|owner"),
};
const returned = { ...loan, type: "returned", returnedAt: "2026-12-03T08:00:00Z" };
const collected = {
  ...loan, type: "collected", collectedAt: "2026-12-01T10:00:00Z", dueAt: "2026-12-03T10:00:00Z",
};

function setup(subscribers = [], responses = []) {
  const records = new Map();
  const messages = [];
  const deliveries = {
    item(id, pool) {
      assert.equal(pool, "test");
      return {
        read: async () => ({ resource: records.get(id) }),
        replace: async value => records.set(id, value),
        delete: async () => records.delete(id),
      };
    },
    items: { async create(value) {
      if (records.has(value.id)) throw new Error("Conflict");
      records.set(value.id, value);
    } },
  };
  const state = {
    database: { container: name => {
      assert.equal(name, "email-deliveries");
      return deliveries;
    } },
    item(id, pool) {
      assert.deepEqual([id, pool], ["r1", "test"]);
      return { read: async () => ({ resource: {
        ...collected, ...returned, id, type: "reservation", status: "returned", studentId: "auth0|owner",
      } }) };
    },
    items: { query: () => ({ fetchAll: async () => ({ resources: subscribers }) }) },
  };
  async function request(url, options) {
    if (url === "https://test.auth0.com/oauth/token") {
      return Response.json({ access_token: "fake", expires_in: 3600 });
    }
    if (options.method === "POST") {
      assert.equal(url, "https://api.brevo.com/v3/smtp/email");
      messages.push(JSON.parse(options.body));
      const status = responses.shift() ?? 201;
      if (status === 0) throw new Error("Timeout");
      return Response.json({ messageId: "test" }, { status });
    }
    const user = decodeURIComponent(url.pathname).split("|").pop();
    if (user === "missing") return new Response(null, { status: 404 });
    return Response.json({ email: user + "@example.org", email_verified: user !== "unverified" });
  }
  return { deliver: createLoanDelivery(state, settings, request), messages, records };
}

test("collection ignores queue addresses, checks the borrower and includes the deadline", async () => {
  const { deliver, messages } = setup(["auth0|other"]);
  await deliver({ ...collected, to: "other@example.org" });
  assert.equal(messages.length, 1);
  assert.deepEqual(messages[0].to, [{ email: "owner@example.org" }]);
  assert.match(messages[0].textContent, /3 Dec 2026, 10:00 UTC/);
});

test("rejects mismatched reservation details before sending", async () => {
  const { deliver, messages } = setup();
  for (const change of [{ studentRef: studentRef("auth0|other") }, { deviceId: "d2" },
    { modelId: "other" }, { returnedAt: collected.collectedAt }]) {
    await assert.rejects(deliver({ ...returned, ...change }), /match/);
  }
  assert.equal(messages.length, 0);
});

test("return and availability are separate, with verified subscribers only", async () => {
  const { deliver, messages, records } = setup([
    "auth0|owner", "auth0|other", "auth0|other", "auth0|missing", "auth0|unverified",
  ]);
  await deliver(returned);
  await deliver(returned);
  assert.deepEqual(messages.map(m => m.subject), [
    "Device return confirmed", "Device available: dell", "Device available: dell",
  ]);
  assert.equal(messages[2].to[0].email, "other@example.org");
  assert.doesNotMatch(JSON.stringify([...records.values()]), /auth0|@/);
});

test("retries a rate-limited alert without repeating accepted messages", async () => {
  const { deliver, messages } = setup(["auth0|first", "auth0|last"], [201, 429, 201]);
  await assert.rejects(deliver(returned), /pending emails: 1/);
  await deliver(returned);
  assert.deepEqual(messages.map(m => m.to[0].email), [
    "owner@example.org", "first@example.org", "last@example.org", "first@example.org",
  ]);
});

test("a timeout leaves the claim pending for review", async () => {
  const { deliver, messages } = setup([], [0]);
  await assert.rejects(deliver(collected), /pending/);
  await assert.rejects(deliver(collected), /pending/);
  assert.equal(messages.length, 1);
});

test("concurrent consumers cannot both send a confirmation", async () => {
  const { deliver, messages } = setup();
  const results = await Promise.allSettled([deliver(collected), deliver(collected)]);
  assert.ok(results.some(result => result.status === "fulfilled"));
  assert.equal(messages.length, 1);
});

test("default queue mode only logs a fictitious address", async t => {
  const { app } = require("@azure/functions");
  const original = process.env;
  t.after(() => { process.env = original; });
  process.env = { LOAN_QUEUE_STORAGE: "fake" };
  let handler;
  t.mock.method(app, "storageQueue", (_, options) => { handler = options.handler; });
  require("../dist/src/functions/loan-events.js");
  const logs = [];
  await handler(JSON.stringify(collected), { log: line => logs.push(line) });
  assert.equal(logs.length, 1);
  assert.match(logs[0], /^\[Mock email\].*@example.invalid/);
});
