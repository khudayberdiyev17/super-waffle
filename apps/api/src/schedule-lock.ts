import type { Prisma } from "@prisma/client";
// Shared by schedule creation/cancellation and assignment revocation across API processes.
export async function lockSchedule(tx: Prisma.TransactionClient) {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(63190742)::text`;
}
