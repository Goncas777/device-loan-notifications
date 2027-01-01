const test = require("node:test");
const assert = require("node:assert/strict");
const { sendBrevoEmail } = require("../dist/src/brevo.js");

const config = { BREVO_API_KEY: "fake", BREVO_SENDER_EMAIL: "sender@example.org", BREVO_SENDER_NAME: "Device Loans" };
const email = { to: "student@example.org", subject: "Collection", body: "Test message" };

test("sends a single plain text message to Brevo", async () => {
  const id = await sendBrevoEmail(email, config, async (url, options) => {
    assert.equal(url, "https://api.brevo.com/v3/smtp/email");
    assert.equal(options.method, "POST");
    assert.equal(options.headers["api-key"], "fake");
    assert.deepEqual(JSON.parse(options.body), {
      sender: { name: "Device Loans", email: "sender@example.org" },
      to: [{ email: email.to }], subject: email.subject, textContent: email.body,
    });
    return Response.json({ messageId: "test-id" }, { status: 201 });
  });
  assert.equal(id, "test-id");
});

test("rejects missing credentials and mock recipients before sending", async () => {
  const unexpected = () => assert.fail("Unexpected request");
  await assert.rejects(sendBrevoEmail(email, {}, unexpected), /Missing Brevo/);
  await assert.rejects(sendBrevoEmail({ ...email, to: "student@example.invalid" }, config, unexpected), /real recipient/);
});

test("reports rejection without logging the response body", async () => {
  await assert.rejects(sendBrevoEmail(email, config, async () => new Response("private", { status: 403 })),
    { message: "Brevo rejected the email (HTTP 403)" });
  await assert.rejects(sendBrevoEmail(email, config, async () => Response.json({}, { status: 201 })), /message ID/);
});
