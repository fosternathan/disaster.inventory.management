# Test scenarios: item history and maintenance notes

What it does: [inventory.md](../features/inventory.md). How scenarios work: [test-scenarios.md](../test-scenarios.md).

## Scenarios

| # | Scenario | Test |
|---|---|---|
| 189 | A maintenance note marks the item until it is marked fixed; the record shows where it has been and who had it | `NotesAndNoticesTests`, `equipmentPages.test.tsx`, `home.spec.ts` |
| 240 | An item's location history says from when until when, who put it there and what came next (sample: `E547-0004`) | `ItemHistoryTests`, `equipmentPages.test.tsx`, `equipment.spec.ts` |
| 241 | Its DR history has each stay and how it ended, and leaves out time in a warehouse (sample: `E547-0004`, on the flood DR before the tornado DR) | `ItemHistoryTests`, `equipmentPages.test.tsx`, `equipment.spec.ts` |
| 242 | Its maintenance history has the notes and what was typed while packing, with who reported and closed each (sample: `E547-0004`) | `ItemHistoryTests`, `equipmentPages.test.tsx`, `equipment.spec.ts` |
| 243 | A problem typed while packing can be marked fixed, and a later note does not end it | `ItemHistoryTests`, `equipmentPages.test.tsx`, `equipment.spec.ts` |
| 244 | Clearing the problem while packing closes its note | `ItemHistoryTests` |
| 245 | Its issue and return history has the accessories and comments | `ItemHistoryTests`, `equipmentPages.test.tsx`, `equipment.spec.ts` |
| 246 | Every item in the sample data has every history, agreeing with where it is and what is wrong with it now | `ItemHistoryTests` |
| 247 | The DR and maintenance histories are refused to a Viewer, to Full Access and to a user of another DR | `ItemHistoryTests`, `equipment.spec.ts` |
| 256 | Marking a problem fixed asks what was done and keeps it; it may be left blank (sample: the battery of `E547-0004`) | `ItemHistoryTests`, `equipmentPages.test.tsx`, `equipment.spec.ts` |
