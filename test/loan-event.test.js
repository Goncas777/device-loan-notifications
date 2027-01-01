const assert = require("node:assert/strict");
const test = require("node:test");
const { readLoanEvent } = require("../dist/src/loan-event.js");
const { createLoanEmail } = require("../dist/src/loan-email.js");

const loan = {
  poolId: "test", reservationId: "booking-1", studentRef: "abcdef1234567890",
  deviceId: "dell-001", modelId: "dell-latitude-5440",
};
const collection = {
  ...loan, type: "collected", collectedAt: "2026-12-01T10:00:00Z", dueAt: "2026-12-03T10:00:00Z",
};
const returned = { ...loan, type: "returned", returnedAt: "2026-12-02T09:00:00Z" };

test("collection email uses the device and the recorded deadline", () => {
  const email = createLoanEmail(readLoanEvent(JSON.stringify(collection)));
  assert.equal(email.to, "student-abcdef1234567890@example.invalid");
  assert.equal(email.subject, "Device collection confirmed");
  assert.match(email.body, /Dell Latitude 5440 \(dell-001\).*1 Dec 2026, 10:00 UTC/);
  assert.match(email.body, /return it by 3 Dec 2026, 10:00 UTC/);
});

test("return email closes the loan and ignores any supplied address", () => {
  const email = createLoanEmail(readLoanEvent({ ...returned, to: "other@example.com" }));
  assert.equal(email.to, "student-abcdef1234567890@example.invalid");
  assert.equal(email.subject, "Device return confirmed");
  assert.match(email.body, /dell-001.*2 Dec 2026, 09:00 UTC/);
  assert.doesNotMatch(email.body, /return it by/);
});

test("rejects malformed, unsupported and incomplete events", () => {
  for (const message of [null, "{", {}, { ...returned, type: "expired" },
    { ...returned, reservationId: " " }, { ...returned, poolId: null },
    { ...returned, studentRef: "person@example.com" }, { ...returned, returnedAt: "invalid" },
    { ...collection, dueAt: collection.collectedAt }, { ...collection, dueAt: undefined }]) {
    assert.throws(() => readLoanEvent(message));
  }
});
