import fs from "fs";
import path from "path";
import { PrismaClient, Prisma } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

type IvyInstitution = {
  id: string;
  name: string;
  shortName: string;
  type: string;
  location: {
    city: string;
    state: string;
    country: string;
  };
  transferPolicy: {
    acceptsTransferCredits: boolean;
    maxTransferCredits: number | null;
    minGradeForTransfer: string;
    apPolicy: {
      acceptsAP: boolean;
      minScore: number;
      notes: string;
    };
    ibPolicy: {
      acceptsIB: boolean;
      minScore: number;
      notes: string;
    };
  };
  website: string;
  registrarUrl: string;
};

type IvyCourse = {
  id: string;
  institutionId: string;
  code: string;
  name: string;
  credits: number;
  department: string;
};

type IvyEquivalency = {
  targetInstitutionId: string;
  sourceType: string;
  sourceExam?: string;
  sourceInstitution?: string;
  minScore?: number;
  targetCourseCode?: string;
  creditAwarded?: number;
  notes?: string;
};

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

// Generate fake IPEDS codes for Ivy League schools (since they're targets, not in ASSIST)
const ivyIpedsCodes: Record<string, string> = {
  harvard: "166027",
  yale: "130794",
  princeton: "186131",
  columbia: "190150",
  upenn: "215062",
  brown: "217156",
  dartmouth: "182670",
  cornell: "190415",
};

