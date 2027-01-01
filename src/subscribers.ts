import { CosmosClient, type Container } from "@azure/cosmos";
import { DefaultAzureCredential } from "@azure/identity";
import { createHash } from "node:crypto";

let client: CosmosClient;

export function getLoanState() {
  const { COSMOS_ENDPOINT, COSMOS_DATABASE } = process.env;
  if (!COSMOS_ENDPOINT || !COSMOS_DATABASE) {
    throw new Error("Missing Cosmos DB settings for availability alerts");
  }

  client ??= new CosmosClient({
    endpoint: COSMOS_ENDPOINT,
    aadCredentials: new DefaultAzureCredential(),
  });
  return client.database(COSMOS_DATABASE).container("loan-state");
}

export async function getSubscriberIds(container: Container, poolId: string, modelId: string) {
  const { resources } = await container.items.query<string>({
    query: `SELECT VALUE c.studentId FROM c
            WHERE c.type = "subscription" AND c.modelId = @modelId`,
    parameters: [{ name: "@modelId", value: modelId }],
  }, { partitionKey: poolId }).fetchAll();

  return new Set(resources.filter(id => typeof id === "string" && id.trim()));
}

export function studentRef(id: string) {
  return createHash("sha256").update(id).digest("hex").slice(0, 16);
}

export async function getSubscriberRefs(container: Container, poolId: string, modelId: string) {
  const ids = await getSubscriberIds(container, poolId, modelId);
  return new Set(Array.from(ids, studentRef));
}
