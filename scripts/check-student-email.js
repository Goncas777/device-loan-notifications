const { createStudentEmailLookup } = require("../dist/src/student-email.js");

async function main() {
  const { Values } = require("../local.settings.json");
  const lookup = createStudentEmailLookup(Values);
  const email = await lookup(process.argv[2]);
  console.log(email ? "Verified email found." : "No verified email found.");
}

main().catch(error => {
  console.error(/^(Auth0 |Invalid Auth0|Missing or invalid Auth0)/.test(error.message)
    ? error.message : "Could not check the student email.");
  process.exitCode = 1;
});
