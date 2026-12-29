import { app } from "@azure/functions";
import { readLoanEvent } from "../loan-event";
import { createAvailabilityEmail, createLoanEmail } from "../loan-email";
import { getLoanState, getSubscriberRefs } from "../subscribers";

if (process.env.LOAN_QUEUE_STORAGE) {
  app.storageQueue("loanEvents", {
    queueName: "device-loan-events",
    connection: "LOAN_QUEUE_STORAGE",
    handler: async (message, context) => {
      const event = readLoanEvent(message);
      const emails = [createLoanEmail(event)];

      if (event.type === "returned") {
        if (!process.env.COSMOS_ENDPOINT && !process.env.COSMOS_DATABASE) {
          context.warn("Availability alerts are off. Cosmos DB is not configured.");
        } else {
          const subscribers = await getSubscriberRefs(getLoanState(), event.poolId, event.modelId);
          for (const ref of subscribers) {
            emails.push(createAvailabilityEmail(event.modelId, ref));
          }
        }
      }

      for (const email of emails) {
        context.log(`[Mock email] ${JSON.stringify(email)}`);
      }
    },
  });
}
