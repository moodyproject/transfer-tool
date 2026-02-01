import { z } from "zod";

export const runtime = "nodejs";

import { getPrisma } from "@/lib/db";
import { apiError, getUserIdFromRequest, handleRouteError, json } from "@/lib/api";

const BodySchema = z
  .object({
    name: z.string().trim().min(1),
    // accept either naming convention
    fromInstitutionId: z.string().trim().min(1).optional(),
    toInstitutionId: z.string().trim().min(1).optional(),
    sourceInstitutionId: z.string().trim().min(1).optional(),
    targetInstitutionId: z.string().trim().min(1).optional(),
  })
  .refine((v) => v.fromInstitutionId || v.sourceInstitutionId, {
    message: "Missing fromInstitutionId (or sourceInstitutionId)",
    path: ["fromInstitutionId"],
  })
  .refine((v) => v.toInstitutionId || v.targetInstitutionId, {
    message: "Missing toInstitutionId (or targetInstitutionId)",
    path: ["toInstitutionId"],
  });

export async function POST(req: Request) {
  try {
    const userId = getUserIdFromRequest(req);
    if (!userId) return apiError(401, "Unauthorized");

    const prisma = getPrisma();

    const body = BodySchema.parse(await req.json());

    const sourceInstitutionId = body.sourceInstitutionId ?? body.fromInstitutionId!;
    const targetInstitutionId = body.targetInstitutionId ?? body.toInstitutionId!;

    const plan = await prisma.plan.create({
      data: {
        userId,
        name: body.name,
        sourceInstitutionId,
        targetInstitutionId,
      },
    });

    return json({ plan }, { status: 201 });
  } catch (err) {
    return handleRouteError(err);
  }
}
