# Test scenarios: lookups

What it does: [lookups.md](../features/lookups.md). How scenarios work: [test-scenarios.md](../test-scenarios.md). Equipment categories on the Settings page: [home.md](home.md).

## Scenarios

| # | Scenario | Test |
|---|---|---|
| 296 | Equipment categories are a list under Lookups too: added, filled and removed there (sample: Projectors, Drones) | `LookupsPage.test.tsx`, `e2e/categories.spec.ts` |
| 297 | An Admin puts any lookup list in order, hidden values too, and dropdowns follow it; a new value goes last; an order read before the list changed is refused (sample: accessories start with Power Supply, not A to Z) | `LookupsControllerTests`, `order.test.ts`, `LookupsPage.test.tsx`, `e2e/categories.spec.ts` |
| 298 | The equipment categories are put in order, and the tiles and item type lists follow; categories from before start in order of name (sample: Projectors and Drones come last) | `CategoryTests`, `SqlServerTests`, `LookupsPage.test.tsx`, `e2e/categories.spec.ts` |
