import fs from 'fs/promises';

const OUT_DIR = new URL('../data/texas/', import.meta.url);

const SOURCE_INFO = {
  type: 'OTHER',
  name: 'UT Austin Automated Transfer Equivalency (ATE) System',
  url: 'https://utdirect.utexas.edu/nlogon/adm/ate/',
};

const TARGET_INSTITUTION = {
  id: 'tx-ut-austin',
  name: 'The University of Texas at Austin',
  shortName: 'UT Austin',
  state: 'TX',
  country: 'US',
  type: 'STATE_UNIVERSITY',
  website: 'https://www.utexas.edu',
  sourceSystem: 'UT_AUSTIN_ATE',
};

// A small but high-value set of Texas Common Course Numbering System (TCCNS)
// courses that appear widely across TX community colleges.
// NOTE: these are *sending institution* course codes we query in UT ATE.
const TCCNS_COURSES = [
  { dept: 'ENGL', num: '1301' },
  { dept: 'ENGL', num: '1302' },
  { dept: 'MATH', num: '1314' },
  { dept: 'MATH', num: '2412' },
  { dept: 'MATH', num: '2413' },
  { dept: 'HIST', num: '1301' },
  { dept: 'HIST', num: '1302' },
  { dept: 'GOVT', num: '2305' },
  { dept: 'GOVT', num: '2306' },
  { dept: 'ECON', num: '2301' },
  { dept: 'ECON', num: '2302' },
  { dept: 'PSYC', num: '2301' },
  { dept: 'SOCI', num: '1301' },
  { dept: 'BIOL', num: '1406' },
  { dept: 'BIOL', num: '1407' },
  { dept: 'CHEM', num: '1411' },
  { dept: 'CHEM', num: '1412' },
  { dept: 'PHYS', num: '2425' },
  { dept: 'PHYS', num: '2426' },
  { dept: 'SPAN', num: '1411' },
  { dept: 'SPAN', num: '1412' },
  { dept: 'PHIL', num: '1301' },
  { dept: 'ARTS', num: '1301' },
  { dept: 'COMM', num: '1315' },
];

const TARGET_SCHOOLS = [
  // Major community college systems
  { id: 'tx-austin-cc', name: 'Austin Community College', type: 'COMMUNITY_COLLEGE' },
  { id: 'tx-houston-cc', name: 'Houston Community College', type: 'COMMUNITY_COLLEGE' },
  { id: 'tx-dallas-college', name: 'Dallas College', type: 'COMMUNITY_COLLEGE' },
  { id: 'tx-tarrant-county-college', name: 'Tarrant County College', type: 'COMMUNITY_COLLEGE' },
  { id: 'tx-alamo-colleges', name: 'Alamo Colleges', type: 'COMMUNITY_COLLEGE' },
  { id: 'tx-lone-star', name: 'Lone Star College', type: 'COMMUNITY_COLLEGE' },
  { id: 'tx-collin-college', name: 'Collin College', type: 'COMMUNITY_COLLEGE' },
  { id: 'tx-san-jacinto', name: 'San Jacinto College', type: 'COMMUNITY_COLLEGE' },
  { id: 'tx-el-paso-cc', name: 'El Paso Community College', type: 'COMMUNITY_COLLEGE' },
  { id: 'tx-south-texas-college', name: 'South Texas College', type: 'COMMUNITY_COLLEGE' },
  { id: 'tx-blinn', name: 'Blinn College', type: 'COMMUNITY_COLLEGE' },

  // Major universities as senders (ATE includes non-CC senders too)
  { id: 'tx-texas-am', name: 'Texas A&M University', type: 'STATE_UNIVERSITY' },
  { id: 'tx-ut-dallas', name: 'University of Texas–Dallas', type: 'STATE_UNIVERSITY' },
  { id: 'tx-texas-tech', name: 'Texas Tech University', type: 'STATE_UNIVERSITY' },
  { id: 'tx-ut-arlington', name: 'University of Texas–Arlington', type: 'STATE_UNIVERSITY' },
  { id: 'tx-ut-san-antonio', name: 'University of Texas–San Antonio', type: 'STATE_UNIVERSITY' },
];

