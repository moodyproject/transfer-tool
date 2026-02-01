# Ivy League Transfer Equivalency Data

Scraped: 2026-02-01

## Overview

This directory contains transfer credit equivalency data for all 8 Ivy League universities as **target** institutions.

## Data Files

### `institutions.json`
Contains all 8 Ivy League institutions plus 9 feeder schools found in equivalency databases:
- **Ivy League (8):** Harvard, Yale, Princeton, Columbia (CC & GS), Cornell, Penn, Brown, Dartmouth
- **Feeder Schools (9):** Barnard, Miami Dade College, CUNY BMCC, Mercer County CC, Bunker Hill CC, CCSF, Bucks County CC, CCP, Foothill College

### `courses.json`
Contains:
- 27 Ivy League courses (primarily those with AP/IB equivalencies)
- 27 AP exam definitions
- 7 IB exam definitions

### `equivalencies.json`
Contains AP/IB credit policies for each Ivy:
- **Cornell:** 17+ AP equivalencies, detailed IB/A-Level mappings
- **Yale:** Acceleration credit system (max 2 per subject)
- **Columbia GS:** AP/IB accepted toward 60 credit max
- **Penn:** Uses XCAT system for evaluation
- **Princeton:** Selective AP credit (5 required for most)
- **Harvard:** NO AP credit (placement only)
- **Brown:** NO AP credit
- **Dartmouth:** NO AP credit (very limited)

## Key Findings

### Schools That Accept AP Credit
1. Cornell - Most generous, has TES database
2. Yale - "Acceleration credit" system
3. Columbia GS - Standard AP credit
4. Penn - Through XCAT evaluation
5. Princeton - Selective, usually needs 5
6. Harvard Extension - Accepts (different from Harvard College)

### Schools That DON'T Accept AP Credit
1. **Harvard College** - Placement only
2. **Brown** - No AP credit
3. **Dartmouth** - Very limited, online not accepted

### Public Equivalency Databases
- **Cornell:** [TES Database](https://tes.collegesource.com/publicview/TES_publicview01.aspx?rid=8bc19956-3f18-404e-bed5-2133f968babd&aid=dda2c4cc-f150-43bb-ac01-ff97bdca5399)
- **Penn:** XCAT (Internal tool, requires Penn login)
- **Others:** Individual evaluation only

## Transfer Policy Highlights

### Cornell (Most Transfer-Friendly Ivy)
- Max 60 transfer credits (66 for Engineering, 64 for Architecture)
- Min grade: C
- 80% similarity threshold for equivalencies
- Has CALS-specific transfer database
- Study abroad doesn't count toward limits

### Yale
- Acceleration credit system, not direct credit
- Max 2 acceleration credits per subject
- 18 course credits from Yale required
- Min 4 terms at Yale

### Harvard College
- AP/IB used ONLY for placement
- Max 16 courses (8 year-long) transferable
- No public equivalency list
- Case-by-case evaluation

### Brown
- NO AP credit whatsoever
- Max 15 of 30 credits from transfer
- 4 semester hours = 1 Brown credit
- Courses must be 4+ weeks

### Dartmouth
- Max 17 credits transferable
- Online courses NOT accepted
- Pass/Fail NOT accepted
- Max 4 credits pre-matriculation for first-years

## Usage

Run the seed script:
```bash
npx ts-node prisma/seed-ivy-league.ts
```

Or add to package.json:
```json
{
  "scripts": {
    "seed:ivy": "ts-node prisma/seed-ivy-league.ts"
  }
}
```

## Data Sources

- Cornell Registrar: https://registrar.cornell.edu/credit-evaluation-services
- Cornell CALS Transfer: https://transferequiv.cals.cornell.edu/
- Yale YCPS: https://catalog.yale.edu/ycps/
- Harvard College: https://college.harvard.edu/
- Harvard Extension: https://extension.harvard.edu/
- Princeton Advising: https://advising.princeton.edu/
- Penn College: https://www.college.upenn.edu/
- Brown College: https://college.brown.edu/
- Dartmouth Registrar: https://www.dartmouth.edu/reg/
- College Board AP: https://apstudents.collegeboard.org/

## Notes

1. **Ivy League schools are selective about transfers** - Most evaluate individually
2. **AP/IB credit varies significantly** - Some schools give none
3. **Course-to-course equivalencies are rare** - Cornell's TES is the exception
4. **Community college credit often limited** - Especially at Harvard, Brown, Dartmouth
5. **Online courses often not accepted** - Princeton and Dartmouth explicitly exclude

## Data Freshness

This data was scraped in February 2026. Transfer policies change annually - verify with official sources before making decisions.
