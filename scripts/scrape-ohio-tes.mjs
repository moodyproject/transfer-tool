import fs from 'fs/promises';

// Scraper scaffold for Collegesource TES Public View.
//
// Goal: download transfer equivalency rows for Ohio institutions that publish via TES.
// Many schools expose an institution-specific RID in the TES URL:
//   https://tes.collegesource.com/publicview/TES_publicview01.aspx?rid=<RID>
//
// This script currently:
// - Implements a resilient WebForms POST helper (cookies + hidden fields)
// - Attempts to trigger the built-in “Export to Excel” button
// - Writes the raw export (xlsx/xls/html) to data/ohio/raw/
//
// You still need to fill in OHIO_TES_TARGETS with real RID values.

const OUT_DIR = new URL('../data/ohio/', import.meta.url);
const RAW_DIR = new URL('./raw/', OUT_DIR);

/**
 * Fill these with verified RID values.
 * Tip: many institutions link to TES from their transfer credit page.
 */
const OHIO_TES_TARGETS = [
  // { id: 'oh-osu', name: 'The Ohio State University', rid: 1234 },
  // { id: 'oh-uc', name: 'University of Cincinnati', rid: 5678 },
  // { id: 'oh-ou', name: 'Ohio University', rid: 9012 },
];

function parseHiddenFields(html) {
  const fields = {};
  // WebForms hidden inputs: __EVENTVALIDATION, _VSTATE, __VIEWSTATE, etc.
  const re = /<input[^>]+type="hidden"[^>]*>/gi;
  let m;
  while ((m = re.exec(html))) {
    const tag = m[0];
    const name = /name="([^"]+)"/i.exec(tag)?.[1];
    const value = /value="([^"]*)"/i.exec(tag)?.[1] ?? '';
    if (name) fields[name] = value;
  }
  return fields;
}

function extractSetCookie(setCookieHeaders) {
  // Keep only cookie pairs, drop attributes.
  return (setCookieHeaders ?? []).map((c) => c.split(';')[0]).join('; ');
}

async function httpGet(url, cookie) {
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; transferTool/1.0; +https://example.local)',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      ...(cookie ? { Cookie: cookie } : {}),
    },
  });

  const setCookie = extractSetCookie(res.headers.getSetCookie?.() ?? res.headers.raw?.()['set-cookie']);
  const text = await res.text();
  return { res, text, setCookie };
}

async function httpPost(url, form, cookie) {
  const body = new URLSearchParams(form);
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; transferTool/1.0; +https://example.local)',
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      'Accept': '*/*',
      ...(cookie ? { Cookie: cookie } : {}),
      'Origin': 'https://tes.collegesource.com',
      'Referer': url,
    },
    body,
  });

  const setCookie = extractSetCookie(res.headers.getSetCookie?.() ?? res.headers.raw?.()['set-cookie']);
  const buf = Buffer.from(await res.arrayBuffer());
  return { res, buf, setCookie };
}

async function exportTesRid({ id, name, rid }) {
  const url = `https://tes.collegesource.com/publicview/TES_publicview01.aspx?rid=${rid}`;

  // 1) Load page to get hidden fields + cookies
  const first = await httpGet(url);
  const cookie = first.setCookie;
  const hidden = parseHiddenFields(first.text);

  if (!hidden.__EVENTVALIDATION && !hidden._VSTATE) {
    throw new Error(`Could not parse WebForms hidden fields for rid=${rid} (${name}).`);
  }

  // 2) Trigger a search (some RIDs default to a selected institution)
  // NOTE: If the institution is not selected by RID, this will likely return 0 rows.
  const searchForm = {
    ...hidden,
    __EVENTTARGET: 'btnCourseEQSearch',
    __EVENTARGUMENT: '',
    // Default filters
    rblEffectiveDate: '3', // Both
    tbxCourseCode: '',
    rblCourseCodeType: '3', // Both
    ddlRecordsPerPage: '200',
    ddlSortListBy: '1',
  };

  const search = await httpPost(url, searchForm, cookie);

  // 3) Re-parse hidden fields from the search response (needed for export postback)
  const searchHtml = search.buf.toString('latin1');
  const hidden2 = parseHiddenFields(searchHtml);

  // 4) Trigger export
  const exportForm = {
    ...hidden2,
    __EVENTTARGET: 'btnExportToExcel',
    __EVENTARGUMENT: '',
  };

  const exp = await httpPost(url, exportForm, cookie);

  // 5) Write raw file. TES sometimes returns HTML, XLS, or an error page.
  const ct = exp.res.headers.get('content-type') || 'application/octet-stream';
  const ext = ct.includes('excel') || ct.includes('spreadsheet') ? 'xls' : 'bin';

  await fs.mkdir(RAW_DIR, { recursive: true });
  const outPath = new URL(`${id}__rid-${rid}.${ext}`, RAW_DIR);
  await fs.writeFile(outPath, exp.buf);

  return { id, name, rid, contentType: ct, bytes: exp.buf.length, outFile: outPath.pathname };
}

async function main() {
  if (OHIO_TES_TARGETS.length === 0) {
    console.log('No OHIO_TES_TARGETS configured yet. Add rid values and re-run.');
    return;
  }

  const results = [];

  for (const t of OHIO_TES_TARGETS) {
    console.log(`Exporting TES equivalencies for ${t.name} (rid=${t.rid})...`);
    try {
      const r = await exportTesRid(t);
      results.push(r);
      console.log(`  -> wrote ${r.bytes} bytes (${r.contentType}) to ${r.outFile}`);
    } catch (e) {
      console.error(`  !! failed for ${t.name} (rid=${t.rid}):`, e?.message || e);
    }
  }

  await fs.mkdir(OUT_DIR, { recursive: true });
  await fs.writeFile(new URL('tes-export-results.json', OUT_DIR), JSON.stringify(results, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
