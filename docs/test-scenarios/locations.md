# Test scenarios: locations and warehouses

What it does: [locations.md](../features/locations.md). How scenarios work: [test-scenarios.md](../test-scenarios.md).

## Covered by the sample data

| # | Scenario | Sample data (tornado DR unless noted) | API test (`ScenarioSeedTests`) | Screen (phase) |
|---|---|---|---|---|
| 11 | Locations: parent and child, storage spot (not a site), closed site, national center | `DROHQ` > `SHELTER`, `CLOSET`, `OLDSITE` closed, `LFC` with no DR | `Scenario_11_...` | Locations (2) |

## Scenarios

Tests named without a file are in `EquipmentControllerTests` (`Scenario_N_...`), `SqlServerTests` and `e2e/equipment.spec.ts`.

| # | Scenario | Test |
|---|---|---|
| 22 | Locations list the DR's own plus the national center, with item counts | `Scenario_22_...` |
| 23 | A location code is unique in the DR (case-insensitive); a parent cannot loop | `Scenario_23_...` |
| 24 | A location holding equipment cannot be closed or deleted; an unused one can; the national center cannot be edited from a DR | `Scenario_24_...`, `An_unused_location...` |
| 75 | Logistics manages the warehouse only while the role has it switched on; it never deletes a national location | `WarehouseAccessTests`, `equipmentPages.test.tsx` |
| 76 | The locations grid shows each location's DR; an Admin can list every DR's locations; others cannot | `WarehouseAccessTests`, `equipmentPages.test.tsx` |
| 77 | An Admin edits and deletes the warehouse and other DRs' locations; other roles cannot | `WarehouseAccessTests`, `EquipmentControllerTests`, `equipmentPages.test.tsx` |
| 86 | The location details set a national location and the warehouse mark; a DR's own location cannot be a warehouse; only warehouse access sets either | `WarehouseAccessTests`, `equipmentPages.test.tsx` |
| 177 | Locations are a tree of DRs and places on no DR | `locationTree.test.ts`, `home.spec.ts` |
| 183 | A DR's location can be put on other DRs, and only its own DR changes it | `SharedPlacesTests`, `equipmentPages.test.tsx`, `locations.spec.ts` |
| 184 | A DR user cannot share, and sees nothing that is not shared with their DR | `SharedPlacesTests`, `locations.spec.ts` |
