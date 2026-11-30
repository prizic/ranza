export interface HealthPayload {
  application: string;
  status: "ok";
  timestamp: string;
}

/** The liveness answer: this process is running and can answer a request. */
export function createHealthPayload(
  application: string,
  now: Date = new Date(),
): HealthPayload {
  return { application, status: "ok", timestamp: now.toISOString() };
}
