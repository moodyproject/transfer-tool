import fs from "fs";
import path from "path";
import crypto from "crypto";

const DATA_DIR = path.join(process.cwd(), "data", "newyork");
const RAW_DIR = path.join(DATA_DIR, "raw");
fs.mkdirSync(RAW_DIR, { recursive: true });

const BASE = "https://explorer.cuny.edu";

const TARGET_COLLEGES = [
  { id: "BAR01", name: "Baruch College" },
  { id: "BMC01", name: "Borough of Manhattan CC" },
  { id: "BCC01", name: "Bronx CC" },
  { id: "BKL01", name: "Brooklyn College" },
  { id: "CTY01", name: "City College" },
  { id: "CSI01", name: "College of Staten Island" },
  { id: "NCC01", name: "Guttman CC" },
  { id: "HOS01", name: "Hostos CC" },
  { id: "HTR01", name: "Hunter College" },
  { id: "JJC01", name: "John Jay College" },
  { id: "KCC01", name: "Kingsborough CC" },
  { id: "LAG01", name: "LaGuardia CC" },
  { id: "LEH01", name: "Lehman College" },
  { id: "MEC01", name: "Medgar Evers College" },
  { id: "NYT01", name: "NYC College of Technology" },
  { id: "QNS01", name: "Queens College" },
  { id: "QCC01", name: "Queensborough CC" },
  { id: "SLU01", name: "School of Labor & Urban Studies" },
  { id: "SPS01", name: "School of Professional Studies" },
  { id: "YRK01", name: "York College" },
];

const TARGET_COLLEGE_PARAM = TARGET_COLLEGES.map((c) => c.id).join(",");

function hashId(prefix, s) {
  const h = crypto.createHash("sha1").update(String(s)).digest("hex").slice(0, 24);
  return `${prefix}_${h}`;
}

function stripHtml(s) {
  return String(s)
    .replace(/<\/span>/g, " ")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/\\s+/g, " ")
    .trim();
}

async function postFormJson(url, params) {
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (Array.isArray(v)) {
      for (const item of v) body.append(k, item);
    } else if (v !== undefined && v !== null) {
      body.append(k, String(v));
    }
  }

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded; charset=UTF-8",
      "user-agent": "transferTool-scraper/1.0",
    },
    body,
  });

  if (!res.ok) {
    const t = await res.text();
    throw new Error(`POST ${url} failed: ${res.status} ${res.statusText}: ${t.slice(0, 300)}`);
  }

  return await res.json();
}

