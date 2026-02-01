# Ohio transfer equivalency sources (WIP)

## Ohio statewide transfer (OhioHigherEd)
- Ohio Transfer 36 / OTM / TAG / CTAG are hosted by Ohio Department of Higher Education.
- I attempted to resolve `ohiohighered.org` / `www.ohiohighered.org` from this runtime and DNS returned **NXDOMAIN / no answer** (could be network/DNS restrictions in this environment).
- Once reachable, likely starting points:
  - https://www.ohiohighered.org/transfer
  - https://www.ohiohighered.org/transfer/transfermodule
  - https://www.ohiohighered.org/transfer/tag

## Collegesource TES (Transfer Evaluation System)
Many universities publish transfer equivalencies via the Collegesource “TES Public View” ASP.NET app.
- Base: https://tes.collegesource.com/publicview/TES_publicview01.aspx
- Notes:
  - Requires a browser-like User-Agent, otherwise may return 403.
  - Institution-specific access typically uses a numeric `rid` query param, e.g.
    `https://tes.collegesource.com/publicview/TES_publicview01.aspx?rid=<RID>`
  - To scrape Ohio institutions, we need the `rid` values for each target (OSU, Cincinnati, Ohio University, etc.). These are usually linked from each school’s “Transfer Credit” page.

## Target institutions (initial)
- Ohio State University
- University of Cincinnati
- Ohio University
- Major Ohio community colleges (to be enumerated)
