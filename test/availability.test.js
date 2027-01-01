const assert = require("node:assert/strict");
const test = require("node:test");
const { getSubscriberRefs } = require("../dist/src/subscribers.js");
const { createAvailabilityEmail } = require("../dist/src/loan-email.js");

function subscriptions(ids) {
  return {
    items: {
      query({ query, parameters }, options) {
        assert.match(query, /c.type = "subscription"/);
        assert.match(query, /c.modelId = @modelId/);
        assert.deepEqual(parameters, [{ name: "@modelId", value: "dell" }]);
        assert.equal(options.partitionKey, "test-campus");
        return { fetchAll: async () => ({ resources: ids }) };
      },
    },
  };
}

test("only distinct students subscribed to the returned model receive alerts", async () => {
  const container = subscriptions(["test-student", "other", "other", "", null]);
  const refs = await getSubscriberRefs(container, "test-campus", "dell");
  assert.equal(refs.size, 2);
  assert.ok(refs.has("9ac872c3b4d3fd55"));
  for (const ref of refs) {
    const email = createAvailabilityEmail("dell", ref);
    assert.match(email.to, /^student-[a-f0-9]{16}@example\.invalid$/);
    assert.equal(email.subject, "Availability update: dell");
    assert.match(email.body, /has been returned/);
    assert.match(email.body, /Model: dell/);
  }
});

test("iPad alerts use the catalogue name", () => {
  const email = createAvailabilityEmail("apple-ipad-10", "abcdef1234567890");
  assert.equal(email.subject, "Availability update: Apple iPad 10th Generation");
  assert.match(email.body, /Model: Apple iPad 10th Generation/);
  assert.doesNotMatch(email.body, /apple-ipad-10/);
});

test("no alerts are created when nobody subscribes", async () => {
  const refs = await getSubscriberRefs(subscriptions([]), "test-campus", "dell");
  assert.equal(refs.size, 0);
});

test("a failed lookup is reported so the queue can retry", async () => {
  const container = { items: { query() { throw new Error("Offline"); } } };
  await assert.rejects(getSubscriberRefs(container, "test-campus", "dell"), /Offline/);
});
