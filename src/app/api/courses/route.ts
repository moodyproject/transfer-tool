import { Prisma } from "@prisma/client";
import { z } from "zod";

export const runtime = "nodejs";

import { getPrisma } from "@/lib/db";
import { apiError, handleRouteError, json } from "@/lib/api";

const QuerySchema = z
  .object({
    institutionId: z.string().min(1),
    q: z.string().trim().min(1).optional(),
    department: z.string().trim().min(1).optional(),
    creditsMin: z.coerce.number().min(0).optional(),
    creditsMax: z.coerce.number().min(0).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    offset: z.coerce.number().int().min(0).default(0),
  })
  .refine(
    (v) =>
      v.creditsMin === undefined || v.creditsMax === undefined || v.creditsMin <= v.creditsMax,
    { message: "creditsMin must be <= creditsMax", path: ["creditsMin"] },
  );

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const params = QuerySchema.parse(Object.fromEntries(url.searchParams.entries()));

    const prisma = getPrisma();

    const institution = await prisma.institution.findUnique({
      where: { id: params.institutionId },
      select: { id: true },
    });

    if (!institution) return apiError(404, "Institution not found");

    const where: Prisma.CourseWhereInput = {
      institutionId: params.institutionId,
      isActive: true,
      ...(params.department
        ? {
            department: {
              contains: params.department,
              mode: "insensitive" as const,
            },
          }
        : {}),
      ...(params.creditsMin !== undefined || params.creditsMax !== undefined
        ? {
            credits: {
              ...(params.creditsMin !== undefined
                ? { gte: new Prisma.Decimal(params.creditsMin) }
                : {}),
              ...(params.creditsMax !== undefined
                ? { lte: new Prisma.Decimal(params.creditsMax) }
                : {}),
            },
          }
        : {}),
      ...(params.q
        ? {
            OR: [
              { code: { contains: params.q, mode: "insensitive" as const } },
              { title: { contains: params.q, mode: "insensitive" as const } },
              { department: { contains: params.q, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.course.findMany({
        where,
        orderBy: [{ code: "asc" }],
        skip: params.offset,
        take: params.limit,
        select: { id: true, institutionId: true, code: true, title: true, credits: true, department: true },
      }),
      prisma.course.count({ where }),
    ]);

    return json({ items, total, limit: params.limit, offset: params.offset });
  } catch (err) {
    return handleRouteError(err);
  }
}
