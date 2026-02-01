import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

/**
 * Prisma client singleton (lazy).
 *
 * Next.js will evaluate route modules during `next build` ("collecting page data").
 * Instantiating PrismaClient at module scope can crash builds depending on the
 * Prisma engine configuration. We lazily create the client on first use.
 */
const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  pool?: Pool;
};

export function getPrisma() {
  if (globalForPrisma.prisma) return globalForPrisma.prisma;

  if (!globalForPrisma.pool) {
    globalForPrisma.pool = new Pool({ connectionString: process.env.DATABASE_URL });
  }
  const adapter = new PrismaPg(globalForPrisma.pool);
  const client = new PrismaClient({ adapter });

  if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = client;

  return client;
}
