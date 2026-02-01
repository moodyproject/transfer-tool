import fs from 'fs/promises';

const OUT_DIR = new URL('../data/wisconsin/', import.meta.url);

const TARGET_INSTITUTION = {
  id: 'wi-uwm',
  name: 'University of Wisconsin–Milwaukee',
  shortName: 'UWM',
  state: 'WI',
  country: 'US',
  type: 'STATE_UNIVERSITY',
  website: 'https://uwm.edu',
  sourceSystem: 'UWM_TED',
};

// Wisconsin Technical College System (WTCS) schools that appear in UWM TED
const SOURCE_INSTITUTIONS = [
  { id: 'wi-blackhawk', extOrgId: '0004951', name: 'Blackhawk Tech Col', shortName: 'Blackhawk', type: 'TECHNICAL_COLLEGE' },
  { id: 'wi-chippewa-valley', extOrgId: '0004954', name: 'Chippewa Valley Tech Col', shortName: 'CVTC', type: 'TECHNICAL_COLLEGE' },
  { id: 'wi-fox-valley', extOrgId: '0004957', name: 'Fox Valley Tech Col', shortName: 'FVTC', type: 'TECHNICAL_COLLEGE' },
  { id: 'wi-gateway-tech', extOrgId: '0004958', name: 'Gateway Tech Col', shortName: 'Gateway', type: 'TECHNICAL_COLLEGE' },
  { id: 'wi-lakeshore-tech', extOrgId: '0004959', name: 'Lakeshore Tech College', shortName: 'LTC', type: 'TECHNICAL_COLLEGE' },
  { id: 'wi-madison-college', extOrgId: '0004960', name: 'Madison Area Tech Col (MATC)', shortName: 'Madison College', type: 'TECHNICAL_COLLEGE' },
  { id: 'wi-milwaukee-area-tech', extOrgId: '0004963', name: 'Milwaukee Area Tech Col', shortName: 'MATC', type: 'TECHNICAL_COLLEGE' },
  { id: 'wi-moraine-park', extOrgId: '0004965', name: 'Moraine Park Tech Col', shortName: 'MPTC', type: 'TECHNICAL_COLLEGE' },
  { id: 'wi-northcentral-tech', extOrgId: '0004968', name: 'Northcentral Tech Col', shortName: 'NTC', type: 'TECHNICAL_COLLEGE' },
  { id: 'wi-northeast-wisc-tech', extOrgId: '0004969', name: 'Northeast Wisc Tech Col', shortName: 'NWTC', type: 'TECHNICAL_COLLEGE' },
  { id: 'wi-midstate-tech', extOrgId: '0004962', name: 'Mid-State Tech Col', shortName: 'MSTC', type: 'TECHNICAL_COLLEGE' },
  { id: 'wi-waukesha-county-tech', extOrgId: '0004997', name: 'Waukesha County Tech Col', shortName: 'WCTC', type: 'TECHNICAL_COLLEGE' },
  { id: 'wi-western-tech', extOrgId: '0004998', name: 'Western Tech Col', shortName: 'WTC', type: 'TECHNICAL_COLLEGE' },
];

function toIsoDateOrNull(s) {
  if (!s) return null;
  // e.g. "1900-01-01 00:00:00" or "9999-12-31 00:00:00"
  const date = s.split(' ')[0];
  if (date === '1900-01-01' || date === '9999-12-31') return null;
  return date;
}

function normalizeCourseCode(subject, number) {
  const subj = (subject ?? '').trim();
  const num = (number ?? '').trim();
  return [subj, num].filter(Boolean).join(' ').replace(/\s+/g, ' ');
}

function parseCredits(v) {
  // UWM TED returns strings; sometimes blank or null
  const n = Number(String(v ?? '').trim());
  if (!Number.isFinite(n) || n < 0) return 0;
  return n;
}

function classifyEquivalency(row) {
  const subjTo = String(row.rtce_subject_to ?? '').trim();
  const catTo = String(row.rtce_catalog_nbr_to ?? '').trim();

  // Non-transferable markers
  if (subjTo.includes('TRAN-NO') || subjTo.includes('CGS NO') || catTo === '-' || subjTo === 'TRAN-NO') {
    return { equivalencyType: 'NO_CREDIT', isTargetCourse: false };
  }

  // Elective buckets
  if (subjTo.startsWith('TRAN-') || /^X/.test(catTo) || /^U/.test(catTo) || catTo.includes('ELE') || catTo.includes('XXXX') || catTo.includes('XXX') || catTo === 'X') {
    return { equivalencyType: 'ELECTIVE', isTargetCourse: false };
  }

  // Default to EXACT for a direct UWM subject+catalog
  return { equivalencyType: 'EXACT', isTargetCourse: true };
}

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'transferTool/1.0 (educational; +https://example.local)'
    }
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const text = await res.text();
  return JSON.parse(text);
}

