# Wisconsin transfer equivalency data sources (current scrape)

## Primary source used

### University of Wisconsin–Milwaukee (UWM) — Transfer Equivalency Database (TED)
- Landing page: https://web.uwm.edu/registrar/tools/ted
- Public JSON endpoints discovered from `https://web.uwm.edu/registrar/js/ted.js`
  - All equivalencies for a given external institution id:
    - `GET https://web.uwm.edu/registrar/tools/ted/submitform/get/{ext_org_id}`
  - Subjects list for a given external institution id:
    - `GET https://web.uwm.edu/registrar/tools/ted/subjects/get/{ext_org_id}`
  - Course numbers for a given external institution + subject:
    - `GET https://web.uwm.edu/registrar/tools/ted/coursesnbr/get/{ext_org_id}/{school_sub}`

This scrape uses `submitform/get/{ext_org_id}` for selected Wisconsin Technical College System (WTCS) institutions.

## What was collected
- **Source institutions**: Selected WTCS colleges present in TED (Blackhawk, Chippewa Valley, Fox Valley, Gateway, Lakeshore, Madison College, Milwaukee Area, Moraine Park, Mid-State, Northcentral, Northeast Wisconsin, Waukesha County, Western).
- **Target institution**: University of Wisconsin–Milwaukee.
- Fields captured per mapping row (when available):
  - external institution name
  - external subject + course number
  - transfer description
  - UWM subject + catalog number + description
  - credits (using `rtce_units_minimum_to`)
  - GER / footnotes (when present)
  - begin/end dates

## Limitations / caveats
- TED is explicitly **unofficial**; determinations can change and are subject to review upon official transcript evaluation.
- Endpoints return **previously evaluated** coursework only.
- The scraped rows do not clearly distinguish *exact vs partial* equivalencies; this dataset applies a best-effort heuristic:
  - `TRAN-*`, `X*`, `U*`, and similar buckets are treated as `ELECTIVE`
  - `TRAN-NO` / non-transferable markers are treated as `NO_CREDIT`
  - otherwise treated as `EXACT`
- Course titles/descriptions for the *source* institutions are not always true course titles (TED provides a “Transfer Description” field). These are stored as-is.
- Credits are taken from `rtce_units_minimum_to` which appears to represent the UWM credit/units awarded for the equivalency row.

## Not scraped (found but not accessible without login / not scrape-friendly)
- **Transferology** (used by UW–Madison and others): requires user interaction/account; not scraped.
- UW System “Transfer Information System (TIS)” documentation exists publicly but the full live course equivalency dataset is not available as an open, easily scrapable API.
