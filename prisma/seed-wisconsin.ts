import { PrismaClient, Prisma } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import fs from "fs";
import path from "path";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

const DATA_DIR = path.join(process.cwd(), "data", "wisconsin");

type SeedInstitution = {
  id: string;
  name: string;
  shortName?: string | null;
  state?: string | null;
  country?: string;
  type:
    | "COMMUNITY_COLLEGE"
    | "STATE_UNIVERSITY"
    | "PRIVATE_UNIVERSITY"
    | "TECHNICAL_COLLEGE"
    | "FOR_PROFIT"
    | "OTHER";
  website?: string | null;
  sourceSystem?: string;
  sourceOrgId?: string;
};

type SeedCourse = {
  id: string;
  institutionId: string;
  code: string;
  title: string;
  description?: string | null;
  credits: number;
  department?: string | null;
  level?: "REMEDIAL" | "LOWER_DIVISION" | "UPPER_DIVISION" | "GRADUATE" | "PROFESSIONAL" | null;
  isActive?: boolean;
};

type SeedEquivalency = {
  id: string;
  sourceInstitutionId: string;
  targetInstitutionId: string;
  sourceCourseId: string;
  targetCourseId?: string | null;
  creditsTransferred: number;
  equivalencyType: "EXACT" | "PARTIAL" | "ELECTIVE" | "CONDITIONAL" | "SERIES" | "NO_CREDIT";
  electiveCategory?: string | null;
  notes?: string | null;
  effectiveFrom?: string | null;
  effectiveUntil?: string | null;
  source?: {
    type?: "ASSIST" | "MANUAL" | "CSV_IMPORT" | "API" | "OTHER";
    name?: string;
    url?: string;
  };
};

function readJson<T>(fileName: string): T {
  const p = path.join(DATA_DIR, fileName);
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

async function main() {
  const institutions = readJson<SeedInstitution[]>("institutions.json");
  const courses = readJson<SeedCourse[]>("courses.json");
  const equivalencies = readJson<SeedEquivalency[]>("equivalencies.json");

  const institutionIds = institutions.map((i) => i.id);

  // Delete existing Wisconsin seed data (dependency-safe)
  await prisma.equivalency.deleteMany({
    where: {
      OR: [
        { sourceInstitutionId: { in: institutionIds } },
        { targetInstitutionId: { in: institutionIds } },
      ],
    },
  });

  await prisma.course.deleteMany({
    where: { institutionId: { in: institutionIds } },
  });

  await prisma.institution.deleteMany({
    where: { id: { in: institutionIds } },
  });

  // Delete existing WI source if exists, then create fresh
  await prisma.source.deleteMany({
    where: { name: "UWM Transfer Equivalency Database (TED)" },
  });
  
  const source = await prisma.source.create({
    data: {
      type: "OTHER",
      name: "UWM Transfer Equivalency Database (TED)",
      url: "https://web.uwm.edu/registrar/tools/ted",
      notes:
        "Scraped from UWM TED public endpoints (submitform/get/*). Unofficial; subject to change and date ranges.",
    },
  });

  // Institutions
  await prisma.institution.createMany({
    data: institutions.map((i) => ({
      id: i.id,
      name: i.name,
      shortName: i.shortName ?? null,
      state: i.state ?? null,
      country: i.country ?? "US",
      type: i.type,
      website: i.website ?? null,
      isActive: true,
    })),
    skipDuplicates: true,
  });

  // Courses: insert in batches (Postgres parameter limits)
  const BATCH = 1000;
  for (let i = 0; i < courses.length; i += BATCH) {
    const chunk = courses.slice(i, i + BATCH);
    await prisma.course.createMany({
      data: chunk.map((c) => ({
        id: c.id,
        institutionId: c.institutionId,
        code: c.code,
        title: c.title,
        description: c.description ?? null,
        credits: new Prisma.Decimal(c.credits.toFixed(2)),
        department: c.department ?? null,
        level: c.level ?? null,
        isActive: c.isActive ?? true,
      })),
      skipDuplicates: true,
    });
  }

  // Equivalencies
  for (let i = 0; i < equivalencies.length; i += BATCH) {
    const chunk = equivalencies.slice(i, i + BATCH);
    await prisma.equivalency.createMany({
      data: chunk.map((e) => ({
        id: e.id,
        sourceInstitutionId: e.sourceInstitutionId,
        targetInstitutionId: e.targetInstitutionId,
        sourceCourseId: e.sourceCourseId,
        targetCourseId: e.targetCourseId ?? null,
        creditsTransferred: new Prisma.Decimal(e.creditsTransferred.toFixed(2)),
        equivalencyType: e.equivalencyType,
        electiveCategory: e.electiveCategory ?? null,
        notes: e.notes ?? null,
        sourceId: source.id,
        effectiveFrom: e.effectiveFrom ? new Date(e.effectiveFrom) : null,
        effectiveUntil: e.effectiveUntil ? new Date(e.effectiveUntil) : null,
        isVerified: false,
      })),
      skipDuplicates: true,
    });
  }

  console.log("Wisconsin seed complete", {
    institutions: institutions.length,
    courses: courses.length,
    equivalencies: equivalencies.length,
  });
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
