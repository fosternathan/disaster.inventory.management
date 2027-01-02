# Test scenarios: missing stock

What it does: [missing-stock.md](../features/missing-stock.md). How scenarios work: [test-scenarios.md](../test-scenarios.md).

## Scenarios

| # | Scenario | Test |
|---|---|---|
| 147 | Missing stock emails the center and leaves the DR's inventory | `MissingStockTests`, `missing.spec.ts` |
| 148 | An item found on another DR joins it, and the DR Lead is told | `MissingStockTests`, `missing.test.tsx`, `missing.spec.ts` |
| 149 | An item that is not at the site goes back to missing | `MissingStockTests`, `missing.test.tsx` |
| 150 | A confirmed item stays, and another DR cannot answer for it | `MissingStockTests`, `missing.spec.ts` |
| 151 | Queued email is sent once, and a failing one is given up on | `MissingStockTests` |
| 181 | A DR user, lead or not, cannot place missing stock in another DR | `MissingStockTests` |
| 191 | Missing equipment raises a notification | `NotesAndNoticesTests` |
