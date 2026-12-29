function validDate(value: unknown): value is string {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

export function readLoanEvent(message: unknown) {
  const data = typeof message === "string" ? JSON.parse(message) : message;
  if (!data || ![data.poolId, data.reservationId, data.modelId, data.deviceId].every(
    value => typeof value === "string" && value.trim() && !/[\r\n]/.test(value)
  ) || typeof data.studentRef !== "string" || !/^[a-f0-9]{16}$/.test(data.studentRef)) {
    throw new Error("Invalid loan event");
  }

  const { poolId, reservationId, modelId, deviceId, studentRef } = data;
  const loan = { poolId, reservationId, modelId, deviceId, studentRef };
  if (data.type === "collected" && validDate(data.collectedAt) && validDate(data.dueAt)
      && Date.parse(data.dueAt) > Date.parse(data.collectedAt)) {
    return { ...loan, type: "collected", collectedAt: data.collectedAt, dueAt: data.dueAt } as const;
  }
  if (data.type === "returned" && validDate(data.returnedAt)) {
    return { ...loan, type: "returned", returnedAt: data.returnedAt } as const;
  }
  throw new Error("Invalid loan event type or dates");
}
