# Illinois (IAI / iTransfer) Sources

- Participating institutions list (incl. institution keys): https://imanage.itransfer.org/OUCampusIAI/schools/participating.aspx
- Course offering-to-IAI mappings were scraped from iManage endpoints like:
  - https://imanage.itransfer.org/OUCampusIAI/courses/listGECCCourses.aspx
  - https://imanage.itransfer.org/OUCampusIAI/courses/listMajorCourses.aspx

Notes:
- The produced equivalencies map institution courses -> IAI identifiers (not direct institution-to-institution equivalencies).
- You can expand `IAI_CODES_TO_SCRAPE` in scripts/scrape-illinois-iai.mjs to collect more mappings.
