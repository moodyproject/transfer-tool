# Texas transfer equivalency sources (seed)

## Primary

### UT Austin Automated Transfer Equivalency (ATE) system
- Homepage / entry: https://admissions.utexas.edu/apply/transfer-resources/ate
- Search UI (sending institution course): https://utdirect.utexas.edu/nlogon/adm/ate/search2.WBX
- Results endpoint (form POST target): https://utdirect.utexas.edu/nlogon/adm/ate/search-results.WBX

Notes:
- Public, no login required.
- Contains evaluations for many Texas institutions (community colleges + universities).
- This repo’s `scripts/scrape-texas-ut-austin-ate.mjs` currently creates a **seed** dataset by querying a small set of high-frequency TCCNS courses (e.g., ENGL 1301/1302, HIST 1301/1302, GOVT 2305/2306, etc.) across selected major Texas senders.
- To expand coverage, add more senders and/or enumerate additional departments & course ranges.

## Secondary (not yet scraped here)

### Texas Common Course Numbering System (TCCNS)
- https://www.tccns.org/

### Texas Higher Education Coordinating Board (THECB)
- Transfer resources hub: https://www.highered.texas.gov/

### Other university transfer databases
- Texas A&M transfer course equivalency (varies by college/program)
- Texas Tech transfer equivalency (public search)
- UT System campuses often have separate tools

