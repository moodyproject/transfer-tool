import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

const OUT_DIR = '/Users/moud/coding/transferTool/app/data/california';
fs.mkdirSync(OUT_DIR, { recursive: true });

const ACADEMIC_YEAR_ID = 72; // 2021-2022 in legacy API

// Top CCCs by enrollment (approx; used as seed list)
const TOP_CCC_NAMES = [
  'Santa Monica College',
  'De Anza College',
  'Pasadena City College',
  'Diablo Valley College',
  'Fresno City College',
  'San Diego Mesa College',
  'Fullerton College',
  'Saddleback College',
  'Mt. San Antonio College',
  'American River College',
  'Long Beach City College',
  'Sacramento City College',
  'Foothill College',
  'Orange Coast College',
  'San Joaquin Delta College',
  'College of San Mateo',
  'Los Angeles City College',
  'El Camino College',
  'Irvine Valley College',
  'Santa Ana College',
];

const TARGET_UC_NAMES = [
  'University of California, Los Angeles',
  'University of California, San Diego',
  'University of California, Irvine',
];

const TARGET_CSU_NAMES = [
  'California State University, Los Angeles',
  'San Diego State University',
  'San Jose State University',
];

const MAJOR_KEYWORDS = [
  'Computer Science',
  'Computer Engineering',
  'Computer Information Systems',
  'Information Systems',
  'Software Engineering',
  'CSE: Computer Science',
];

function norm(s) {
  return s.toLowerCase().replace(/\s+/g, ' ').trim();
}

async function fetchJson(url, timeoutMs = 15000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { accept: 'application/json,text/plain' },
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch {
      throw new Error(`Failed JSON parse for ${url}: ${text.slice(0, 200)}`);
    }
  } finally {
    clearTimeout(t);
  }
}

function pickInstitutionByName(institutions, name) {
  const wanted = norm(name);
  for (const inst of institutions) {
    for (const nm of inst.names ?? []) {
      if (norm(nm.name) === wanted) return inst;
    }
  }
  // fallback: contains
  for (const inst of institutions) {
    for (const nm of inst.names ?? []) {
      if (norm(nm.name).includes(wanted) || wanted.includes(norm(nm.name))) return inst;
    }
  }
  return null;
}

function assistToInstitutionRecord(inst, type) {
  const currentName = (inst.names?.find(n => !n.hideInList)?.name) || inst.names?.[0]?.name || `ASSIST Institution ${inst.id}`;
  const shortName = inst.code?.trim() || null;
  return {
    ipedsCode: `ASSIST_${inst.id}`,
    assistId: inst.id,
    name: currentName,
    shortName,
    state: 'CA',
    country: 'US',
    type,
    website: 'https://assist.org',
    isActive: true,
  };
}

function cleanPdfText(s) {
  return s
    .replace(/[\u200B-\u200D\uFEFF]/g, '') // zero-width chars
    .replace(/\u00A0/g, ' ') // nbsp
    .replace(/\s+/g, ' ')
    .trim();
}

function parseCourseFromSide(sideTextRaw) {
  const sideText = cleanPdfText(sideTextRaw);

  const creditsMatch = sideText.match(/\((\d+\.\d{2})\)/);
  const credits = creditsMatch ? creditsMatch[1] : null;

  // course code is first token(s) like ABC 123A or ABCD 12
  const codeMatch = sideText.match(/^([A-Z]{2,6})\s*([0-9]{1,4}[A-Z]?)\b/);
  if (!codeMatch) return null;
  const code = `${codeMatch[1]} ${codeMatch[2]}`.replace(/\s+/g, ' ').trim();

  let title = null;
  const titleMatch = sideText.match(/-\s*(.*?)\s*\(\d+\.\d{2}\)/);
  if (titleMatch) title = titleMatch[1].replace(/\s+/g, ' ').trim();

  return { code, title, credits };
}

function extractMappingsFromPdfText(textRaw) {
  const text = textRaw.replace(/[\u200B-\u200D\uFEFF]/g, '').replace(/\u00A0/g, ' ');
  const lines = text.split(/\r?\n/);
  const mappings = [];

  for (const lineRaw of lines) {
    const line = lineRaw.replace(/[\u200B-\u200D\uFEFF]/g, '').replace(/\u00A0/g, ' ');
    if (!line.includes('←')) continue;
    const [left, right] = line.split('←');
    if (!left || !right) continue;

    if (/No Course Articulated/i.test(right)) continue;

    const tgt = parseCourseFromSide(left);
    const src = parseCourseFromSide(right);
    if (!tgt || !src) continue;
    if (!tgt.credits || !src.credits) continue;

    mappings.push({
      source: src,
      target: tgt,
      creditsTransferred: tgt.credits,
      equivalencyType: 'EXACT',
      notes: null,
    });
  }

  return mappings;
}

function pickReport(reports) {
  const scored = [];
  for (const r of reports ?? []) {
    const label = r.label || '';
    const lnorm = norm(label);
    let score = 0;
    for (const kw of MAJOR_KEYWORDS) {
      if (lnorm.includes(norm(kw))) score += 10;
    }
    if (score > 0) scored.push({ r, score });
  }
  scored.sort((a,b) => b.score - a.score);
  return scored[0]?.r || null;
}