async function main() {
  // 1) get full non-CUNY college list (depends on target college selection; we pick Brooklyn College)
  const colleges = await postFormJson(`${BASE}/ajax/non_cuny_college`, { college: "BKL01" });
  fs.writeFileSync(path.join(RAW_DIR, "noncuny_colleges_BKL01.json"), JSON.stringify(colleges, null, 2));

  const sunyCC = colleges
    .filter((c) => /\bSuny\b/i.test(c.EXT_SOURCE_COLLEGE_NAME) && /\bCC\b/i.test(c.EXT_SOURCE_COLLEGE_NAME))
    .map((c) => ({
      extId: c.EXT_SOURCE_COLLEGE_ID,
      name: c.EXT_SOURCE_COLLEGE_NAME,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  // Focus subset: top-ish NY community colleges (by size/popularity) + a couple others.
  const focusNames = new Set([
    "Suny Nassau CC",
    "Suny Suffolk CC Selden",
    "Suny Suffolk CC Riverhead",
    "Suny Westchester CC",
    "Suny Erie CC",
    "Suny Onondaga CC",
    "Suny Rockland CC",
  ]);

  const sources = sunyCC.filter((x) => focusNames.has(x.name));

  const institutionsById = new Map();
  const coursesByKey = new Map();
  const equivalencies = [];

  // Add CUNY targets as institutions
  for (const t of TARGET_COLLEGES) {
    const id = `ny-${t.id}`;
    institutionsById.set(id, {
      id,
      name: t.name,
      shortName: t.name,
      state: "NY",
      country: "US",
      type: t.name.includes("CC") ? "COMMUNITY_COLLEGE" : "STATE_UNIVERSITY",
      website: "https://www.cuny.edu/",
      sourceSystem: "CUNY Transfer Explorer",
      sourceOrgId: t.id,
    });
  }

  // Add SUNY CC as institutions
  for (const s of sources) {
    const id = `ny-${s.extId}`;
    institutionsById.set(id, {
      id,
      name: s.name,
      shortName: s.name,
      state: "NY",
      country: "US",
      type: "COMMUNITY_COLLEGE",
      website: "https://www.suny.edu/",
      sourceSystem: "CUNY Transfer Explorer",
      sourceOrgId: s.extId,
    });
  }

  const LIMIT_PER_SOURCE = 150;
  const RULE_BATCH = 50;

  for (const s of sources) {
    console.log(`Fetching course crosswalk rows for ${s.name} (${s.extId})...`);
    const coursesResp = await postFormJson(`${BASE}/ajax/non_cuny_college_courses2`, {
      college: s.extId,
      tcollege: TARGET_COLLEGE_PARAM,
    });

    fs.writeFileSync(
      path.join(RAW_DIR, `noncuny_college_courses2_${s.extId}.json`),
      JSON.stringify(coursesResp, null, 2)
    );

    const rows = coursesResp.data || [];

    // unique by (subject, course_number, target, essc)
    const uniq = new Map();
    for (const r of rows) {
      const k = [r.SUBJECT, r.COURSE_NUMBER, r.TARGET_COLLEGE, r.ESSC].join("|");
      if (!uniq.has(k)) uniq.set(k, r);
    }

    const selected = [...uniq.values()]
      .sort(
        (a, b) =>
          `${a.SUBJECT} ${a.COURSE_NUMBER} ${a.TARGET_COLLEGE}`.localeCompare(
            `${b.SUBJECT} ${b.COURSE_NUMBER} ${b.TARGET_COLLEGE}`
          )
      )
      .slice(0, LIMIT_PER_SOURCE);

    const rules = selected.map((r) => `${s.extId}${r.TARGET_COLLEGE}|${r.SUBJECT}|${r.ESSC}`);

    for (let i = 0; i < rules.length; i += RULE_BATCH) {
      const batch = rules.slice(i, i + RULE_BATCH);
      const rulesResp = await postFormJson(`${BASE}/ajax/get_cuny_transfer_rules`, { "rule[]": batch });
      const items = rulesResp.data || [];

      for (const item of items) {
        const rule = item.td5;

        // Parse basic mapping
        const sourceCollegeName = stripHtml(item.td1);
        const sourceCourseCode = stripHtml(item.td2); // e.g. "ABT 100"
        const targetCollegeName = stripHtml(item.td3);
        const targetCourseCode = stripHtml(item.td4); // e.g. "ELEC 1000"

        // Extract useful data attrs from td0 button HTML
        const td0 = String(item.td0);
        const mDest = td0.match(/data-destination=\"(\\d+)\"/);
        const mSource = td0.match(/data-source=\"([^\"]+)\"/);
        const mType = td0.match(/data-destination-offer=\"([^\"]+)\"/);
        const destination = mDest?.[1];
        const dataSource = mSource?.[1];
        const type = mType?.[1] ?? "1";

        // Fetch details to get credits
        let sourceCredits = null;
        let targetCredits = null;
        if (destination && dataSource) {
          const details = await postFormJson(`${BASE}/ajax/getNonCunyCourseDetails`, {
            rule,
            dataSource,
            destination,
            type,
            crsId: destination,
            offerNbr: "1",
          });

          const html = details.html || "";
          const credits = [...String(html).matchAll(/Credits:\s*([0-9]+(?:\\.[0-9]+)?)/gi)].map(
            (m) => Number(m[1])
          );
          if (credits.length === 1) {
            sourceCredits = credits[0];
            targetCredits = credits[0];
          } else if (credits.length >= 2) {
            sourceCredits = credits[0];
            targetCredits = credits[1];
          }
        }

        const sourceInstId = `ny-${s.extId}`;
        const targetInstId = `ny-${rule.slice(String(s.extId).length, String(s.extId).length + 5)}`; // CUNY code is 5 chars

        // Build / upsert courses
        const srcCourseKey = `${sourceInstId}::${sourceCourseCode}`;
        const dstCourseKey = `${targetInstId}::${targetCourseCode}`;

        const srcCourseId = coursesByKey.get(srcCourseKey)?.id ?? hashId("course", srcCourseKey);
        const dstCourseId = coursesByKey.get(dstCourseKey)?.id ?? hashId("course", dstCourseKey);

        if (!coursesByKey.has(srcCourseKey)) {
          coursesByKey.set(srcCourseKey, {
            id: srcCourseId,
            institutionId: sourceInstId,
            code: sourceCourseCode,
            title: td0.match(/data-courseTitle=\"([^\"]+)\"/)?.[1] ?? "",
            description: null,
            credits: sourceCredits ?? 0,
            department: sourceCourseCode.split(" ")[0],
            level: null,
            isActive: true,
          });
        }

        if (!coursesByKey.has(dstCourseKey)) {
          coursesByKey.set(dstCourseKey, {
            id: dstCourseId,
            institutionId: targetInstId,
            code: targetCourseCode,
            title: "",
            description: null,
            credits: targetCredits ?? 0,
            department: targetCourseCode.split(" ")[0],
            level: null,
            isActive: true,
          });
        }

        // Determine equivalency type
        let equivalencyType = "EXACT";
        if (/^ELEC\b/i.test(targetCourseCode) || /Elective/i.test(item.td4)) equivalencyType = "ELECTIVE";

        const creditsTransferred = targetCredits ?? sourceCredits ?? 0;

        equivalencies.push({
          id: hashId("eq", `${srcCourseId}=>${dstCourseId}:${equivalencyType}`),
          sourceInstitutionId: sourceInstId,
          targetInstitutionId: targetInstId,
          sourceCourseId: srcCourseId,
          targetCourseId: dstCourseId,
          creditsTransferred,
          equivalencyType,
          electiveCategory: equivalencyType === "ELECTIVE" ? "Elective Credit" : null,
          notes: `Rule: ${rule}. Source: ${sourceCollegeName}. Target: ${targetCollegeName}.`,
          effectiveFrom: null,
          effectiveUntil: null,
          source: {
            type: "API",
            name: "CUNY Transfer Explorer",
            url: "https://explorer.cuny.edu/noncuny",
          },
        });
      }
    }
  }

  const institutions = [...institutionsById.values()].sort((a, b) => a.name.localeCompare(b.name));
  const courses = [...coursesByKey.values()].sort((a, b) => (a.institutionId + a.code).localeCompare(b.institutionId + b.code));

  // de-dupe equivalencies by their unique key
  const eqUniq = new Map();
  for (const e of equivalencies) {
    const k = [e.sourceCourseId, e.targetInstitutionId, e.targetCourseId, e.equivalencyType].join("|");
    if (!eqUniq.has(k)) eqUniq.set(k, e);
  }
  const equivalenciesOut = [...eqUniq.values()];

  fs.writeFileSync(path.join(DATA_DIR, "institutions.json"), JSON.stringify(institutions, null, 2));
  fs.writeFileSync(path.join(DATA_DIR, "courses.json"), JSON.stringify(courses, null, 2));
  fs.writeFileSync(path.join(DATA_DIR, "equivalencies.json"), JSON.stringify(equivalenciesOut, null, 2));

  fs.writeFileSync(
    path.join(DATA_DIR, "README.md"),
    [
      "# New York (CUNY Transfer Explorer-derived)",
      "",
      "Data source:",
      "- https://explorer.cuny.edu/noncuny (Non-CUNY Courses, Trainings, and Exams)",
      "",
      "This dataset is a *sample* scrape focusing on several SUNY community colleges and CUNY targets.",
      "",
      "Limitations:",
      "- CUNY Transfer Explorer does not expose a documented public API; endpoints used here are reverse-engineered from site JS (explorer.cuny.edu/ajax/*).",
      "- Institutional names are taken from the site; no IPEDS codes provided.",
      "- Credits are parsed from HTML snippets returned by getNonCunyCourseDetails; may be missing/0 for some rows.",
      "- Limited to first N equivalencies per source college for runtime/volume.",
      "",
      `Generated: ${new Date().toISOString()}`,
    ].join("\n")
  );

  console.log("NY scrape complete", {
    institutions: institutions.length,
    courses: courses.length,
    equivalencies: equivalenciesOut.length,
  });
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
