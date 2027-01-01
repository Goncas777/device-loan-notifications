import type { readLoanEvent } from "./loan-event";

// Queue events only carry the model ID.
const modelNames = new Map([
  ["apple-ipad-10", "Apple iPad 10th Generation"],
  ["dell-latitude-5440", "Dell Latitude 5440"],
]);

function date(value: string) {
  return new Date(value).toLocaleString("en-GB", {
    dateStyle: "medium", timeStyle: "short", timeZone: "UTC",
  }) + " UTC";
}

export function createLoanEmail(event: ReturnType<typeof readLoanEvent>) {
  const to = `student-${event.studentRef}@example.invalid`;
  const device = `${modelNames.get(event.modelId) ?? event.modelId} (${event.deviceId})`;

  if (event.type === "collected") {
    return {
      to,
      subject: "Device collection confirmed",
      body: `You collected the ${device} on ${date(event.collectedAt)}.\n\nPlease return it by ${date(event.dueAt)}.`,
    };
  }

  return {
    to,
    subject: "Device return confirmed",
    body: `You returned the ${device} on ${date(event.returnedAt)}.\n\nYour loan is now closed.`,
  };
}

export function createAvailabilityEmail(modelId: string, studentRef: string) {
  const model = modelNames.get(modelId) ?? modelId;
  return {
    to: `student-${studentRef}@example.invalid`,
    subject: `Availability update: ${model}`,
    body: `A device matching your alert has been returned.\n\nModel: ${model}\n\nCheck the catalogue to see if you can still reserve it.`,
  };
}
