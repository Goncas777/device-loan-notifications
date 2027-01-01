# Device notifications

This Azure Functions app processes device loan events independently of the loan API.

## Loan events

Set `LOAN_QUEUE_STORAGE` on both Function Apps to the same storage
connection string. The API publishes to `device-loan-events` after a
successful collection or return. Each event includes the reservation,
pool, model and device IDs, a student reference and the times recorded
by the API. Leave the setting unset for health checks only.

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

If both settings are absent, the service logs a warning on returns and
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
