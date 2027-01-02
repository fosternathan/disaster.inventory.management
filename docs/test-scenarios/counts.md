# Test scenarios: counts and count sheets

What it does: [counts.md](../features/counts.md). How scenarios work: [test-scenarios.md](../test-scenarios.md).

## Covered by the sample data

| # | Scenario | Sample data (tornado DR unless noted) | API test (`ScenarioSeedTests`) | Screen (phase) |
|---|---|---|---|---|
| 9 | Counts: found, not found, unexpected, and an unfinished count | Completed count (3 found, 1 not found so Missing, 2 unexpected) and an open one | `Scenario_9_...` | Counts (2) |

## Scenarios

Tests named without a file are in `EquipmentControllerTests` (`Scenario_N_...`), `SqlServerTests` and `e2e/equipment.spec.ts`.

| # | Scenario | Test |
|---|---|---|
| 37 | A count finds items on the shelf and flags unknown and misplaced numbers | `Scenario_37_...` |
| 38 | Scanning the same number twice adds one line (safe to replay offline) | `Scenario_38_...` |
| 39 | Completing a count marks unscanned items Missing and takes them off the shelf | `Scenario_39_...`; e2e `a count marks...` |
| 40 | A finished count refuses scans and a second completion; one open count per location | `Scenario_40_...` |
| 41 | Counts are scoped to the DR | `Scenario_41_...` |
| 42 | The queries translate to SQL and a count runs end to end | `The_equipment_endpoints_translate_to_SQL...` |
| 182 | A count shows what does not match, then marks and clears missing stock | `CountsReviewTests`, `equipmentPages.test.tsx` |
| 198 | A count sheet prints what a location holds, with tick boxes and blank lines | `CountSheetTests`, `countSheet.test.tsx`, `equipment.spec.ts` |
| 199 | No count sheet for a location of another DR | `CountSheetTests` |
| 200 | The count sheet says whether each case is still sealed; a box says nothing | `CountSheetTests`, `equipment.spec.ts` |
| 201 | Each item on the count sheet has a barcode that reads back as its item number | `CountSheetTests` |
| 202 | Print a count sheet or start a count from the Inventory and Locations screens, as far as the role allows | `equipmentPages.test.tsx`, `equipment.spec.ts` |
| 204 | Admin, Full Access and Logistics Fulfillment print a count sheet for any location, on any DR, a warehouse or an outside place | `CountSheetTests`, `equipmentPages.test.tsx`, `equipment.spec.ts` |
| 205 | Nobody else can print for a location outside their DR | `CountSheetTests` |
