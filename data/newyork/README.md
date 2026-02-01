# New York (CUNY Transfer Explorer-derived)

Data source:
- https://explorer.cuny.edu/noncuny (Non-CUNY Courses, Trainings, and Exams)

This dataset is a *sample* scrape focusing on several SUNY community colleges and CUNY targets.

Limitations:
- CUNY Transfer Explorer does not expose a documented public API; endpoints used here are reverse-engineered from site JS (explorer.cuny.edu/ajax/*).
- Institutional names are taken from the site; no IPEDS codes provided.
- Credits are parsed from HTML snippets returned by getNonCunyCourseDetails; may be missing/0 for some rows.
- Limited to first N equivalencies per source college for runtime/volume.

Generated: 2026-02-01T17:39:14.521Z