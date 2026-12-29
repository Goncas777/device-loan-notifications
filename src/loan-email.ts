import type { readLoanEvent } from "./loan-event";

function date(value: string) {
  return new Date(value).toLocaleString("en-GB", {
    dateStyle: "medium", timeStyle: "short", timeZone: "UTC",
  }) + " UTC";
}

export function createLoanEmail(event: ReturnType<typeof readLoanEvent>) {
  const to = `student-${event.studentRef}@example.invalid`;
  const device = `${event.modelId} (${event.deviceId})`;

  if (event.type === "collected") {
    return {
      to,
      subject: "Device collection confirmed",
      body: `You collected ${device} on ${date(event.collectedAt)}.\nPlease return it by ${date(event.dueAt)}.`,
    };
  }

  return {
    to,
    subject: "Device return confirmed",
    body: `We received ${device} on ${date(event.returnedAt)}. Your loan is now closed.`,
  };
}

export function createAvailabilityEmail(modelId: string, studentRef: string) {
  return {
    to: `student-${studentRef}@example.invalid`,
    subject: `Device available: ${modelId}`,
    body: `A ${modelId} has been returned. Check the device catalogue to see if you can reserve it.`,
  };
}
