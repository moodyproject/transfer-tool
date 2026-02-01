# Illinois transfer data (seed)

This folder contains a first-pass Illinois dataset based on **Illinois Articulation Initiative (IAI)** data published via **iTransfer / iManage**.

## What this dataset represents

- `institutions.json`: IAI participating institutions scraped from iManage (includes `sourceOrgId` = iManage `Key`).
- `courses.json`: Courses observed while scraping a small set of IAI identifiers + an `il-iai` pseudo-institution.
- `equivalencies.json`: Mappings of **institution course -> IAI identifier** (treated as `targetInstitutionId = il-iai`).

This is **not** a full institution-to-institution equivalency database; it is a useful intermediary layer because many IL schools align transferability to IAI identifiers.

## How to regenerate / expand

Run:

```bash
cd /Users/moud/coding/transferTool/app
node scripts/scrape-illinois-iai.mjs
```

To expand coverage, edit `IAI_CODES_TO_SCRAPE` in `scripts/scrape-illinois-iai.mjs`.

## Source

See `SOURCES.md`.