async function main() {
  const institutions = [
    ...SOURCE_INSTITUTIONS.map((s) => ({
      id: s.id,
      name: s.name,
      shortName: s.shortName,
      state: 'WI',
      country: 'US',
      type: s.type,
      website: null,
      sourceSystem: 'UWM_TED',
      sourceOrgId: s.extOrgId,
    })),
    TARGET_INSTITUTION,
  ];

  const coursesByKey = new Map();
  const equivalencies = [];

  for (const inst of SOURCE_INSTITUTIONS) {
    const url = `https://web.uwm.edu/registrar/tools/ted/submitform/get/${inst.extOrgId}`;
    const rows = await fetchJson(url);

    for (const row of rows) {
      const srcSubject = row.rtce_school_subject;
      const srcNbr = row.rtce_school_crse_nbr;
      const srcCode = normalizeCourseCode(srcSubject, srcNbr);
      if (!srcCode) continue;

      const srcTitle = String(row.rtce_descr1_frmvw ?? '').trim() || 'Transfer course';

      const srcCourseKey = `${inst.id}::${srcCode}`;
      if (!coursesByKey.has(srcCourseKey)) {
        coursesByKey.set(srcCourseKey, {
          id: `course-${Buffer.from(srcCourseKey).toString('base64url')}`,
          institutionId: inst.id,
          code: srcCode,
          title: srcTitle,
          description: null,
          credits: parseCredits(row.rtce_units_minimum_to),
          level: null,
          department: String(srcSubject ?? '').trim() || null,
          isActive: true,
        });
      }

      const { equivalencyType, isTargetCourse } = classifyEquivalency(row);

      let targetCourseId = null;
      let electiveCategory = null;

      if (isTargetCourse) {
        const tgtCode = normalizeCourseCode(row.rtce_subject_to, row.rtce_catalog_nbr_to);
        const tgtTitle = String(row.rtce_descr_to ?? '').trim() || 'Transfer equivalent';

        const tgtCourseKey = `${TARGET_INSTITUTION.id}::${tgtCode}`;
        if (!coursesByKey.has(tgtCourseKey)) {
          coursesByKey.set(tgtCourseKey, {
            id: `course-${Buffer.from(tgtCourseKey).toString('base64url')}`,
            institutionId: TARGET_INSTITUTION.id,
            code: tgtCode,
            title: tgtTitle,
            description: null,
            credits: parseCredits(row.rtce_units_minimum_to),
            level: null,
            department: String(row.rtce_subject_to ?? '').trim() || null,
            isActive: true,
          });
        }
        targetCourseId = coursesByKey.get(tgtCourseKey).id;
      } else {
        electiveCategory = `${String(row.rtce_subject_to ?? '').trim()} ${String(row.rtce_catalog_nbr_to ?? '').trim()}`.trim() || null;
      }

      const srcCourseId = coursesByKey.get(srcCourseKey).id;

      equivalencies.push({
        id: `eq-${Buffer.from(`${srcCourseId}::${TARGET_INSTITUTION.id}::${targetCourseId ?? electiveCategory ?? ''}::${equivalencyType}`).toString('base64url')}`,
        sourceInstitutionId: inst.id,
        targetInstitutionId: TARGET_INSTITUTION.id,
        sourceCourseId: srcCourseId,
        targetCourseId,
        creditsTransferred: parseCredits(row.rtce_units_minimum_to),
        equivalencyType,
        electiveCategory,
        source: {
          type: 'OTHER',
          name: 'UWM Transfer Equivalency Database (TED)',
          url: 'https://web.uwm.edu/registrar/tools/ted',
        },
        notes: [
          row.rtce_crse_attr_value ? `GER: ${row.rtce_crse_attr_value}` : null,
          row.rtce_uw_fn_long_descr ? `Footnote: ${row.rtce_uw_fn_long_descr}` : null,
        ].filter(Boolean).join(' | ') || null,
        effectiveFrom: toIsoDateOrNull(row.rtce_begin_dt_to),
        effectiveUntil: toIsoDateOrNull(row.rtce_end_dt_to),
      });
    }

    console.log(`Fetched ${rows.length} equivalency rows for ${inst.name}`);
  }

  const courses = Array.from(coursesByKey.values());

  await fs.mkdir(OUT_DIR, { recursive: true });
  await fs.writeFile(new URL('institutions.json', OUT_DIR), JSON.stringify(institutions, null, 2));
  await fs.writeFile(new URL('courses.json', OUT_DIR), JSON.stringify(courses, null, 2));
  await fs.writeFile(new URL('equivalencies.json', OUT_DIR), JSON.stringify(equivalencies, null, 2));

  console.log(`\nWrote:`);
  console.log(`- institutions: ${institutions.length}`);
  console.log(`- courses: ${courses.length}`);
  console.log(`- equivalencies: ${equivalencies.length}`);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