async function main() {
  const dataDir = path.join(process.cwd(), "data", "ivy-league");

  const institutionsData = JSON.parse(
    fs.readFileSync(path.join(dataDir, "institutions.json"), "utf8")
  ) as { institutions: IvyInstitution[]; metadata: unknown };

  const coursesData = JSON.parse(
    fs.readFileSync(path.join(dataDir, "courses.json"), "utf8")
  ) as { courses: IvyCourse[]; metadata: unknown };

  const equivalenciesData = JSON.parse(
    fs.readFileSync(path.join(dataDir, "equivalencies.json"), "utf8")
  ) as { equivalencies: IvyEquivalency[]; metadata: unknown };

  const institutions = institutionsData.institutions;
  const courses = coursesData.courses;
  const equivalencies = equivalenciesData.equivalencies;

  console.log(`Seeding ${institutions.length} Ivy League institutions...`);
  console.log(`Seeding ${courses.length} courses...`);
  console.log(`Seeding ${equivalencies.length} equivalencies...`);

  // Create source record
  const existingSource = await prisma.source.findFirst({
    where: { type: "MANUAL", name: "Ivy League Transfer Credit Policies" },
  });

  const source = existingSource
    ? await prisma.source.update({
        where: { id: existingSource.id },
        data: {
          url: "https://registrar.fas.harvard.edu",
          notes:
            "Scraped from official Ivy League registrar websites. Contains AP/IB credit policies and course equivalencies. Most Ivies give placement credit only, not graduation credit.",
        },
      })
    : await prisma.source.create({
        data: {
          type: "MANUAL",
          name: "Ivy League Transfer Credit Policies",
          url: "https://registrar.fas.harvard.edu",
          notes:
            "Scraped from official Ivy League registrar websites. Contains AP/IB credit policies and course equivalencies. Most Ivies give placement credit only, not graduation credit.",
        },
      });

  console.log(`Using source: ${source.id}`);

  // Upsert institutions
  for (const inst of institutions) {
    const ipedsCode = ivyIpedsCodes[inst.id];
    await prisma.institution.upsert({
      where: { ipedsCode },
      create: {
        ipedsCode,
        name: inst.name,
        shortName: inst.shortName,
        state: inst.location.state,
        country: inst.location.country,
        type: "PRIVATE_UNIVERSITY",
        website: inst.website,
        isActive: true,
      },
      update: {
        name: inst.name,
        shortName: inst.shortName,
        state: inst.location.state,
        country: inst.location.country,
        type: "PRIVATE_UNIVERSITY",
        website: inst.website,
      },
    });
    console.log(`  Upserted institution: ${inst.name}`);
  }

  // Get institution IDs map
  const institutionMap: Record<string, string> = {};
  for (const inst of institutions) {
    const ipedsCode = ivyIpedsCodes[inst.id];
    const dbInst = await prisma.institution.findUnique({
      where: { ipedsCode },
    });
    if (dbInst) {
      institutionMap[inst.id] = dbInst.id;
    }
  }

  // Upsert courses
  for (const course of courses) {
    const institutionId = institutionMap[course.institutionId];
    if (!institutionId) {
      console.warn(`  Skipping course ${course.code}: institution not found`);
      continue;
    }

    // Check if course exists
    const existingCourse = await prisma.course.findFirst({
      where: {
        institutionId,
        code: course.code,
      },
    });

    if (existingCourse) {
      await prisma.course.update({
        where: { id: existingCourse.id },
        data: {
          title: course.name,
          credits: new Prisma.Decimal(course.credits),
          department: course.department,
          level: "UPPER_DIVISION", // Ivy courses are typically advanced
        },
      });
    } else {
      await prisma.course.create({
        data: {
          institutionId,
          code: course.code,
          title: course.name,
          credits: new Prisma.Decimal(course.credits),
          department: course.department,
          level: "UPPER_DIVISION",
          isActive: true,
        },
      });
    }
    console.log(`  Upserted course: ${course.code}`);
  }

  // Create AP/IB "pseudo-institution" for equivalencies
  const apInst = await prisma.institution.upsert({
    where: { ipedsCode: "AP-COLLEGEBOARD" },
    create: {
      ipedsCode: "AP-COLLEGEBOARD",
      name: "College Board Advanced Placement",
      shortName: "AP",
      type: "OTHER",
      website: "https://apstudents.collegeboard.org",
      isActive: true,
    },
    update: {},
  });

  const ibInst = await prisma.institution.upsert({
    where: { ipedsCode: "IB-ORG" },
    create: {
      ipedsCode: "IB-ORG",
      name: "International Baccalaureate",
      shortName: "IB",
      type: "OTHER",
      website: "https://www.ibo.org",
      isActive: true,
    },
    update: {},
  });

  console.log(`AP institution ID: ${apInst.id}`);
  console.log(`IB institution ID: ${ibInst.id}`);

  // Create placeholder courses for AP/IB exams
  const apExams = [
    "AP Calculus AB",
    "AP Calculus BC",
    "AP Biology",
    "AP Chemistry",
    "AP Physics C Mechanics",
    "AP Physics C E&M",
    "AP Physics 1",
    "AP Physics 2",
    "AP Computer Science A",
    "AP Microeconomics",
    "AP Macroeconomics",
    "AP Psychology",
    "AP Statistics",
    "AP English",
    "AP French Language",
    "AP Spanish Language",
  ];

  for (const exam of apExams) {
    const code = exam.replace("AP ", "AP-").replace(/ /g, "-").toUpperCase();
    const existingCourse = await prisma.course.findFirst({
      where: { institutionId: apInst.id, code },
    });
    if (!existingCourse) {
      await prisma.course.create({
        data: {
          institutionId: apInst.id,
          code,
          title: exam,
          credits: new Prisma.Decimal(0),
          level: "LOWER_DIVISION",
          isActive: true,
        },
      });
    }
  }

  console.log("Seeding complete!");
  console.log("\nSummary of Ivy League transfer policies:");
  console.log("=========================================");
  console.log("• Harvard: Requires 4 scores of 5 for Advanced Standing");
  console.log("• Yale: Acceleration credits (max 2 per subject)");
  console.log("• Princeton: Most subjects require score of 5");
  console.log("• Columbia: Max 16 points from AP, cannot use for Core");
  console.log("• Penn: XCAT system for all external credit evaluation");
  console.log("• Brown: Placement only - does NOT count toward 30 courses");
  console.log("• Dartmouth: Credit on entrance - does NOT count toward 35 credits");
  console.log("• Cornell: Policies vary by college, TES database for equivalencies");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
