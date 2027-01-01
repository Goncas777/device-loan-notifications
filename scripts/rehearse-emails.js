const assert = require("node:assert/strict");
const { getLoanState, getSubscriberIds, studentRef } = require("../dist/src/subscribers");
const { readLoanEvent } = require("../dist/src/loan-event");
const { createLoanDelivery } = require("../dist/src/deliver-loan-emails");

// Keep the delivery claims across replays, without granting the rehearsal any writes.
function memoryDeliveries() {
  const records = new Map();
  return {
    items: { async create(record) {
      assert(!records.has(record.id));
      records.set(record.id, record);
    } },
    item(id) {
      return {
        read: async () => ({ resource: records.get(id) }),
        replace: async record => records.set(id, record),
      };
    },
  };
}

async function main() {
  const settings = require("../local.settings.json").Values;
  assert.equal(settings.EMAIL_MODE, "mock");
  const [device, collectionMinute, returnMinute] = process.argv.slice(2);
  for (const time of [collectionMinute, returnMinute]) {
    assert.match(time, /^\d{4}-\d\d-\d\dT\d\d:\d\d$/);
  }
  assert(device);
  process.env.COSMOS_ENDPOINT = settings.COSMOS_ENDPOINT;
  process.env.COSMOS_DATABASE = settings.COSMOS_DATABASE;
  const state = getLoanState();
  const poolId = "main-campus";
  const { resources } = await state.items.query({
    query: `SELECT TOP 2 c.id, c.modelId, c.studentId, c.collectedAt, c.dueAt, c.returnedAt
            FROM c WHERE c.type = "reservation" AND c.status = "returned"
            AND c.deviceId = @device AND STARTSWITH(c.collectedAt, @collection)
            AND STARTSWITH(c.returnedAt, @returnTime)`,
    parameters: [
      { name: "@device", value: device },
      { name: "@collection", value: collectionMinute + ":" },
      { name: "@returnTime", value: returnMinute + ":" },
    ],
  }, { partitionKey: poolId }).fetchAll();
  assert.equal(resources.length, 1);
  const loan = resources[0];
  const subscribers = await getSubscriberIds(state, poolId, loan.modelId);
  assert(subscribers.size === 1 && subscribers.has(loan.studentId));
  console.log("One returned loan. The borrower is the only subscriber.");

  const claims = memoryDeliveries();
  const source = {
    database: { container: name => {
      assert.equal(name, "email-deliveries");
      return claims;
    } },
    item: (id, pool) => state.item(id, pool),
    items: state.items,
  };
  const tenant = "https://" + settings.AUTH0_DOMAIN;
  const user = tenant + "/api/v2/users/" + encodeURIComponent(loan.studentId);
  const previews = [];
  async function preview(url, options) {
    const target = new URL(url);
    if ((target.href === tenant + "/oauth/token" && options.method === "POST") ||
        (target.origin + target.pathname === user && (options.method ?? "GET") === "GET")) {
      return fetch(url, { ...options, redirect: "error" });
    }
    // Never forward an email request. Check the actual Brevo payload locally.
    assert.equal(target.href, "https://api.brevo.com/v3/smtp/email");
    const payload = JSON.parse(options.body);
    assert.deepEqual(payload.to, [{ email: settings.BREVO_SENDER_EMAIL }]);
    assert(!payload.cc && !payload.bcc && previews.length < 3);
    previews.push(payload.subject);
    return Response.json({ messageId: "preview" }, { status: 201 });
  }

  const deliver = createLoanDelivery(source, settings, preview);
  const event = {
    poolId, reservationId: loan.id, deviceId: device, modelId: loan.modelId,
    studentRef: studentRef(loan.studentId),
  };
  const collection = readLoanEvent({
    ...event, type: "collected", collectedAt: loan.collectedAt, dueAt: loan.dueAt,
  });
  const returned = readLoanEvent({ ...event, type: "returned", returnedAt: loan.returnedAt });
  await deliver(collection);
  await deliver(returned);
  assert.equal(previews.length, 3);
  assert.equal(new Set(previews).size, 3);
  console.log("Three distinct previews for the verified sender. Brevo requests blocked.");
  await deliver(collection);
  await deliver(returned);
  assert.equal(previews.length, 3);
  console.log("Replay produced no extra previews. No emails sent.");
}

main().catch(() => {
  console.error("Rehearsal stopped. Check mock mode, loan selection, subscription, access and verified sender.");
  process.exitCode = 1;
});
