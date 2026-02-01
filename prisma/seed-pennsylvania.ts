import { PrismaClient, Prisma } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import fs from "fs";
import path from "path";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

const DATA_DIR = path.join(process.cwd(), "data", "pennsylvania");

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
  console.log("Loading Pennsylvania data...");

  const institutions = loadJson<SeedInstitution[]>("institutions.json");
  const courses = loadJson<SeedCourse[]>("courses.json");
  const equivalencies = loadJson<SeedEquivalency[]>("equivalencies.json");

  console.log(`Found: ${institutions.length} institutions, ${courses.length} courses, ${equivalencies.length} equivalencies`);

  const institutionIds = new Set(institutions.map((i) => i.id));
  
  // Delete existing PA data
  await prisma.equivalency.deleteMany({
    where: {
      OR: [
        { sourceInstitutionId: { in: Array.from(institutionIds) } },
        { targetInstitutionId: { in: Array.from(institutionIds) } },
      ],
    },
  });

  await prisma.course.deleteMany({
    where: { institutionId: { in: Array.from(institutionIds) } },
  });

  await prisma.institution.deleteMany({
    where: { id: { in: Array.from(institutionIds) } },
  });

  // Create source record
  await prisma.source.deleteMany({
    where: { name: "PA College Transfer (PA TRAC)" },
  });

  const source = await prisma.source.create({
    data: {
      type: "OTHER",
      name: "PA College Transfer (PA TRAC)",
      url: "https://collegetransfer.pa.gov",
      notes: "Scraped from PA TRAC system.",
    },
  });

  // Insert institutions
  await prisma.institution.createMany({
    data: institutions.map((i) => ({
      id: i.id,
      name: i.name,
      shortName: i.shortName || null,
      state: i.state || "PA",
      type: (i.type as any) || "OTHER",
    })),
    skipDuplicates: true,
  });

  const validCourses = courses.filter(c => institutionIds.has(c.institutionId));
  console.log(`Filtered courses: ${courses.length} -> ${validCourses.length}`);

  // Deduplicate courses by institutionId + code
  const courseMap = new Map<string, SeedCourse>(); // Key: instId:code -> Course
  const idMap = new Map<string, string>(); // Key: oldId -> canonicalId

  for (const c of validCourses) {
    const key = `${c.institutionId}:${c.code}`;
    if (!courseMap.has(key)) {
      courseMap.set(key, c);
      idMap.set(c.id, c.id);
    } else {
      // Duplicate found, map old ID to existing canonical ID
      const existing = courseMap.get(key)!;
      idMap.set(c.id, existing.id);
    }
  }

  const uniqueCourses = Array.from(courseMap.values());
  console.log(`Deduplicated courses: ${validCourses.length} -> ${uniqueCourses.length}`);

  // Insert courses
  await prisma.course.createMany({
    data: uniqueCourses.map((c) => ({
      id: c.id,
      institutionId: c.institutionId,
      code: c.code,
      title: c.title,
      credits: c.credits ? new Prisma.Decimal(Number(c.credits) || 0) : new Prisma.Decimal(0),
    })),
    skipDuplicates: true,
  });

  const validCourseIds = new Set(uniqueCourses.map(c => c.id));
  
  // Remap equivalencies to use canonical course IDs
  const validEquivalencies = equivalencies
    .map(e => ({
      ...e,
      sourceCourseId: idMap.get(e.sourceCourseId) || e.sourceCourseId,
      targetCourseId: e.targetCourseId ? (idMap.get(e.targetCourseId) || e.targetCourseId) : null,
    }))
    .filter((e) => validCourseIds.has(e.sourceCourseId));

  console.log(`Filtered equivalencies: ${equivalencies.length} -> ${validEquivalencies.length}`);

  // Insert equivalencies
  await prisma.equivalency.createMany({
    data: validEquivalencies.map((e) => ({
      id: e.id,
      sourceInstitutionId: e.sourceInstitutionId,
      targetInstitutionId: e.targetInstitutionId,
      sourceCourseId: e.sourceCourseId,
      targetCourseId: e.targetCourseId || null,
      equivalencyType: (e.equivalencyType as any) || "EXACT",
      creditsTransferred: e.creditsTransferred 
        ? new Prisma.Decimal(Number(e.creditsTransferred) || 0) 
        : new Prisma.Decimal(0),
      sourceId: source.id,
    })),
    skipDuplicates: true,
  });

  console.log(`PA seed complete`);

  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
