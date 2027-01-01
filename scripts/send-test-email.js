const fs = require("node:fs");
const path = require("node:path");
const { sendBrevoEmail } = require("../dist/src/brevo.js");

async function main() {
  const file = path.join(__dirname, "..", "local.settings.json");
  const { Values } = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  await sendBrevoEmail({
    to: Values.BREVO_SENDER_EMAIL,
    subject: "Device Loans - Brevo delivery test",
    body: "This is a test email from Device Loans. No reservation or loan has been created.",
  }, Values);
  console.log("Brevo accepted the test email and returned a message ID.");
}

main().catch(error => {
  console.error(error.message.startsWith("Brevo ") ? error.message : "Check local settings and connectivity before retrying.");
  process.exitCode = 1;
});
