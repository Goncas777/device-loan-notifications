const assert = require("node:assert/strict");
const test = require("node:test");

test("GET /api/health identifies the notifications service", async () => {
  const response = await fetch("http://localhost:7072/api/health");

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    status: "ok",
    service: "device-loan-notifications",
  });
});
