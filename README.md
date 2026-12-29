# Device notifications

This Azure Functions application will process messages from an Azure Storage
Queue and send email notifications relating to device availability, pickups and
returns. Currently it only provides a health check capability. It may be
executed separately from the loan API.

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
