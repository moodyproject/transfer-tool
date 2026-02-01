import fs from 'fs/promises';

const OUT_DIR = new URL('../data/illinois/', import.meta.url);

const SOURCES = {
  type: 'OTHER',
  name: 'Illinois Articulation Initiative (IAI) / iManage (iTransfer.org)',
  url: 'https://imanage.itransfer.org/OUCampusIAI/',
};

const IAI_INSTITUTION = {
  id: 'il-iai',
  name: 'Illinois Articulation Initiative (IAI)',
  shortName: 'IAI',
  state: 'IL',
  country: 'US',
  type: 'OTHER',
  website: 'https://itransfer.org/aboutiai/',
  sourceSystem: 'ITRANSFER_IAI',
  sourceOrgId: null,
};

// Curated list of IAI identifiers to scrape (mix of GECC + majors).
// Add more here as needed.
const IAI_CODES_TO_SCRAPE = [
  // Communication
  'C1900', 'C1900R', 'C1901', 'C1901R', 'C2900',
  // Math
  'M1900-1', 'M1900-2', 'M1900-3', 'M1900-B', 'M1901', 'M1902', 'M1904',
  // Physical / Life
  'L1900', 'L1900L', 'L1904', 'L1904L', 'L1905', 'L1905L',
  'P1902', 'P1902L', 'P1906', 'P1906L',
  // Social Science (a small sample)
  'S2900', 'S2901', 'S2902',
  // Majors (sample)
  'CS911', 'CS912', 'MTH901', 'MTH902', 'PHY911', 'PHY912', 'CHM911', 'CHM912', 'BIO910', 'BUS903', 'BUS904'
];

// Institutions we prioritize (still captures any institution we can map from the participating list)
const TARGET_INSTITUTION_NAME_MATCHERS = [
  /University of Illinois at Urbana-Champaign/i,
  /University of Illinois at Chicago/i,
  /Illinois State University/i,
  /Northern Illinois University/i,
  /College of DuPage/i,
  /Harper College/i,
  /Parkland College/i,
];

function slugifyId(state, name) {
  return `${state.toLowerCase()}-${String(name)
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')}`;
}

function parseCreditsToken(token) {
  // token examples: "4", "5", "4-5"
  const m = String(token).trim().match(/\d+(?:\.\d+)?/);
  if (!m) return 0;
  const n = Number(m[0]);
  return Number.isFinite(n) ? n : 0;
}

async function fetchText(url) {
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'transferTool/1.0 (educational; +https://example.local)',
    },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return await res.text();
}

function stripTags(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?p[^>]*>/gi, '\n')
    .replace(/<\/?div[^>]*>/gi, '\n')
    .replace(/<\/?tr[^>]*>/gi, '\n')
    .replace(/<\/?td[^>]*>/gi, '\n')
    .replace(/<\/?th[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"');
}

async function scrapeParticipatingInstitutions() {
  const url = 'https://imanage.itransfer.org/OUCampusIAI/schools/participating.aspx';
  const html = await fetchText(url);

  // We can directly parse anchor tags containing Key=....
  const anchors = [...html.matchAll(/<a\s+href="https:\/\/imanage\.itransfer\.org\/OUCampusIAI\/schools\/participating\.aspx\?Key=(\d+)">\s*([^<]+?)\s*<\/a>/g)];
  const results = [];
  const seenKeys = new Set();

  for (const [, key, rawName] of anchors) {
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    const name = rawName.trim().replace(/\s+/g, ' ');

    results.push({
      id: slugifyId('IL', name),
      name,
      shortName: name.replace(/\b(Community College|College|University)\b/gi, '').trim() || name,
      state: 'IL',
      country: 'US',
      type: /University/i.test(name)
        ? 'STATE_UNIVERSITY'
        : /College/i.test(name)
          ? 'COMMUNITY_COLLEGE'
          : 'OTHER',
      website: null,
      sourceSystem: 'ITRANSFER_IAI',
      sourceOrgId: key,
    });
  }

  return { url, institutions: results };
}

function isTargetInstitutionName(name) {
  return TARGET_INSTITUTION_NAME_MATCHERS.some((re) => re.test(name));
}

function parseCoursesListingText(text) {
  // text is stripped from HTML; we parse the repeating blocks.
  // Expect headers: Name of Institution / Institution Course No. / Institution Course Title / Credits
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => l.replace(/\s+/g, ' '));

  const start = lines.findIndex((l) => l === 'Name of Institution');
  if (start === -1) return [];

  // Find end of header block
  let i = start;
  while (i < lines.length && lines[i] !== 'Credits') i++;
  if (i >= lines.length) return [];

  const data = lines.slice(i + 1);
  const rows = [];

  // Rows look like: instName, courseNo, courseTitle, credits, Semester
  // Some pages include extra "Quarter" etc.
  for (let k = 0; k < data.length - 4; ) {
    const instName = data[k];
    const courseNo = data[k + 1];
    const courseTitle = data[k + 2];
    const creditsToken = data[k + 3];
    const creditUnit = data[k + 4];

    // Heuristic: creditUnit is Semester/Quarter; if not, shift by 1.
    if (!/^(Semester|Quarter)$/i.test(creditUnit)) {
      k += 1;
      continue;
    }

    rows.push({
      institutionName: instName,
      courseCode: courseNo,
      courseTitle,
      credits: parseCreditsToken(creditsToken),
      creditUnit,
    });

    k += 5;
  }

  return rows;
}

