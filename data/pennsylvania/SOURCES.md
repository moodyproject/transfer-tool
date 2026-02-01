# Pennsylvania Sources

Primary source used for this seed dataset:

- PA College Transfer (formerly PA TRAC) – Course Equivalencies
  - https://collegetransfer.pa.gov/Search-Tools/Course-Equivalencies
  - Search results pages are server-rendered HTML with per-equivalency IDs and per-course IDs.

Notes:
- The PA College Transfer site includes some institutions in its typeahead (e.g., Penn State) that may not have published course equivalencies in this system.
- This seed script currently pulls a small set of known-valid pairs (community colleges → PASSHE/public universities). Expand `PAIRS` in the scraper to widen coverage.