function slugify(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

function normalizeSpace(s) {
  return String(s ?? '').replace(/\s+/g, ' ').trim();
}

function stripTags(html) {
  return normalizeSpace(
    String(html ?? '')
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&ndash;/g, '–')
      .replace(/&mdash;/g, '—')
      .replace(/&rarr;/g, '→')
      .replace(/&#160;/g, ' ')
      .replace(/&#8211;/g, '–')
      .replace(/&#8217;/g, "'")
  );
}

function courseIdFor(institutionId, code) {
  const key = `${institutionId}::${code}`;
  return `course-${Buffer.from(key).toString('base64url')}`;
}

function eqIdFor(sourceInstitutionId, targetInstitutionId, sourceCourseId, targetCourseId, equivalencyType, electiveCategory) {
  const key = [sourceInstitutionId, targetInstitutionId, sourceCourseId ?? '', targetCourseId ?? '', equivalencyType ?? '', electiveCategory ?? ''].join('::');
  return `eq-${Buffer.from(key).toString('base64url')}`;
}

function classifyUtEval(utEval) {
  const v = normalizeSpace(utEval);
  if (!v) return { equivalencyType: 'NO_CREDIT', utCourse: null, electiveCategory: null };

  const up = v.toUpperCase();
  if (up.includes('NO CREDIT') || up.includes('NO TRANSFER') || up === 'NONE') {
    return { equivalencyType: 'NO_CREDIT', utCourse: null, electiveCategory: v };
  }

  // Common elective buckets / "counts as" categories
  if (up.includes('ELECTIVE') || /\bXXX\b/.test(up) || /\bXX\b/.test(up) || up.includes('UNIV') || up.includes('TRAN')) {
    return { equivalencyType: 'ELECTIVE', utCourse: null, electiveCategory: v };
  }

  // Direct UT course like "HIS 315K" or "M 408C"
  const m = v.match(/^([A-Z]{1,4})\s*([0-9]{2,4}[A-Z]{0,2})$/);
  if (m) return { equivalencyType: 'EXACT', utCourse: `${m[1]} ${m[2]}`.replace(/\s+/g, ' '), electiveCategory: null };

  // Fallback: treat as elective when we can't confidently parse.
  return { equivalencyType: 'ELECTIVE', utCourse: null, electiveCategory: v };
}

async function fetchText(url, opts = {}) {
  const res = await fetch(url, {
    ...opts,
    headers: {
      'User-Agent': 'transferTool/1.0 (educational; +https://example.local)',
      ...(opts.headers || {}),
    },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return await res.text();
}

async function fetchInstitutionsMap() {
  const html = await fetchText('https://utdirect.utexas.edu/nlogon/adm/ate/search2.WBX');
  // <option value="06759" label="Austin Community College">Austin Community College</option>
  // Attributes vary (may include "selected", "label", extra whitespace).
  const re = /<option\b[^>]*\bvalue="(\d{5})"[^>]*>([^<]*?)<\/option>/gi;
  const out = [];
  let m;
  while ((m = re.exec(html))) {
    const code = m[1];
    const name = stripTags(m[2]);
    if (!code || code === '00000') continue;
    out.push({ code, name });
  }
  return out;
}

function resolveSchoolCode(institutions, desiredName) {
  const want = normalizeSpace(desiredName).toLowerCase();
  const exact = institutions.find((i) => normalizeSpace(i.name).toLowerCase() === want);
  if (exact) return exact.code;

  // substring match
  const cand = institutions.find((i) => normalizeSpace(i.name).toLowerCase().includes(want));
  if (cand) return cand.code;

  // try removing punctuation / system notes
  const simplifiedWant = want.replace(/\(.*?\)/g, '').trim();
  const cand2 = institutions.find((i) => normalizeSpace(i.name).toLowerCase().includes(simplifiedWant));
  return cand2?.code ?? null;
}

function parseAteResults(html) {
  // Data rows have origcourse/title/shvalue/uteval.
  // Example:
  // <td class="origcourse">HIST 1301</td>
  // <td class="title">U.S. HISTORY 1</td>
  // <td class="shvalue"> 3.0</td>
  // <td class="uteval"> HIS 315K </td>
  const rows = [];
  const trRe = /<tr[^>]*>\s*([\s\S]*?)<\/tr>/gi;
  let tr;
  while ((tr = trRe.exec(html))) {
    const trHtml = tr[1];
    if (!/class="origcourse"/.test(trHtml)) continue;

    const getTd = (cls) => {
      const m = trHtml.match(new RegExp(`<td[^>]*class="${cls}"[^>]*>([\\s\\S]*?)<\\/td>`, 'i'));
      return m ? stripTags(m[1]) : '';
    };

    const origCourse = getTd('origcourse');
    const title = getTd('title');
    const shValue = getTd('shvalue');
    const utEval = getTd('uteval');
    const takenFrom = getTd('takenfrom');
    const takenThru = getTd('takenthru');
    const submitFrom = getTd('submitfrom');
    const submitThru = getTd('submitthru');
    const utMajor = getTd('utmajor');

    if (!origCourse) continue;

    const credits = Number(String(shValue).trim());
    rows.push({
      origCourse,
      title: title || null,
      credits: Number.isFinite(credits) ? credits : 0,
      utEval,
      conditions: {
        takenFrom: takenFrom || null,
        takenThru: takenThru || null,
        submitFrom: submitFrom || null,
        submitThru: submitThru || null,
        utMajor: utMajor || null,
      },
    });
  }
  return rows;
}

async function queryAteBySendingCourse({ schoolCode, dept, num }) {
  const body = new URLSearchParams({
    's-search-type': 'OT',
    's_school_code': schoolCode,
    's_dept': dept,
    's-next-action': 'S',
    's-course-num': num,
  });

  const html = await fetchText('https://utdirect.utexas.edu/nlogon/adm/ate/search-results.WBX', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  });

  return parseAteResults(html);
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });

  const institutionOptions = await fetchInstitutionsMap();

  const resolvedSources = [];
  for (const s of TARGET_SCHOOLS) {
    const code = resolveSchoolCode(institutionOptions, s.name);
    if (!code) {
      console.warn(`[warn] Could not resolve UT ATE school code for: ${s.name}`);
      continue;
    }
    // Use the official dropdown label as the name (it includes system notes sometimes)
    const label = institutionOptions.find((x) => x.code === code)?.name ?? s.name;
    resolvedSources.push({ ...s, utAteSchoolCode: code, name: label });
  }

  const institutions = [
    ...resolvedSources.map((s) => ({
      id: s.id,
      name: s.name,
      shortName: s.shortName ?? s.name,
      state: 'TX',
      country: 'US',
      type: s.type,
      website: null,
      sourceSystem: 'UT_AUSTIN_ATE',
      sourceOrgId: s.utAteSchoolCode,
    })),
    TARGET_INSTITUTION,
  ];

  const coursesByKey = new Map();
  const equivalencies = [];

  for (const srcInst of resolvedSources) {
    for (const c of TCCNS_COURSES) {
      const rows = await queryAteBySendingCourse({ schoolCode: srcInst.utAteSchoolCode, dept: c.dept, num: c.num });

      for (const row of rows) {
        const srcCode = normalizeSpace(row.origCourse);
        if (!srcCode) continue;

        const srcKey = `${srcInst.id}::${srcCode}`;
        if (!coursesByKey.has(srcKey)) {
          coursesByKey.set(srcKey, {
            id: courseIdFor(srcInst.id, srcCode),
            institutionId: srcInst.id,
            code: srcCode,
            title: row.title || 'Transfer course',
            description: null,
            credits: row.credits ?? 0,
            department: srcCode.split(/\s+/)[0] ?? null,
            level: null,
            isActive: true,
          });
        }

        const { equivalencyType, utCourse, electiveCategory } = classifyUtEval(row.utEval);

        let targetCourseId = null;
        if (utCourse) {
          const targetKey = `${TARGET_INSTITUTION.id}::${utCourse}`;
          if (!coursesByKey.has(targetKey)) {
            coursesByKey.set(targetKey, {
              id: courseIdFor(TARGET_INSTITUTION.id, utCourse),
              institutionId: TARGET_INSTITUTION.id,
              code: utCourse,
              title: 'UT Austin course',
              description: null,
              credits: 0,
              department: utCourse.split(/\s+/)[0] ?? null,
              level: null,
              isActive: true,
            });
          }
          targetCourseId = courseIdFor(TARGET_INSTITUTION.id, utCourse);
        }

        const notesParts = [];
        const cond = row.conditions || {};
        if (cond.takenFrom || cond.takenThru) notesParts.push(`taken: ${cond.takenFrom || '?'} to ${cond.takenThru || '?'}`);
        if (cond.submitFrom || cond.submitThru) notesParts.push(`submitted: ${cond.submitFrom || '?'} to ${cond.submitThru || '?'}`);
        if (cond.utMajor) notesParts.push(`major: ${cond.utMajor}`);
        const notes = notesParts.length ? notesParts.join('; ') : null;

        equivalencies.push({
          id: eqIdFor(srcInst.id, TARGET_INSTITUTION.id, courseIdFor(srcInst.id, srcCode), targetCourseId, equivalencyType, electiveCategory),
          sourceInstitutionId: srcInst.id,
          targetInstitutionId: TARGET_INSTITUTION.id,
          sourceCourseId: courseIdFor(srcInst.id, srcCode),
          targetCourseId,
          creditsTransferred: row.credits ?? 0,
          equivalencyType,
          electiveCategory: electiveCategory ?? null,
          source: SOURCE_INFO,
          notes,
          effectiveFrom: null,
          effectiveUntil: null,
        });
      }
    }
  }

  const courses = Array.from(coursesByKey.values()).sort((a, b) => {
    const ak = `${a.institutionId}::${a.code}`;
    const bk = `${b.institutionId}::${b.code}`;
    return ak.localeCompare(bk);
  });

  const meta = {
    state: 'TX',
    generatedAt: new Date().toISOString(),
    sourceSystem: 'UT_AUSTIN_ATE',
    targetInstitutionId: TARGET_INSTITUTION.id,
    sendingInstitutionsCount: resolvedSources.length,
    queriedCourses: TCCNS_COURSES,
    note: 'Seed dataset: queries a small set of high-frequency Texas common courses from selected Texas institutions against UT Austin ATE. Expand by adding more courses and/or iterating departments/course ranges.',
  };

  await fs.writeFile(new URL('institutions.json', OUT_DIR), JSON.stringify(institutions, null, 2) + '\n');
  await fs.writeFile(new URL('courses.json', OUT_DIR), JSON.stringify(courses, null, 2) + '\n');
  await fs.writeFile(new URL('equivalencies.json', OUT_DIR), JSON.stringify(equivalencies, null, 2) + '\n');
  await fs.writeFile(new URL('meta.json', OUT_DIR), JSON.stringify(meta, null, 2) + '\n');

  console.log(`[ok] Wrote ${institutions.length} institutions, ${courses.length} courses, ${equivalencies.length} equivalencies to ${OUT_DIR.pathname}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
