import type { Container } from "@azure/cosmos";
import { createHash } from "node:crypto";
import { BrevoRejection, checkBrevoSettings, sendBrevoEmail } from "./brevo";
import { createAvailabilityEmail, createLoanEmail } from "./loan-email";
import type { readLoanEvent } from "./loan-event";
import { createStudentEmailLookup } from "./student-email";
import { getSubscriberIds, studentRef } from "./subscribers";

type LoanEvent = ReturnType<typeof readLoanEvent>;

async function getBorrower(state: Container, event: LoanEvent) {
  const { resource: loan } = await state.item(event.reservationId, event.poolId).read();
  if (loan?.type !== "reservation" || loan.id !== event.reservationId || loan.poolId !== event.poolId ||
      loan.modelId !== event.modelId || loan.deviceId !== event.deviceId ||
      typeof loan.studentId !== "string" || studentRef(loan.studentId) !== event.studentRef) {
    throw new Error("Loan event does not match the reservation");
  }

  const matches = event.type === "collected"
    ? (loan.status === "collected" || loan.status === "returned") &&
      loan.collectedAt === event.collectedAt && loan.dueAt === event.dueAt
    : loan.status === "returned" && loan.returnedAt === event.returnedAt;
  if (!matches) throw new Error("Loan status or dates do not match");
  return loan.studentId;
}

export function createLoanDelivery(state: Container, settings: NodeJS.ProcessEnv, request = fetch) {
  checkBrevoSettings(settings);
  const getVerifiedEmail = createStudentEmailLookup(settings, request);
  const deliveries = state.database.container("email-deliveries");

  async function deliver(event: LoanEvent, studentId: string, alert: boolean) {
    const { poolId, reservationId } = event;
    const kind = alert ? "availability" : event.type;
    const id = createHash("sha256").update(JSON.stringify([poolId, reservationId, kind, studentId])).digest("hex");
    const item = deliveries.item(id, poolId);
    const { resource } = await item.read();
    if (resource?.status === "accepted") return;
    if (resource) throw new Error("Email delivery needs review");

    const to = await getVerifiedEmail(studentId);
    if (!to || /\.invalid$/i.test(to)) return;
    const email = alert
      ? createAvailabilityEmail(event.modelId, studentRef(studentId))
      : createLoanEmail(event);

    // Only one queue invocation can create the claim, even with concurrent retries.
    const claim = { id, poolId, kind, status: "pending" };
    await deliveries.items.create(claim);
    try {
      await sendBrevoEmail({ ...email, to }, settings, request);
    } catch (error) {
      // A timeout may happen after acceptance. Never resend an uncertain delivery.
      if (error instanceof BrevoRejection) await item.delete();
      throw error;
    }
    await item.replace({ ...claim, status: "accepted" });
  }

  return async function deliverLoanEmails(event: LoanEvent) {
    const borrower = await getBorrower(state, event);
    let failures = 0;
    async function attempt(studentId: string, alert: boolean) {
      try {
        await deliver(event, studentId, alert);
      } catch {
        failures++;
      }
    }

    await attempt(borrower, false);
    if (event.type === "returned") {
      const subscribers = await getSubscriberIds(state, event.poolId, event.modelId);
      for (const id of subscribers) await attempt(id, true);
    }
    if (failures) throw new Error(`Failed or pending emails: ${failures}`);
  };
}
