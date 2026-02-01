# Florida (FL) sources

## Primary

- Florida Statewide Course Numbering System (SCNS)
  - Home: https://flscns.fldoe.org/
  - Institution list page (public GET; institutions available via filter dropdown): https://flscns.fldoe.org/PbInstituteSearch.aspx
  - Taxonomy list (public GET; prefix taxonomy available via filter dropdown): https://flscns.fldoe.org/TaxonomyList.aspx

## Notes / limitations

- SCNS provides strong statewide transfer alignment via **common course numbers** and articulation rules.
- While SCNS exposes a “FlatFile Download” and report/search pages, **anonymous POST-backed actions** returned HTTP 500 during scraping because the server code expects `Session["Email"]` to be populated (likely requiring authenticated workflow / logged-in session).
- As a result, this seed currently captures:
  - `institutions.json` (SCNS institution dropdown)
  - `courses.json` (SCNS prefix taxonomy dropdown; *not* full course-level inventory like `MAC2311`)
  - `equivalencies.json` is empty for now.

## Next steps to get full equivalencies

1. Obtain a SCNS login or identify a public endpoint for the flatfile/report exports.
2. If credentials are available, re-run the scraping approach using authenticated session cookies and download:
   - SCNS flatfile export (course inventory by institution)
   - Course description reports

