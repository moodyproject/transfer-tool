// Fetches publicly accessible Florida SCNS (flscns.fldoe.org) seed data.
// NOTE: Many SCNS interactive features (POST-backed reports/search) appear to require an authenticated
// session with Session["Email"] set; anonymous POSTs currently 500.
// This seed only captures what is available via anonymous GET HTML.
//
// Usage:
//   node data/florida/seed-scns.mjs

import fs from 'node:fs/promises';
import path from 'node:path';
import https from 'node:https';

const OUT_DIR = path.resolve('data/florida');

function httpsGet(url, { headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    https
      .get(url, { headers: { 'User-Agent': 'Mozilla/5.0', ...headers } }, (res) => {
        const chunks = [];
        res.on('data', (d) => chunks.push(d));
        res.on('end', () => {
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      })
      .on('error', reject);
  });
}

function cookieFromSetCookie(setCookie = []) {
  return setCookie.map((s) => s.split(';')[0]).join('; ');
}

function extractSelectOptions(html, selectId) {
  const idx = html.indexOf(`id=\"${selectId}\"`);
  if (idx === -1) return [];
  const start = html.lastIndexOf('<select', idx);
  const end = html.indexOf('</select>', start);
  if (start === -1 || end === -1) return [];
  const block = html.slice(start, end + 9);
  const opts = [...block.matchAll(/<option[^>]*value=\"([^\"]*)\"[^>]*>([^<]*)<\/option>/g)].map(
    (m) => ({ value: m[1], label: m[2].trim() })
  );
  return opts;
}

function slugify(s) {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 80);
}

function makeId(prefix, valueOrCode) {
  return `${prefix}-${slugify(String(valueOrCode))}`;
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });

  // Establish session cookie (some pages expect ASP.NET_SessionId)
  const home = await httpsGet('https://flscns.fldoe.org/');
  const cookie = cookieFromSetCookie(home.headers['set-cookie'] || []);

  // Institutions: from PbInstituteSearch.aspx filter dropdown
  const instPage = await httpsGet('https://flscns.fldoe.org/PbInstituteSearch.aspx', {
    headers: { Cookie: cookie },
  });
  const instOpts = extractSelectOptions(instPage.body, 'ContentPlaceHolder1_ddlFilterInstitution');
  const institutions = instOpts
    .filter((o) => o.value && o.value !== '%' && o.label)
    .map((o) => {
      // label format often: "UF - UNIVERSITY OF FLORIDA" or "BC - BROWARD COLLEGE"
      const m = o.label.match(/^([A-Z0-9]{1,10})\s*-\s*(.*)$/);
      const code = m?.[1] ?? o.label.slice(0, 10);
      const name = m?.[2] ?? o.label;
      return {
        id: makeId('fl', code),
        state: 'FL',
        code,
        name,
        scnsInstitutionValue: o.value,
        source: {
          type: 'OTHER',
          name: 'Florida Statewide Course Numbering System (SCNS) - Institution list',
          url: 'https://flscns.fldoe.org/PbInstituteSearch.aspx',
        },
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  // Prefix taxonomy: from TaxonomyList.aspx prefix filter dropdown
  const taxPage = await httpsGet('https://flscns.fldoe.org/TaxonomyList.aspx', {
    headers: { Cookie: cookie },
  });
  const prefixOpts = extractSelectOptions(taxPage.body, 'ContentPlaceHolder1_ddlFilterDiscipPrefix');
  const prefixes = prefixOpts
    .filter((o) => o.value && o.value !== '%' && o.label)
    .map((o) => {
      // label format: "ACG - ACCOUNTING: GENERAL"
      const m = o.label.match(/^([A-Z]{2,4})\s*-\s*(.*)$/);
      const prefix = m?.[1] ?? o.value;
      const title = m?.[2] ?? o.label;
      return {
        id: makeId('fl-prefix', prefix),
        state: 'FL',
        prefix,
        title,
        source: {
          type: 'OTHER',
          name: 'Florida SCNS Taxonomy List (Prefix options)',
          url: 'https://flscns.fldoe.org/TaxonomyList.aspx',
        },
      };
    })
    .sort((a, b) => a.prefix.localeCompare(b.prefix));

  // Write files
  await fs.writeFile(path.join(OUT_DIR, 'institutions.json'), JSON.stringify(institutions, null, 2));
  await fs.writeFile(path.join(OUT_DIR, 'courses.json'), JSON.stringify(prefixes, null, 2));
  await fs.writeFile(path.join(OUT_DIR, 'equivalencies.json'), JSON.stringify([], null, 2));

  const meta = {
    state: 'FL',
    generatedAt: new Date().toISOString(),
    sources: [
      { name: 'SCNS', url: 'https://flscns.fldoe.org/' },
      { name: 'SCNS Institutions (public filter dropdown)', url: 'https://flscns.fldoe.org/PbInstituteSearch.aspx' },
      { name: 'SCNS Taxonomy List', url: 'https://flscns.fldoe.org/TaxonomyList.aspx' },
    ],
    notes: [
      'SCNS pages render useful GET-accessible dropdown datasets (institutions and prefix taxonomy).',
      'Anonymous POST-backed features (reports/search, flatfile download) returned HTTP 500 because server expects Session["Email"] to be populated (likely authenticated workflow).',
      'Equivalencies are not enumerated here; Florida transfer is governed by SCNS common course numbers and statewide articulation policies.',
    ],
  };
  await fs.writeFile(path.join(OUT_DIR, 'meta.json'), JSON.stringify(meta, null, 2));

  console.log(`Wrote: ${institutions.length} institutions, ${prefixes.length} prefixes`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
