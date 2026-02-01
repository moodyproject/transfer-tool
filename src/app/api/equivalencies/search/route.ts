import { z } from "zod";

export const runtime = "nodejs";

import { getPrisma } from "@/lib/db";
import { handleRouteError, json } from "@/lib/api";

const QuerySchema = z.object({
  sourceInstitutionId: z.string().min(1),
  targetInstitutionId: z.string().min(1),
  q: z.string().trim().optional(),
  limit: z.coerce.number().int().min(1).max(50).optional().default(25),
});

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const params = QuerySchema.parse({
      sourceInstitutionId: url.searchParams.get("sourceInstitutionId"),
      targetInstitutionId: url.searchParams.get("targetInstitutionId"),
      q: url.searchParams.get("q") ?? undefined,
      limit: url.searchParams.get("limit") ?? undefined,
    });

    const q = params.q?.length ? params.q : undefined;

    const prisma = getPrisma();

    const items = await prisma.equivalency.findMany({
      where: {
        sourceInstitutionId: params.sourceInstitutionId,
        targetInstitutionId: params.targetInstitutionId,
        ...(q
          ? {
              OR: [
                { sourceCourse: { code: { contains: q, mode: "insensitive" } } },
                { sourceCourse: { title: { contains: q, mode: "insensitive" } } },
                { targetCourse: { code: { contains: q, mode: "insensitive" } } },
                { targetCourse: { title: { contains: q, mode: "insensitive" } } },
              ],
            }
          : {}),
      },
      orderBy: [{ updatedAt: "desc" }],
      take: params.limit,
      select: {
        id: true,
        equivalencyType: true,
        creditsTransferred: true,
        minimumGrade: true,
        notes: true,
        isVerified: true,
        sourceCourse: { select: { id: true, code: true, title: true, credits: true } },
        targetCourse: { select: { id: true, code: true, title: true, credits: true } },
      },
    });

    return json({ items });
  } catch (err) {
    return handleRouteError(err);
  }
}
