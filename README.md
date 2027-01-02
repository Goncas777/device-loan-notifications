# Device notifications

This Azure Functions app processes device loan events independently of the loan API.

## Loan events

For Azurite, set `LOAN_QUEUE_STORAGE` on both hosts to the same connection
string. On Azure, point `LOAN_QUEUE_STORAGE__queueServiceUri` on both apps
to the same queue service. Set `LOAN_QUEUE_STORAGE__credential` to
`managedidentity` and `LOAN_QUEUE_STORAGE__clientId` to the client ID of
each app's managed identity. Give the worker permission to read and process
messages. The API publishes to `device-loan-events` after a
successful collection or return. Each event includes the reservation,
pool, model and device IDs, a student reference and the times recorded
by the API. Omit the queue connection settings to run health checks only.

## Deploying to Test

A push to `main` builds and tests the project before publishing the Linux
package to the `Test` Function App. Restrict its GitHub environment to
`main` and federate a dedicated Azure identity for the matching repository
and environment. Use the repository's OIDC subject with owner and repository
IDs when GitHub emits it in that format.

Set `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`,
`AZURE_RESOURCE_GROUP` and `AZURE_FUNCTIONAPP_NAME` in `Test`. The identity
needs OneDeploy and verification access to this Function App, plus read
access to its Flex Consumption plan.

The workflow checks `EMAIL_MODE=mock` before publishing and checks health and the registered queue trigger after publishing.

## Mock emails

The queue trigger logs a plain text preview marked `[Mock email]`.
A collection confirms when the student picked up the device and when
it is due back. A return confirms when the device was received. All
times are UTC. Both previews use the same fictitious address for a given
student, derived from a shortened hash of the Auth0 user ID. No email
is sent. Use test data when inspecting these logs.

For local testing, start Azurite and set `AzureWebJobsStorage` on the
notifications host. Use `UseDevelopmentStorage=true` for both settings
when both hosts share Azurite's network namespace. In separate containers,
use storage connection strings that point to the same reachable Azurite
service. Keep connection strings out of Git.

## Availability alerts

When a device is returned, the queue trigger reads the current subscriptions
for that model in the same campus partition of `loan-state`. It logs one
mock alert per subscriber. Subscriptions remain active until cancelled.
Collection events only generate a confirmation for the borrower.

Set `COSMOS_ENDPOINT` and `COSMOS_DATABASE` to the same values as the
loan API. In the notifications container run `az login` with an account
that can read the container. In Azure, grant the app's managed identity
the Cosmos DB Built-in Data Reader role on `loan-state`.

In mock mode, if both settings are absent, the service logs a warning on returns and
only generates the borrower's confirmation. If the lookup fails, the
queue trigger fails so the message can be retried.

## Locally

Open this repo in a Dev Container. Node.js 22 and Azure Functions Core Tools
4 are provided. From the project directory execute the following in a Bash
shell.

```bash
npm ci
FUNCTIONS_WORKER_RUNTIME=node AzureWebJobsSecretStorageType=files npm start
```

You can also run `make install` once and `make start` to launch the service.
Use `make build` to compile it or `make test` in a second terminal while it is running.

Two environment variables enable execution of the health check without needing
to provide a local settings file (`local.settings.json`) or connect to Azure.
`npm start` then builds the TypeScript and hosts the application on
port 7072. The loan API is hosted on port 7071.

## Testing

After starting the host and confirming that it lists the health endpoint,
keep it running. In another terminal (still within the Dev Container), enter:

```bash
curl -i http://localhost:7072/api/health
```

You should receive a 200 OK reply containing:

```json
{"status":"ok","service":"device-loan-notifications"}
```

In the second terminal execute:

```bash
npm test
```

This verifies both the HTTP return code and data – including the service
name – from the service. [.github/workflows/ci.yml](.github/workflows/ci.yml)
defines a CI pipeline which builds this project, starts the host and executes
this test on pull requests targeting `main` and pushes to `main`.

## Brevo delivery test

Set BREVO_API_KEY, BREVO_SENDER_NAME and BREVO_SENDER_EMAIL under Values in
local.settings.json. Use a verified sender and keep the key out of Git.

Run `npm run build` then `node scripts/send-test-email.js` to send one real
email to the sender's own address. This manual test bypasses mock mode.
A message ID confirms acceptance by Brevo. Check delivery in the transactional
logs or inbox.

## Queue delivery

Leave `EMAIL_MODE=mock` for development. Only the exact value `brevo`
enables real delivery. Use an isolated queue and controlled accounts for
testing. Switching modes also affects messages already waiting in the queue.

Real delivery requires the Brevo and Auth0 settings below and above, read
access to `loan-state` and a separate Cosmos container `email-deliveries`
in the same database, partitioned by `/poolId`. Grant the worker read,
create, replace and delete access to delivery records only. The worker
checks the reservation against the event and looks up verified addresses
in Auth0. Missing users and unverified addresses are skipped.

Each reservation, notification type and student has a unique delivery
record. Accepted messages are skipped on retry. Auth0 failures and explicit
Brevo client rejections such as HTTP 429 allow another attempt. A timeout,
server error or interrupted send leaves a pending record. Check Brevo's
transactional history before resolving it or replaying a failed message.
Review exhausted retries in `device-loan-events-poison`. Acceptance does
not prove delivery. Return alerts use current subscriptions on each attempt.

## Rehearsing a loan cycle

Run `npm run build` and `node --test test/delivery.test.js`. The offline
rehearsal calls the queue handler with fake Cosmos, Auth0 and Brevo responses.
It replays collection and return for a borrower subscribed to the same model.
Expect three accepted requests in memory, including one availability alert.
No live credentials, running host or queue are needed.

For a read-only check with the development database and Auth0, run
`node scripts/rehearse-emails.js DEVICE_ID COLLECTION_MINUTE RETURN_MINUTE`
after building. Both times are UTC in `YYYY-MM-DDTHH:mm` format.
Use a completed test loan in `main-campus` with the borrower as the
only subscriber and their verified address matching the configured sender.
The script requires mock mode. It reconstructs both events without consuming
the queue, checks the Brevo payloads locally and replays the events using
in-memory delivery records. It cannot verify delivery or Cosmos write access.

For a separately authorised live test, keep the development host in mock
mode. Use an isolated empty queue and test partition with a fresh reservation,
one controlled verified borrower and only that borrower subscribed. Confirm
the worker can write delivery records before starting. Limit the run to
three emails and stop on unexpected recipients or pending records. Check
acceptance against delivery in Brevo before considering any retry.

## Student email lookup

Create a separate Auth0 machine-to-machine application for notifications.
Grant only read:users on the Auth0 Management API. This permission can read
users across the tenant. Keep its credentials on the server.

In local.settings.json, set AUTH0_DOMAIN (hostname only),
AUTH0_MANAGEMENT_CLIENT_ID and AUTH0_MANAGEMENT_CLIENT_SECRET under Values.
Run `npm run build` then `node scripts/check-student-email.js "auth0|TEST_USER_ID"`
with a test student's full Auth0 ID. The check reports whether a verified
email exists without printing the address or sending a message.
