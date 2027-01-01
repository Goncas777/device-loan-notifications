export function createStudentEmailLookup(settings: NodeJS.ProcessEnv, request = fetch) {
  const { AUTH0_DOMAIN, AUTH0_MANAGEMENT_CLIENT_ID, AUTH0_MANAGEMENT_CLIENT_SECRET } = settings;
  if (!AUTH0_DOMAIN || !/^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.auth0\.com$/i.test(AUTH0_DOMAIN)
      || !AUTH0_MANAGEMENT_CLIENT_ID?.trim() || !AUTH0_MANAGEMENT_CLIENT_SECRET?.trim()) {
    throw new Error("Missing or invalid Auth0 Management API settings");
  }

  const tenant = `https://${AUTH0_DOMAIN}`;
  const audience = tenant + "/api/v2/";
  let token: string;
  let expiresAt = 0;

  async function getToken() {
    if (token && Date.now() < expiresAt) return token;

    const response = await request(tenant + "/oauth/token", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        grant_type: "client_credentials",
        client_id: AUTH0_MANAGEMENT_CLIENT_ID,
        client_secret: AUTH0_MANAGEMENT_CLIENT_SECRET,
        scope: "read:users",
        audience,
      }),
    });
    if (!response.ok) throw new Error(`Auth0 token request failed (HTTP ${response.status})`);
    const data = await response.json();
    if (typeof data?.access_token !== "string" || !data.access_token || !Number.isFinite(data.expires_in)) {
      throw new Error("Invalid Auth0 token response");
    }
    token = data.access_token;
    expiresAt = Date.now() + (data.expires_in - 60) * 1000;
    return token;
  }

  return async function getVerifiedEmail(studentId: string): Promise<string | null> {
    if (!studentId || !/^[^|\s]+\|\S+$/.test(studentId)) throw new Error("Invalid Auth0 user ID");
    const url = new URL(audience + "users/" + encodeURIComponent(studentId));
    url.searchParams.set("fields", "email,email_verified");
    url.searchParams.set("include_fields", "true");
    const response = await request(url, {
      headers: { Authorization: "Bearer " + await getToken() },
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    if (response.status === 404) return null;
    if (response.status === 401) expiresAt = 0;
    if (!response.ok) throw new Error(`Auth0 lookup failed (HTTP ${response.status})`);
    const user = await response.json();
    if (user?.email_verified !== true || typeof user.email !== "string"
        || !/^[^\s@]+@[^\s@]+$/.test(user.email)) return null;
    return user.email;
  };
}