async function scrapeIaiCourseOfferingRows(iaiCode) {
  const isMajor = /^[A-Z]{2,4}/.test(iaiCode) && !/^[CFHLMPS]/.test(iaiCode);
  // In practice, majors use listMajorCourses.aspx, GECC uses listGECCCourses.aspx
  // but some majors-like codes are also on the majors list.
  const base = isMajor
    ? 'https://imanage.itransfer.org/OUCampusIAI/courses/listMajorCourses.aspx'
    : 'https://imanage.itransfer.org/OUCampusIAI/courses/listGECCCourses.aspx';

  const url = `${base}?courses=${encodeURIComponent(iaiCode)}`;
  const html = await fetchText(url);
  const text = stripTags(html);
  const rows = parseCoursesListingText(text);
  return { url, rows };
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });

  const { url: instSourceUrl, institutions: participatingInstitutions } = await scrapeParticipatingInstitutions();

  // Build name->institution map for lookups from course listing pages
  const instByName = new Map(participatingInstitutions.map((i) => [i.name, i]));

  // Add IAI pseudo-institution
  const institutions = [...participatingInstitutions, IAI_INSTITUTION];

  const coursesByKey = new Map();
  const equivalencies = [];

  function upsertCourse(institutionId, code, title) {
    const normCode = String(code).trim().replace(/\s+/g, ' ');
    const key = `${institutionId}::${normCode}`;
    if (!coursesByKey.has(key)) {
      coursesByKey.set(key, {
        id: `course-${Buffer.from(key).toString('base64url')}`,
        institutionId,
        code: normCode,
        title: String(title ?? '').trim() || normCode,
      });
    }
    return coursesByKey.get(key);
  }

  for (const iaiCode of IAI_CODES_TO_SCRAPE) {
    const { url: listUrl, rows } = await scrapeIaiCourseOfferingRows(iaiCode);

    // Create the IAI "target" course
    const iaiCourse = upsertCourse(IAI_INSTITUTION.id, iaiCode, `IAI ${iaiCode}`);

    for (const r of rows) {
      const inst = instByName.get(r.institutionName);
      if (!inst) continue;

      // Keep the dataset focused: only include key institutions + any Illinois public institutions that match.
      if (!isTargetInstitutionName(inst.name)) continue;

      const srcCourse = upsertCourse(inst.id, r.courseCode, r.courseTitle);
      const eqKey = `${inst.id}::${srcCourse.id}=>${iaiCourse.id}`;

      equivalencies.push({
        id: `eq-${Buffer.from(eqKey).toString('base64url')}`,
        sourceInstitutionId: inst.id,
        targetInstitutionId: IAI_INSTITUTION.id,
        sourceCourseId: srcCourse.id,
        targetCourseId: iaiCourse.id,
        creditsTransferred: r.credits,
        equivalencyType: 'EXACT',
        electiveCategory: null,
        source: {
          type: SOURCES.type,
          name: SOURCES.name,
          url: listUrl,
        },
        notes: null,
        effectiveFrom: null,
        effectiveUntil: null,
      });
    }
  }

  const courses = [...coursesByKey.values()];

  // Write outputs
  await fs.writeFile(new URL('./institutions.json', OUT_DIR), JSON.stringify(institutions, null, 2) + '\n');
  await fs.writeFile(new URL('./courses.json', OUT_DIR), JSON.stringify(courses, null, 2) + '\n');
  await fs.writeFile(new URL('./equivalencies.json', OUT_DIR), JSON.stringify(equivalencies, null, 2) + '\n');

  const sourcesMd = `# Illinois (IAI / iTransfer) Sources\n\n- Participating institutions list (incl. institution keys): ${instSourceUrl}\n- Course offering-to-IAI mappings were scraped from iManage endpoints like:\n  - https://imanage.itransfer.org/OUCampusIAI/courses/listGECCCourses.aspx\n  - https://imanage.itransfer.org/OUCampusIAI/courses/listMajorCourses.aspx\n\nNotes:\n- The produced equivalencies map institution courses -> IAI identifiers (not direct institution-to-institution equivalencies).\n- You can expand ` + '`IAI_CODES_TO_SCRAPE`' + ` in scripts/scrape-illinois-iai.mjs to collect more mappings.\n`;

  await fs.writeFile(new URL('./SOURCES.md', OUT_DIR), sourcesMd);
}

await main();
