import fs from "fs";
import path from "path";
import { PrismaClient, Prisma } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

type InstitutionSeed = {
  ipedsCode: string;
  assistId: number;
  name: string;
  shortName?: string | null;
  state?: string;
  country?: string;
  type:
    | "COMMUNITY_COLLEGE"
    | "STATE_UNIVERSITY"
    | "PRIVATE_UNIVERSITY"
    | "TECHNICAL_COLLEGE"
    | "FOR_PROFIT"
    | "OTHER";
  website?: string | null;
  isActive?: boolean;
};

type CourseSeed = {
  institutionIpedsCode: string;
  code: string;
  title: string;
  description?: string | null;
  credits: string; // decimal string
  minCredits?: string | null;
  maxCredits?: string | null;
  department?: string | null;
  level?:
    | "REMEDIAL"
    | "LOWER_DIVISION"
    | "UPPER_DIVISION"
    | "GRADUATE"
    | "PROFESSIONAL"
    | null;
  isActive?: boolean;
};

type EquivalencySeed = {
  sourceInstitutionIpedsCode: string;
  targetInstitutionIpedsCode: string;
  sourceCourseCode: string;
  targetCourseCode: string;
  creditsTransferred: string;
  equivalencyType:
    | "EXACT"
    | "PARTIAL"
    | "ELECTIVE"
    | "CONDITIONAL"
    | "SERIES"
    | "NO_CREDIT";
  electiveCategory?: string | null;
  minimumGrade?: string | null;
  notes?: string | null;
  sourceUrl?: string | null;
};

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

async function main() {
  const dataDir = path.join(process.cwd(), "data", "california");

  const institutions = JSON.parse(
    fs.readFileSync(path.join(dataDir, "institutions.json"), "utf8")
  ) as InstitutionSeed[];
  const courses = JSON.parse(
    fs.readFileSync(path.join(dataDir, "courses.json"), "utf8")
  ) as CourseSeed[];
  const equivalencies = JSON.parse(
    fs.readFileSync(path.join(dataDir, "equivalencies.json"), "utf8")
  ) as EquivalencySeed[];

  const existingSource = await prisma.source.findFirst({
    where: { type: "ASSIST", name: "ASSIST.org (California scrape)" },
  });

  const source = existingSource
    ? await prisma.source.update({
        where: { id: existingSource.id },
        data: {
          url: "https://assist.org",
          notes:
            "Seeded from ASSIST.org legacy artifacts (PDF) via automated scraper. Course-to-course rows parsed from articulation agreements.",
        },
      })
    : await prisma.source.create({
        data: {
          type: "ASSIST",
          name: "ASSIST.org (California scrape)",
          url: "https://assist.org",
          notes:
            "Seeded from ASSIST.org legacy artifacts (PDF) via automated scraper. Course-to-course rows parsed from articulation agreements.",
        },
      });

  // Institutions
  for (const inst of institutions) {
    await prisma.institution.upsert({
      where: { ipedsCode: inst.ipedsCode },
      update: {
        name: inst.name,
        shortName: inst.shortName ?? undefined,
        state: inst.state ?? "CA",
        country: inst.country ?? "US",
        type: inst.type,
        website: inst.website ?? undefined,
        isActive: inst.isActive ?? true,
      },
      create: {
        ipedsCode: inst.ipedsCode,
        name: inst.name,
        shortName: inst.shortName ?? undefined,
        state: inst.state ?? "CA",
        country: inst.country ?? "US",
        type: inst.type,
        website: inst.website ?? undefined,
        isActive: inst.isActive ?? true,
      },
    });
  }

  const dbInstitutions = await prisma.institution.findMany({
    where: { ipedsCode: { in: institutions.map((i) => i.ipedsCode) } },
    select: { id: true, ipedsCode: true },
  });

  const instIdByIpeds = new Map(dbInstitutions.map((i) => [i.ipedsCode!, i.id]));

  // Courses (upsert by institutionId+code)
  for (const c of courses) {
    const institutionId = instIdByIpeds.get(c.institutionIpedsCode);
    if (!institutionId) continue;

    await prisma.course.upsert({
      where: {
        institutionId_code: {
          institutionId,
          code: c.code,
        },
      },
      update: {
        title: c.title,
        description: c.description ?? undefined,
        credits: new Prisma.Decimal(c.credits),
        minCredits: c.minCredits ? new Prisma.Decimal(c.minCredits) : undefined,
        maxCredits: c.maxCredits ? new Prisma.Decimal(c.maxCredits) : undefined,
        department: c.department ?? undefined,
        level: c.level ?? undefined,
        isActive: c.isActive ?? true,
      },
      create: {
        institutionId,
        code: c.code,
        title: c.title,
        description: c.description ?? undefined,
        credits: new Prisma.Decimal(c.credits),
        minCredits: c.minCredits ? new Prisma.Decimal(c.minCredits) : undefined,
        maxCredits: c.maxCredits ? new Prisma.Decimal(c.maxCredits) : undefined,
        department: c.department ?? undefined,
        level: c.level ?? undefined,
        isActive: c.isActive ?? true,
      },
    });
  }

  const dbCourses = await prisma.course.findMany({
    where: {
      institution: { ipedsCode: { in: institutions.map((i) => i.ipedsCode) } },
    },
    select: { id: true, code: true, institution: { select: { ipedsCode: true } } },
  });

  const courseIdByInstAndCode = new Map<string, string>();
  for (const c of dbCourses) {
    const key = `${c.institution.ipedsCode}::${c.code}`;
    courseIdByInstAndCode.set(key, c.id);
  }

  // Equivalencies (createMany skipDuplicates)
  const equivRows: Prisma.EquivalencyCreateManyInput[] = [];

  for (const e of equivalencies) {
    const sourceInstitutionId = instIdByIpeds.get(e.sourceInstitutionIpedsCode);
    const targetInstitutionId = instIdByIpeds.get(e.targetInstitutionIpedsCode);
    if (!sourceInstitutionId || !targetInstitutionId) continue;

    const sourceCourseId = courseIdByInstAndCode.get(
      `${e.sourceInstitutionIpedsCode}::${e.sourceCourseCode}`
    );
    const targetCourseId = courseIdByInstAndCode.get(
      `${e.targetInstitutionIpedsCode}::${e.targetCourseCode}`
    );
    if (!sourceCourseId || !targetCourseId) continue;

    equivRows.push({
      sourceInstitutionId,
      targetInstitutionId,
      sourceCourseId,
      targetCourseId,
      creditsTransferred: new Prisma.Decimal(e.creditsTransferred),
      equivalencyType: e.equivalencyType,
      electiveCategory: e.electiveCategory ?? undefined,
      minimumGrade: e.minimumGrade ?? undefined,
      notes:
        (e.notes ?? "") +
        (e.sourceUrl ? `\nSource PDF: ${e.sourceUrl}` : ""),
      sourceId: source.id,
      isVerified: false,
    });
  }

  for (const batch of chunk(equivRows, 500)) {
    await prisma.equivalency.createMany({ data: batch, skipDuplicates: true });
  }

  console.log(
    `California seed complete: institutions=${institutions.length} courses=${courses.length} equivalencies=${equivRows.length}`
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
