# Test scenarios: inventory and item types

What it does: [inventory.md](../features/inventory.md). How scenarios work: [test-scenarios.md](../test-scenarios.md).

## Covered by the sample data

| # | Scenario | Sample data (tornado DR unless noted) | API test (`ScenarioSeedTests`) | Screen (phase) |
|---|---|---|---|---|
| 0 | The catalog comes from the cloud prototype and re-seeding adds nothing | 15 item groups, 23 containers, 150 item types, 40 valid cases, extra lookup values | `The_catalog_comes_from_the_cloud_prototype...`, `Seeding_the_catalog_again_adds_nothing` | Item types (2) |
| 1 | Loose items in stock: with a serial number, with only an asset number, retired | `E547-0001`, `E547-0002`, `E547-0009` | `Scenario_1_...` | Inventory (2) |
| 12 | Item numbers are unique within a DR, not across DRs | `E547-0001` in the tornado and wildfire DRs | `Scenario_12_...`, SQL Server `The_database_refuses_a_duplicate...` | Inventory (2) |

## Scenarios

Tests named without a file are in `EquipmentControllerTests` (`Scenario_N_...`), `SqlServerTests` and `e2e/equipment.spec.ts`.

| # | Scenario | Test |
|---|---|---|
| 21 | The catalog lists every type with its group, container and valid cases | `Scenario_21_...` |
| 26 | Inventory filters by status, location, type, text and retired | `Scenario_26_...`; e2e `inventory filters...` |
| 28 | Lookup by item, serial or asset number (what a scanner reads) | `Scenario_28_...` |
| 29 | A DR user works only in assigned DRs; a viewer reads every DR but cannot write; every write action needs `CanEditEquipment` | `Scenario_29_...`; e2e `a DR user reaches...` |
| 30 | A new loose item is in stock at its location and takes its type's description | `Scenario_30_...` |
| 31 | Item numbers are unique within a DR only; a location from another DR is refused | `Scenario_31_...`; e2e `the same item number...` |
| 34 | An issued or in-transit item cannot be repacked, moved or retired | `Scenario_34_...` |
| 36 | Retire and reactivate; a case that holds items cannot retire | `Scenario_36_...` |
| 70 | A DR user can edit, retire and bring back the DR's own items at its locations | `InventoryWarehouseAccessTests` |
| 71 | A DR user cannot edit, retire or bring back an item in a warehouse (403) | `InventoryWarehouseAccessTests`, `equipmentPages.test.tsx` |
| 72 | Logistics Fulfillment staff, Full Access and Admin can change items in a warehouse; everyone who reaches the DR can view inventory | `InventoryWarehouseAccessTests` |
| 83 | The All DRs inventory lists every DR for Admin, Logistics and Viewer | `AllDrsTests` |
| 84 | A DR user sees only their own DRs in the All DRs lists | `AllDrsTests` |
| 85 | All DRs shipments carry their DR and filter by status; All DRs inventory filters by text | `AllDrsTests` |
| 108 | Barcode labels print for one or many ticked items; a scanner reads back the item number | `code128.test.ts`, `LabelPrintDialog.test.tsx`, `e2e/equipment.spec.ts` |
| 109 | From All DRs an admin edits, moves, retires and adds items, each in its own DR; a viewer cannot | `equipmentPages.test.tsx` |
| 110 | An item's history shows its changes and issues with names, for Admin and Logistics Fulfillment | `ItemHistoryTests`, `equipmentPages.test.tsx` |
| 111 | History is refused to other roles, and an item is not found under another DR | `ItemHistoryTests`, `equipmentPages.test.tsx` |
| 134 | Sheet labels can start part way down a used sheet | `LabelPrintDialog.test.tsx` |
| 142 | A DR user cannot edit or retire national equipment, but reads its history | `CaseControllerTests`, `equipmentPages.test.tsx`, `issue.spec.ts` |
| 218 | Equipment the warehouse has received back is not in its old DR's inventory or reports; Admin and Logistics find it under All DRs with the DR blank, and the center can still issue it (sample: radio `RAD-0001`) | `AllDrsTests`, `ReportTests`, `equipmentPages.test.tsx`, `equipment.spec.ts` |
| 270 | The Inventory list shows cases in heavier type, with one color when sealed and another when not (sample: `E547-C01`, `BOX-0001`) | `equipmentPages.test.tsx`, `CaseDimensionTests`, `e2e/cases.spec.ts` |
| 271 | Items and cases with a maintenance issue have their own color, also when the case is sealed, and the Condition column says it in words (sample: `RTV-0001`, `AIHS-C01`) | `equipmentPages.test.tsx`, `CaseDimensionTests`, `e2e/cases.spec.ts` |
| 310 | The Inventory screen groups equipment on tabs (All, Items, Cases, Needs maintenance, Retired) that say how much each holds | `equipmentPages.test.tsx`, `equipment.spec.ts` |
| 311 | Retired equipment shows only on the Retired tab, and can be brought back there (sample: `E547-0009`, `VZN-C99`) | `equipmentPages.test.tsx`, `equipment.spec.ts` |
| 312 | Clicking an item number shows its details and its history together, with Edit (sample: `E547-0004`) | `equipmentPages.test.tsx`, `equipment.spec.ts` |
| 313 | A Viewer sees an item's details without its price or history | `equipmentPages.test.tsx`, `equipment.spec.ts` |
| 314 | Dimensions, vendor and accessories start hidden in the list and can be turned on | `equipmentPages.test.tsx`, `equipment.spec.ts` |
| 315 | The sample data has items and cases for every tab, and a laptop with every detail filled in (`E547-0004`) | `ScenarioSeedTests` |
| 320 | An Admin sets an item type's default accessories; nobody else can, and a restart keeps them (sample: `LT-E5470`, `CELL-VS`) | `DefaultAccessoryTests`, `caseContents.test.tsx`, `e2e/accessories.spec.ts` |
| 321 | A new item starts with its type's default accessories, and can be given its own without changing the type | `DefaultAccessoryTests`, `equipmentPages.test.tsx`, `e2e/accessories.spec.ts` |
| 322 | Changing a type's default accessories, or an item's type, leaves the accessories of existing items alone | `DefaultAccessoryTests`, `e2e/accessories.spec.ts` |
| 323 | A new box and expected equipment start with their types' default accessories | `DefaultAccessoryTests` |
| 324 | Editing an item offers its type's usual accessories when it lacks some (sample: `E547-0002`) | `equipmentPages.test.tsx`, `e2e/accessories.spec.ts` |
| 325 | The sample data has types with default accessories, items that match and one that differs (sample: `E547-0002`) | `DefaultAccessoryTests` |
