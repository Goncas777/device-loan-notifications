const test = require("node:test");
const assert = require("node:assert/strict");
const { createStudentEmailLookup } = require("../dist/src/student-email.js");

const config = {
  AUTH0_DOMAIN: "test.us.auth0.com",
  AUTH0_MANAGEMENT_CLIENT_ID: "test",
  AUTH0_MANAGEMENT_CLIENT_SECRET: "fake",
};
const token = () => Response.json({ access_token: "mock", expires_in: 3600 });

test("requests only email fields by encoded ID and reuses the token", async () => {
  let tokens = 0;
  const lookup = createStudentEmailLookup(config, async (url, options) => {
    if (options.method === "POST") {
      tokens++;
      assert.equal(url, "https://test.us.auth0.com/oauth/token");
      const body = JSON.parse(options.body);
      assert.equal(body.scope, "read:users");
      assert.equal(body.audience, "https://test.us.auth0.com/api/v2/");
      return token();
    }
    assert.equal(url.pathname, "/api/v2/users/auth0%7C123");
    assert.equal(url.searchParams.get("fields"), "email,email_verified");
    assert.equal(options.headers.Authorization, "Bearer mock");
    return Response.json({ email: "student@example.org", email_verified: true });
  });
  assert.equal(await lookup("auth0|123"), "student@example.org");
  await lookup("auth0|123");
  assert.equal(tokens, 1);
});

test("skips missing users and unverified or malformed email addresses", async () => {
  for (const response of [new Response(null, { status: 404 }), Response.json({}),
    Response.json({ email: "student@example.org", email_verified: false }),
    Response.json({ email: "invalid", email_verified: true })]) {
    const lookup = createStudentEmailLookup(config, async (_, options) =>
      options.method === "POST" ? token() : response);
    assert.equal(await lookup("auth0|123"), null);
  }
});

test("rejects mock references and reports permission failures without personal data", async () => {
  const lookup = createStudentEmailLookup(config, async (_, options) =>
    options.method === "POST" ? token() : new Response("private", { status: 403 }));
  await assert.rejects(lookup("abcdef1234567890"), /Invalid Auth0 user ID/);
  await assert.rejects(lookup("auth0|123"), { message: "Auth0 lookup failed (HTTP 403)" });
  assert.throws(() => createStudentEmailLookup({}), /settings/);
});
