import { z } from "zod";

export const runtime = "nodejs";

import { getPrisma } from "@/lib/db";
import { handleRouteError, json } from "@/lib/api";

const QuerySchema = z.object({
  // alias support: `courseId` or `sourceCourseId`
  courseId: z.string().trim().min(1).optional(),
  sourceCourseId: z.string().trim().min(1).optional(),

  // alias support: `toInstitutionId` or `targetInstitutionId`
  toInstitutionId: z.string().trim().min(1).optional(),
  targetInstitutionId: z.string().trim().min(1).optional(),

  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const query = QuerySchema.parse(Object.fromEntries(url.searchParams.entries()));

    const sourceCourseId = query.sourceCourseId ?? query.courseId;
    const targetInstitutionId = query.targetInstitutionId ?? query.toInstitutionId;

    if (!sourceCourseId) {
      return json(
        { error: { message: "Missing required query param: sourceCourseId (or courseId)" } },
        { status: 400 },
      );
    }

    if (!targetInstitutionId) {
      return json(
        { error: { message: "Missing required query param: targetInstitutionId (or toInstitutionId)" } },
        { status: 400 },
      );
    }

    const prisma = getPrisma();

    const where = {
      sourceCourseId,
      targetInstitutionId,
    };

    const [items, total] = await Promise.all([
      prisma.equivalency.findMany({
        where,
        orderBy: [{ isVerified: "desc" }, { updatedAt: "desc" }],
        skip: query.offset,
        take: query.limit,
        include: {
          sourceCourse: { include: { institution: true } },
          targetCourse: { include: { institution: true } },
          sourceInstitution: true,
          targetInstitution: true,
          source: true,
        },
      }),
      prisma.equivalency.count({ where }),
    ]);

    return json({ items, total, limit: query.limit, offset: query.offset });
  } catch (err) {
    return handleRouteError(err);
  }
}
