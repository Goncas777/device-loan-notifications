type Email = { to: string; subject: string; body: string };

export class BrevoRejection extends Error {}

export function checkBrevoSettings(settings: NodeJS.ProcessEnv) {
  const { BREVO_API_KEY, BREVO_SENDER_NAME, BREVO_SENDER_EMAIL } = settings;
  if (!BREVO_API_KEY?.trim() || !BREVO_SENDER_NAME?.trim() || !BREVO_SENDER_EMAIL?.trim()) {
    throw new Error("Missing Brevo settings");
  }
}

export async function sendBrevoEmail(email: Email, settings: NodeJS.ProcessEnv, request = fetch) {
  checkBrevoSettings(settings);
  const { BREVO_API_KEY, BREVO_SENDER_NAME, BREVO_SENDER_EMAIL } = settings;
  if (!/^[^\s@]+@[^\s@]+$/.test(email.to) || /\.invalid$/i.test(email.to)) {
    throw new Error("A real recipient address is required");
  }

  const response = await request("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(15000),
    headers: { "api-key": BREVO_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({
      sender: { name: BREVO_SENDER_NAME, email: BREVO_SENDER_EMAIL },
      to: [{ email: email.to }],
      subject: email.subject,
      textContent: email.body,
    }),
  });
  if (response.status !== 201) {
    if (response.status >= 400 && response.status < 500 && response.status !== 408) {
      throw new BrevoRejection(`Brevo rejected the email (HTTP ${response.status})`);
    }
    throw new Error(`Brevo rejected the email (HTTP ${response.status})`);
  }
  const result = await response.json() as { messageId?: string };
  if (!result?.messageId) throw new Error("Brevo did not return a message ID");
  return result.messageId;
}
