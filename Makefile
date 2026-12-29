.PHONY: start install build test

start:
	FUNCTIONS_WORKER_RUNTIME=node AzureWebJobsSecretStorageType=files npm start

install:
	npm ci

build:
	npm run build

test:
	npm test
