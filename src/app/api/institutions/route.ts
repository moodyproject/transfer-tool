import { z } from "zod";

export const runtime = "nodejs";

import { getPrisma } from "@/lib/db";
import { handleRouteError, json } from "@/lib/api";

const QuerySchema = z.object({
  q: z.string().trim().optional(),
  limit: z.coerce.number().int().min(1).max(500).optional().default(20),
});

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const params = QuerySchema.parse({
      q: url.searchParams.get("q") ?? undefined,
      limit: url.searchParams.get("limit") ?? undefined,
    });

    const prisma = getPrisma();

    const where = params.q
      ? {
          isActive: true,
          OR: [
            { name: { contains: params.q, mode: "insensitive" as const } },
            { shortName: { contains: params.q, mode: "insensitive" as const } },
          ],
        }
      : { isActive: true };

    const items = await prisma.institution.findMany({
      where,
      orderBy: [{ name: "asc" }],
      take: params.limit,
      select: { id: true, name: true, shortName: true, state: true, type: true },
    });

    return json({ items });
  } catch (err) {
    return handleRouteError(err);
  }
}