function downloadPdf(key, outPath) {
  const url = `https://assist.org/api/artifacts/${key}`;
  const buf = execFileSync('curl', ['-L', '-sS', url]);
  fs.writeFileSync(outPath, buf);
}

function pdftotextLayout(pdfPath) {
  const txt = execFileSync('pdftotext', ['-layout', pdfPath, '-'], { encoding: 'utf8' });
  return txt;
}

async function main() {
  const institutions = await fetchJson('https://assist.org/api/institutions');

  const cccs = TOP_CCC_NAMES
    .map(n => ({ name: n, inst: pickInstitutionByName(institutions, n) }))
    .filter(x => x.inst);

  const targets = [...TARGET_UC_NAMES, ...TARGET_CSU_NAMES]
    .map(n => ({ name: n, inst: pickInstitutionByName(institutions, n) }))
    .filter(x => x.inst);

  const institutionRecords = [];

  for (const c of cccs) institutionRecords.push(assistToInstitutionRecord(c.inst, 'COMMUNITY_COLLEGE'));
  for (const t of targets) {
    const type = t.name.startsWith('University of California') ? 'STATE_UNIVERSITY' : 'STATE_UNIVERSITY';
    institutionRecords.push(assistToInstitutionRecord(t.inst, type));
  }

  const coursesByInstitution = new Map(); // ipedsCode -> Map(code->course)
  const equivalencies = [];

  let pdfCount = 0;

  for (const c of cccs) {
    for (const t of targets) {
      try {
        const agreement = await fetchJson(`https://assist.org/api/agreements?receivingInstitutionId=${t.inst.id}&sendingInstitutionId=${c.inst.id}&academicYearId=${ACADEMIC_YEAR_ID}&categoryCode=major`);
        const report = pickReport(agreement.reports);
        if (!report || typeof report.key !== 'number') continue; // only handle legacy numeric keys

        const pdfPath = path.join(OUT_DIR, `assist_${ACADEMIC_YEAR_ID}_${c.inst.id}_to_${t.inst.id}_${report.key}.pdf`);
        if (!fs.existsSync(pdfPath)) {
          downloadPdf(report.key, pdfPath);
          pdfCount++;
        }

        const text = pdftotextLayout(pdfPath);
        const mappings = extractMappingsFromPdfText(text);
        if (!mappings.length) continue;

        const srcIpeds = `ASSIST_${c.inst.id}`;
        const tgtIpeds = `ASSIST_${t.inst.id}`;

        if (!coursesByInstitution.has(srcIpeds)) coursesByInstitution.set(srcIpeds, new Map());
        if (!coursesByInstitution.has(tgtIpeds)) coursesByInstitution.set(tgtIpeds, new Map());

        for (const m of mappings) {
          const srcMap = coursesByInstitution.get(srcIpeds);
          const tgtMap = coursesByInstitution.get(tgtIpeds);

          if (!srcMap.has(m.source.code)) {
            srcMap.set(m.source.code, {
              institutionIpedsCode: srcIpeds,
              code: m.source.code,
              title: m.source.title || m.source.code,
              description: null,
              credits: m.source.credits,
              department: m.source.code.split(' ')[0],
              level: 'LOWER_DIVISION',
              isActive: true,
            });
          }
          if (!tgtMap.has(m.target.code)) {
            tgtMap.set(m.target.code, {
              institutionIpedsCode: tgtIpeds,
              code: m.target.code,
              title: m.target.title || m.target.code,
              description: null,
              credits: m.target.credits,
              department: m.target.code.split(' ')[0],
              level: 'LOWER_DIVISION',
              isActive: true,
            });
          }

          equivalencies.push({
            sourceInstitutionIpedsCode: srcIpeds,
            targetInstitutionIpedsCode: tgtIpeds,
            sourceCourseCode: m.source.code,
            targetCourseCode: m.target.code,
            creditsTransferred: m.creditsTransferred,
            equivalencyType: m.equivalencyType,
            electiveCategory: null,
            minimumGrade: 'C',
            notes: `ASSIST agreement ${ACADEMIC_YEAR_ID} reportKey=${report.key} major=${report.label}`,
            sourceUrl: `https://assist.org/api/artifacts/${report.key}`,
          });
        }
      } catch (e) {
        // ignore pair failures
      }
    }
  }

  const courses = [];
  for (const [, map] of coursesByInstitution) {
    for (const [, c] of map) courses.push(c);
  }

  fs.writeFileSync(path.join(OUT_DIR, 'institutions.json'), JSON.stringify(institutionRecords, null, 2));
  fs.writeFileSync(path.join(OUT_DIR, 'courses.json'), JSON.stringify(courses, null, 2));
  fs.writeFileSync(path.join(OUT_DIR, 'equivalencies.json'), JSON.stringify(equivalencies, null, 2));

  fs.writeFileSync(path.join(OUT_DIR, 'meta.json'), JSON.stringify({
    academicYearId: ACADEMIC_YEAR_ID,
    pdfDownloaded: pdfCount,
    institutions: institutionRecords.length,
    courses: courses.length,
    equivalencies: equivalencies.length,
    createdAt: new Date().toISOString(),
  }, null, 2));

  console.log(`Done. institutions=${institutionRecords.length} courses=${courses.length} equivalencies=${equivalencies.length} pdfs=${pdfCount}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
