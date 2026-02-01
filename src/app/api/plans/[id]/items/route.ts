import type { NextRequest } from "next/server";
import { z } from "zod";

export const runtime = "nodejs";

import { getPrisma } from "@/lib/db";
import { apiError, getUserIdFromRequest, handleRouteError, json } from "@/lib/api";

const PostBodySchema = z
  .object({
    type: z.enum(["SOURCE_COURSE", "TARGET_COURSE", "NOTE"]).optional(),
    courseId: z.string().trim().min(1).optional(),
    sortOrder: z.coerce.number().int().min(0).optional(),
    titleOverride: z.string().trim().min(1).optional(),
    creditsOverride: z.coerce.number().min(0).optional(),
    note: z.string().trim().min(1).optional(),
  })
  .refine((v) => v.courseId || v.titleOverride || v.note, {
    message: "Provide at least one of: courseId, titleOverride, note",
  });

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const userId = getUserIdFromRequest(req);
    if (!userId) return apiError(401, "Unauthorized");

    const { id: planId } = await params;

    const prisma = getPrisma();

    const plan = await prisma.plan.findUnique({ where: { id: planId } });
    if (!plan) return apiError(404, "Plan not found");
    if (plan.userId !== userId) return apiError(403, "Forbidden");

    const items = await prisma.planItem.findMany({
      where: { planId },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      include: {
        course: { include: { institution: true } },
      },
    });

    return json({ items });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const userId = getUserIdFromRequest(req);
    if (!userId) return apiError(401, "Unauthorized");

    const { id: planId } = await params;

    const prisma = getPrisma();

    const plan = await prisma.plan.findUnique({ where: { id: planId } });
    if (!plan) return apiError(404, "Plan not found");
    if (plan.userId !== userId) return apiError(403, "Forbidden");

    const body = PostBodySchema.parse(await req.json());

    const type = body.type ?? (body.courseId ? "SOURCE_COURSE" : "NOTE");

    const sortOrder =
      body.sortOrder ??
      (await prisma.planItem
        .aggregate({ where: { planId }, _max: { sortOrder: true } })
        .then((r) => (r._max.sortOrder ?? 0) + 1));

    try {
      const item = await prisma.planItem.create({
        data: {
          planId,
          type,
          courseId: body.courseId,
          sortOrder,
          titleOverride: body.titleOverride,
          note: body.note,
          creditsOverride:
            body.creditsOverride !== undefined ? body.creditsOverride.toString() : undefined,
        },
        include: { course: { include: { institution: true } } },
      });

      return json({ item }, { status: 201 });
    } catch (e: unknown) {
      // Unique constraint on (planId, sortOrder)
      if (typeof e === "object" && e && "code" in e && (e as { code?: string }).code === "P2002") {
        return apiError(409, "sortOrder already exists in plan");
      }
      throw e;
    }
  } catch (err) {
    return handleRouteError(err);
  }
}
