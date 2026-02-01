import fs from 'fs/promises';

const OUT_DIR = new URL('../data/pennsylvania/', import.meta.url);

const SOURCE = {
  type: 'OTHER',
  name: 'PA College Transfer – Course Equivalencies',
  url: 'https://collegetransfer.pa.gov/Search-Tools/Course-Equivalencies',
};

// Seed pairs (InstitutionId values from PA College Transfer)
// NOTE: Some institutions (e.g. Penn State) appear in typeahead but have no equivalencies in this system.
const PAIRS = [
  // Community colleges -> PASSHE / public universities
  { fromIid: 1, toIid: 9250 }, // Bucks County CC -> Commonwealth University of Pennsylvania
  { fromIid: 1, toIid: 218 }, // Bucks County CC -> Indiana University of Pennsylvania
  { fromIid: 644, toIid: 9250 }, // Community College of Philadelphia -> Commonwealth University of Pennsylvania
  { fromIid: 621, toIid: 9250 }, // Delaware County CC -> Commonwealth University of Pennsylvania
];

function slugify(s) {
  return String(s)
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

function classifyInstitutionType(name) {
  const n = String(name || '').toLowerCase();
  if (n.includes('community college')) return 'COMMUNITY_COLLEGE';
  if (n.includes('university')) return 'STATE_UNIVERSITY';
  if (n.includes('college')) return 'COLLEGE';
  return 'OTHER';
}

function parseCourseText(text) {
  // Example: "ACCT 100 - Principles of Accounting I"
  const t = String(text || '').trim();
  const m = t.match(/^([A-Z&]{2,10})\s+([0-9A-Z]{1,10})\s+-\s+(.+)$/);
  if (!m) return { code: t, subject: null, number: null, title: null };
  const subject = m[1];
  const number = m[2];
  const title = m[3].trim();
  return { code: `${subject} ${number}`, subject, number, title };
}

async function fetchText(url) {
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'transferTool/1.0 (educational; +https://example.local)',
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return await res.text();
}

function decodeHtmlEntities(s) {
  return String(s)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function parseEquivalenciesFromResultsHtml(html) {
  const rows = [];
  const parts = html.split('<li class="equivalency-summary-row"');
  for (let i = 1; i < parts.length; i++) {
    const chunk = parts[i];

    const eqIdMatch = chunk.match(/Equivalency-Details\?equivalencyId=(\d+)/);
    if (!eqIdMatch) continue;
    const equivalencyId = eqIdMatch[1];

    const instMatches = [...chunk.matchAll(/Institution-Information\?iid=(\d+)[^>]*>([^<]+)<\/a>/g)].map(m => ({ iid: Number(m[1]), name: decodeHtmlEntities(m[2]) }));
    if (instMatches.length < 2) continue;

    const courseMatches = [...chunk.matchAll(/Course-Information\?cid=(\d+)[^>]*>([^<]+)<\/a>/g)].map(m => ({ cid: Number(m[1]), text: decodeHtmlEntities(m[2]) }));
    if (courseMatches.length < 2) continue;

    const minGradeMatch = chunk.match(/Minimum Grade:\s*([^<]+)/);
    const minGrade = minGradeMatch ? decodeHtmlEntities(minGradeMatch[1]) : null;

    // The first institution/course is the "from" side; second is "to" side.
    rows.push({
      equivalencyId: Number(equivalencyId),
      from: instMatches[0],
      to: instMatches[1],
      fromCourse: courseMatches[0],
      toCourse: courseMatches[1],
      minGrade,
    });
  }
  return rows;
}

function ensureInstitution(map, { iid, name }) {
  const key = String(iid);
  if (map.has(key)) return map.get(key);
  const id = `pa-${slugify(name)}-${iid}`;
  const inst = {
    id,
    name,
    shortName: name,
    state: 'PA',
    country: 'US',
    type: classifyInstitutionType(name),
    website: null,
    sourceSystem: 'PA_COLLEGE_TRANSFER',
    sourceOrgId: String(iid),
  };
  map.set(key, inst);
  return inst;
}

function ensureCourse(map, institutionId, { cid, text }) {
  const key = String(cid);
  if (map.has(key)) return map.get(key);
  const { code, title } = parseCourseText(text);
  const course = {
    id: `course-pa-${cid}`,
    institutionId,
    code,
    title: title ?? text,
    description: null,
    credits: 0,
    level: null,
    department: (code.split(' ')[0] || null),
    isActive: true,
  };
  map.set(key, course);
  return course;
}

function buildEquivalency(row, sourceInstitutionId, targetInstitutionId, sourceCourseId, targetCourseId) {
  return {
    id: `eq-pa-${row.equivalencyId}`,
    sourceInstitutionId,
    targetInstitutionId,
    sourceCourseId,
    targetCourseId,
    creditsTransferred: 0,
    equivalencyType: targetCourseId ? 'EXACT' : 'ELECTIVE',
    electiveCategory: null,
    source: SOURCE,
    notes: row.minGrade ? `Minimum Grade: ${row.minGrade}` : null,
    effectiveFrom: null,
    effectiveUntil: null,
  };
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });

  const institutionsByExtId = new Map();
  const coursesByExtId = new Map();
  const equivalenciesById = new Map();

  for (const { fromIid, toIid } of PAIRS) {
    const url = `https://collegetransfer.pa.gov/Search-Tools/Course-Equivalencies/Equivalency-Search-Results?searchEquivalencyModuleId=785&pageSize=100&sort=FromSchool&sortdescending=false&onlyGenEd=false&exactSub=false&from=${fromIid}&to=${toIid}&framework=false&po=false`;
    console.log(`Fetching: ${url}`);
    const html = await fetchText(url);
    const rows = parseEquivalenciesFromResultsHtml(html);
    console.log(`  -> parsed ${rows.length} equivalencies`);

    for (const r of rows) {
      const fromInst = ensureInstitution(institutionsByExtId, r.from);
      const toInst = ensureInstitution(institutionsByExtId, r.to);

      const fromCourse = ensureCourse(coursesByExtId, fromInst.id, r.fromCourse);
      const toCourse = ensureCourse(coursesByExtId, toInst.id, r.toCourse);

      const eq = buildEquivalency(r, fromInst.id, toInst.id, fromCourse.id, toCourse.id);
      equivalenciesById.set(eq.id, eq);
    }
  }

  const institutions = [...institutionsByExtId.values()].sort((a, b) => a.id.localeCompare(b.id));
  const courses = [...coursesByExtId.values()].sort((a, b) => a.id.localeCompare(b.id));
  const equivalencies = [...equivalenciesById.values()].sort((a, b) => a.id.localeCompare(b.id));

  await fs.writeFile(new URL('./institutions.json', OUT_DIR), JSON.stringify(institutions, null, 2));
  await fs.writeFile(new URL('./courses.json', OUT_DIR), JSON.stringify(courses, null, 2));
  await fs.writeFile(new URL('./equivalencies.json', OUT_DIR), JSON.stringify(equivalencies, null, 2));

  const sourcesMd = `# Pennsylvania Sources\n\nPrimary source used for this seed dataset:\n\n- PA College Transfer (formerly PA TRAC) – Course Equivalencies\n  - ${SOURCE.url}\n  - Search results pages are server-rendered HTML with per-equivalency IDs and per-course IDs.\n\nNotes:\n- The PA College Transfer site includes some institutions in its typeahead (e.g., Penn State) that may not have published course equivalencies in this system.\n- This seed script currently pulls a small set of known-valid pairs (community colleges → PASSHE/public universities). Expand \`PAIRS\` in the scraper to widen coverage.\n`;
  await fs.writeFile(new URL('./SOURCES.md', OUT_DIR), sourcesMd);

  console.log(`\nWrote:`);
  console.log(`  - data/pennsylvania/institutions.json (${institutions.length})`);
  console.log(`  - data/pennsylvania/courses.json (${courses.length})`);
  console.log(`  - data/pennsylvania/equivalencies.json (${equivalencies.length})`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
