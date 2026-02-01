import { PrismaClient, Prisma } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import fs from "fs";
import path from "path";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

const DATA_DIR = path.join(process.cwd(), "data", "illinois");

type SeedInstitution = {
  id: string;
  name: string;
  shortName?: string | null;
  state?: string | null;
  type?: string;
};

type SeedCourse = {
  id: string;
  institutionId: string;
  code: string;
  title: string;
  credits?: number | string | null;
};

type SeedEquivalency = {
  id: string;
  sourceInstitutionId: string;
  targetInstitutionId: string;
  sourceCourseId: string;
  targetCourseId?: string | null;
  equivalencyType?: string;
  creditsTransferred?: number | string | null;
};

function loadJson<T>(filename: string): T {
  const raw = fs.readFileSync(path.join(DATA_DIR, filename), "utf-8");
  return JSON.parse(raw) as T;
}

async function main() {
  console.log("Loading Illinois data...");

  const institutions = loadJson<SeedInstitution[]>("institutions.json");
  const courses = loadJson<SeedCourse[]>("courses.json");
  const equivalencies = loadJson<SeedEquivalency[]>("equivalencies.json");

  console.log(`Found: ${institutions.length} institutions, ${courses.length} courses, ${equivalencies.length} equivalencies`);

  const institutionIds = institutions.map((i) => i.id);

  // Delete existing Illinois data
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

  // Create source record
  await prisma.source.deleteMany({
    where: { name: "Illinois Articulation Initiative (IAI)" },
  });

  const source = await prisma.source.create({
    data: {
      type: "OTHER",
      name: "Illinois Articulation Initiative (IAI)",
      url: "https://imanage.itransfer.org",
      notes: "Scraped from iTransfer/IAI system.",
    },
  });

  // Insert institutions
  await prisma.institution.createMany({
    data: institutions.map((i) => ({
      id: i.id,
      name: i.name,
      shortName: i.shortName || null,
      state: i.state || "IL",
      type: (i.type as any) || "OTHER",
    })),
    skipDuplicates: true,
  });

  // Insert courses
  await prisma.course.createMany({
    data: courses.map((c) => ({
      id: c.id,
      institutionId: c.institutionId,
      code: c.code,
      title: c.title,
      credits: c.credits ? new Prisma.Decimal(Number(c.credits) || 3) : new Prisma.Decimal(3),
    })),
    skipDuplicates: true,
  });

  // Insert equivalencies
  await prisma.equivalency.createMany({
    data: equivalencies.map((e) => ({
      id: e.id,
      sourceInstitutionId: e.sourceInstitutionId,
      targetInstitutionId: e.targetInstitutionId,
      sourceCourseId: e.sourceCourseId,
      targetCourseId: e.targetCourseId || null,
      equivalencyType: (e.equivalencyType as any) || "EXACT",
      creditsTransferred: e.creditsTransferred 
        ? new Prisma.Decimal(Number(e.creditsTransferred) || 3) 
        : new Prisma.Decimal(3),
      sourceId: source.id,
    })),
    skipDuplicates: true,
  });

  console.log(`Illinois seed complete: institutions=${institutions.length} courses=${courses.length} equivalencies=${equivalencies.length}`);

  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
