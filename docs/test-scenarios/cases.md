# Test scenarios: cases, boxes and seals

What it does: [shipping-and-receiving.md](../features/shipping-and-receiving.md) and [inventory.md](../features/inventory.md). How scenarios work: [test-scenarios.md](../test-scenarios.md).

## Covered by the sample data

| # | Scenario | Sample data (tornado DR unless noted) | API test (`ScenarioSeedTests`) | Screen (phase) |
|---|---|---|---|---|
| 2 | A case holds items; issued items leave the case | Case `VZN-0001` with 7 phones left, `VZN-0101..0103` issued | `Scenario_2_...` | Inventory (2) |

## Scenarios

Tests named without a file are in `EquipmentControllerTests` (`Scenario_N_...`), `SqlServerTests` and `e2e/equipment.spec.ts`.

| # | Scenario | Test |
|---|---|---|
| 27 | A case lists its children and counts them | `Scenario_27_...` |
| 32 | Packing into a case takes the case's location, checks the type's valid-case list, and refuses a case inside a case | `Scenario_32_...` |
| 33 | Unpacking keeps the location; a non-case cannot hold items | `Scenario_33_...` |
| 35 | Moving a case moves its contents; a packed item cannot move alone; a closed location is refused | `Scenario_35_...` |
| 122 | A scanned case number shows what is in it and whether it is sealed (`LFC-C01`) | `CaseControllerTests`, `CaseDialog.test.tsx` |
| 123 | Opening a case marks what is not there Missing and breaks the seal | `CaseControllerTests`, `CaseDialog.test.tsx`, `e2e/shipping.spec.ts` |
| 125 | A case takes only stock on its own shelf (or a missing item) and never another case | `CaseControllerTests` |
| 126 | A DR user sees no other DR's cases and no warehouse case | `CaseControllerTests` |
| 130 | A new box takes the next number (`BOX-0001` is seeded with mixed items) and holds anything | `CaseControllerTests`, `wizards.test.tsx`, `e2e/shipping.spec.ts` |
| 131 | An item goes only in the cases its type allows; an admin changes that and the defaults do not come back | `CaseControllerTests`, `caseContents.test.tsx`, `e2e/shipping.spec.ts` |
| 132 | A new accessory joins the shared list once; a removed one is not re-added | `CaseControllerTests`, `e2e/shipping.spec.ts` |
| 133 | Items in a case appear under it in the inventory list and can be hidden | `caseContents.test.tsx`, `e2e/shipping.spec.ts` |
| 135 | A case in a case ships and arrives with everything inside, and cannot be sent on its own (`VZN-C90` in `BOX-0001` is seeded) | `CaseControllerTests`, `wizards.test.tsx`, `e2e/shipping.spec.ts` |
| 136 | What is deep inside moves, goes missing, is found and is issued with the outer case | `CaseControllerTests` |
| 137 | Sizes are checked, show which cases are big enough, and suggest what to pack | `CaseControllerTests`, `caseContents.test.tsx`, `wizards.test.tsx`, `e2e/shipping.spec.ts` |
| 138 | A case is opened from its Inventory row or by scanning it, only by those who may see it | `CaseControllerTests`, `equipmentPages.test.tsx`, `CaseDialog.test.tsx`, `e2e/shipping.spec.ts` |
| 139 | Opening a case needs each item scanned, takes them out, and marks the rest Missing | `CaseControllerTests`, `CaseDialog.test.tsx`, `e2e/shipping.spec.ts` |
| 140 | A packed item is issued only after its case is opened | `CaseControllerTests`, `issue.spec.ts` |
| 141 | An emptied case still moves and ships | `CaseControllerTests`, `issue.spec.ts` |
| 145 | A cardboard box has no unbroken-seal option | `wizards.test.tsx`, `shipping.spec.ts` |
| 146 | Case types have a size and a capacity; packing fewer asks first; an empty case is not sealed or shipped | `CaseControllerTests`, `wizards.test.tsx`, `shipping.spec.ts` |
| 178 | Items are added to and removed from a case on the Inventory screen | `CaseDialog.test.tsx`, `cases.spec.ts` |
| 228 | An item scanned before the list of what can go in a case has loaded is checked once it has, not refused | `wizards.test.tsx` |
| 257 | A new case takes its type's dimensions and can be given its own; so do a new box and an expected case | `CaseDimensionTests`, `equipmentPages.test.tsx`, `e2e/cases.spec.ts` |
| 258 | Changing one case's dimensions leaves its type and other cases alone; blank goes back to the type's; a new type brings its own (sample: `VZN-C01`) | `CaseDimensionTests`, `CaseDialog.test.tsx`, `e2e/cases.spec.ts` |
| 259 | Dimensions are all three, over 0 and at most 500 inches | `CaseDimensionTests`, `CaseDialog.test.tsx` |
| 260 | A DR user cannot change the dimensions of another DR's case or of national equipment (sample: `RTV-C01`) | `CaseDimensionTests`, `e2e/cases.spec.ts` |
| 261 | Every case has dimensions, existing ones filled in from their type (sample: `BOX-0001` has its own) | `CaseDimensionTests`, `SqlServerTests` |
| 262 | What fits goes by the case's own dimensions | `CaseDimensionTests` |
| 263 | A case is defined, filled, sealed and shipped, with its dimensions on the packing list; an empty case is not sealed | `CaseDimensionTests`, `CaseDialog.test.tsx`, `e2e/cases.spec.ts` |
| 264 | Packing or unpacking breaks the seal, also from the item form and of the case something came from | `CaseDimensionTests` |
| 265 | A case shows the items and the cases in it separately (sample: `BOX-0001`) | `CaseDialog.test.tsx`, `e2e/cases.spec.ts` |
| 266 | Several items are found, ticked and added to a case at once | `CaseDialog.test.tsx`, `e2e/cases.spec.ts` |
| 267 | Items are dragged onto a case, one or everything ticked | `CaseDialog.test.tsx`, `e2e/cases.spec.ts` |
| 268 | Case Contents lists items and cases on their own tabs | `caseContents.test.tsx`, `e2e/shipping.spec.ts` |
| 269 | What goes in a case is chosen by item type, several types in turn, or every one of a type | `CaseDialog.test.tsx`, `e2e/cases.spec.ts` |
| 272 | A case is sealed again with a new seal and its number; confirming an unbroken seal keeps it (sample: `E547-C01`) | `CaseSealTests`, `CaseDialog.test.tsx`, `wizards.test.tsx`, `e2e/seals.spec.ts` |
| 273 | Every seal a case has had is kept, with who and when, however it was opened; cases sealed before start with an unknown one | `CaseSealTests`, `CaseDialog.test.tsx`, `SqlServerTests`, `e2e/seals.spec.ts` |
| 274 | The seals of a case on another DR are not shown | `CaseSealTests`, `e2e/seals.spec.ts` |
| 275 | The packing list has the number of the seal the case left with | `CaseSealTests`, `e2e/seals.spec.ts` |
| 276 | With seals turned off nothing mentions them, packing does not seal, and what was recorded is kept | `CaseSealTests`, `CaseDialog.test.tsx`, `equipmentPages.test.tsx`, `CaseOptionsCard.test.tsx`, `e2e/seals.spec.ts` |
| 277 | An Admin chooses the row colors and the font of cases, for everyone; nobody else can | `CaseSealTests`, `CaseOptionsCard.test.tsx`, `equipmentPages.test.tsx`, `e2e/seals.spec.ts` |
| 278 | Two colors cannot be the same, and text can be read on each of them in every theme | `CaseSealTests`, `CaseOptionsCard.test.tsx` |
