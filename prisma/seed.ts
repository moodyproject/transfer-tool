import { PrismaClient, Prisma } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function main() {
  // Clear in dependency-safe order
  await prisma.equivalency.deleteMany();
  await prisma.course.deleteMany();
  await prisma.institution.deleteMany();
  await prisma.source.deleteMany();

  const assist = await prisma.source.create({
    data: {
      type: "ASSIST",
      name: "ASSIST.org (sample)",
      url: "https://assist.org",
      notes: "Seeded demo data",
    },
  });

  const ccc = await prisma.institution.create({
    data: {
      name: "Bay Valley Community College",
      shortName: "BVCC",
      state: "CA",
      type: "COMMUNITY_COLLEGE",
      website: "https://example.edu/bvcc",
    },
  });

  const uni = await prisma.institution.create({
    data: {
      name: "Northern State University",
      shortName: "NSU",
      state: "CA",
      type: "STATE_UNIVERSITY",
      website: "https://example.edu/nsu",
    },
  });

  const courses = await prisma.course.createManyAndReturn({
    data: [
      {
        institutionId: ccc.id,
        code: "MATH 1A",
        title: "Calculus I",
        description: "Differential calculus with applications.",
        credits: new Prisma.Decimal("4.00"),
        department: "Mathematics",
        level: "LOWER_DIVISION",
      },
      {
        institutionId: ccc.id,
        code: "ENGL 1",
        title: "College Composition",
        description: "Expository writing and critical reading.",
        credits: new Prisma.Decimal("3.00"),
        department: "English",
        level: "LOWER_DIVISION",
      },
      {
        institutionId: ccc.id,
        code: "CS 10",
        title: "Introduction to Programming",
        description: "Programming fundamentals using Python.",
        credits: new Prisma.Decimal("3.00"),
        department: "Computer Science",
        level: "LOWER_DIVISION",
      },
      {
        institutionId: uni.id,
        code: "MATH 101",
        title: "Calculus I",
        description: "Differential calculus.",
        credits: new Prisma.Decimal("4.00"),
        department: "Mathematics",
        level: "LOWER_DIVISION",
      },
      {
        institutionId: uni.id,
        code: "WRT 110",
        title: "Academic Writing",
        description: "Rhetoric and composition.",
        credits: new Prisma.Decimal("3.00"),
        department: "Writing",
        level: "LOWER_DIVISION",
      },
      {
        institutionId: uni.id,
        code: "CS 111",
        title: "Programming I",
        description: "Intro programming.",
        credits: new Prisma.Decimal("3.00"),
        department: "Computer Science",
        level: "LOWER_DIVISION",
      },
    ],
  });

  const byCode = (institutionId: string, code: string) =>
    courses.find((c) => c.institutionId === institutionId && c.code === code);

  const math1a = byCode(ccc.id, "MATH 1A")!;
  const engl1 = byCode(ccc.id, "ENGL 1")!;
  const cs10 = byCode(ccc.id, "CS 10")!;

  const math101 = byCode(uni.id, "MATH 101")!;
  const wrt110 = byCode(uni.id, "WRT 110")!;
  const cs111 = byCode(uni.id, "CS 111")!;

  await prisma.equivalency.createMany({
    data: [
      {
        sourceInstitutionId: ccc.id,
        targetInstitutionId: uni.id,
        sourceCourseId: math1a.id,
        targetCourseId: math101.id,
        creditsTransferred: new Prisma.Decimal("4.00"),
        equivalencyType: "EXACT",
        sourceId: assist.id,
        isVerified: true,
      },
      {
        sourceInstitutionId: ccc.id,
        targetInstitutionId: uni.id,
        sourceCourseId: engl1.id,
        targetCourseId: wrt110.id,
        creditsTransferred: new Prisma.Decimal("3.00"),
        equivalencyType: "EXACT",
        sourceId: assist.id,
        isVerified: true,
      },
      {
        sourceInstitutionId: ccc.id,
        targetInstitutionId: uni.id,
        sourceCourseId: cs10.id,
        targetCourseId: cs111.id,
        creditsTransferred: new Prisma.Decimal("3.00"),
        equivalencyType: "PARTIAL",
        notes: "May require an additional lab component depending on major.",
        sourceId: assist.id,
        isVerified: false,
      },
    ],
  });

  console.log("Seed complete");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
