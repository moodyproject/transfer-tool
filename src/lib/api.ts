import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { ZodError } from "zod";

export function json(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function apiError(status: number, message: string, details?: unknown) {
  return json(
    {
      error: {
        message,
        ...(details ? { details } : {}),
      },
    },
    { status },
  );
}

export function handleRouteError(err: unknown) {
  if (err instanceof ZodError) {
    return apiError(400, "Invalid request", err.flatten());
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    // https://www.prisma.io/docs/orm/reference/error-reference
    if (err.code === "P2025") return apiError(404, "Not found");
    return apiError(400, "Database error", { code: err.code, meta: err.meta });
  }

  if (err instanceof Error) {
    return apiError(500, err.message);
  }

  return apiError(500, "Unknown error");
}

export function getUserIdFromRequest(req: Request): string | null {
  // MVP: accept either `x-user-id` or a Bearer token containing the user id.
  const headerUserId = req.headers.get("x-user-id");
  if (headerUserId) return normalizeUserId(headerUserId);

  const auth = req.headers.get("authorization");
  if (!auth) return null;

  const m = auth.match(/^Bearer\s+(.+)$/i);
  if (!m) return null;
  return normalizeUserId(m[1]);
}

function normalizeUserId(value: string): string | null {
  const v = value.trim();
  return v.length ? v : null;
}
