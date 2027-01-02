# Test scenarios: home, dashboard tiles and notifications

What it does: [home.md](../features/home.md). How scenarios work: [test-scenarios.md](../test-scenarios.md).

## Scenarios

| # | Scenario | Test |
|---|---|---|
| 162 | The dashboard counts the DR's own inventory | `ReportTests`, `reports.test.tsx`, `reports.spec.ts` |
| 173 | Home: an Admin and the center see every open DR and the warehouses, and no closed one | `OverviewTests`, `HomePage.test.tsx`, `home.spec.ts` |
| 174 | Home: a DR user sees only their own DR and no warehouse | `OverviewTests` |
| 185 | A watched item type shows its color on the dashboard and warns when a DR is low | `RestockTests`, `Overview.test.tsx`, `home.spec.ts` |
| 186 | No restock warnings for a DR that is not restocking or is within its stop days of closing | `RestockTests` |
| 190 | A user sees only their DRs' notes and notifications; reading clears the count | `NotesAndNoticesTests`, `NotificationsBell.test.tsx`, `home.spec.ts` |
| 206 | Each kind of equipment a DR has or once had has a dashboard tile, green when ample and in its level's color when low; with no levels it is red only when none are in stock (sample: laptops are low, printers ample, tablets have no levels, radios are out) | `StockTileTests`, `StockTiles.test.tsx`, `Overview.test.tsx`, `home.spec.ts` |
| 207 | The SitReps screen has its own choice of tiles, for that DR only (sample: radios only on the dashboard, GPS only on the SitRep) | `StockTileTests`, `staffing.test.tsx`, `home.spec.ts` |
| 208 | An Admin sets which tiles show, their levels and colors, once for every DR; bad levels and other roles are refused | `StockTileTests`, `StockTiles.test.tsx`, `home.spec.ts` |
| 209 | The dashboard shows every open DR or just one, and refreshes by itself | `Overview.test.tsx`, `home.spec.ts` |
| 210 | A DR user sees only their own DR's tiles and no SitRep tiles; a closed DR is off the dashboard, and its SitRep tiles show only what it still has | `StockTileTests` |
| 211 | Each warehouse has the dashboard tiles too, for what is in stock there, seen only by Admin, Full Access and Logistics Fulfillment | `StockTileTests`, `Overview.test.tsx`, `home.spec.ts` |
| 217 | A DR's dashboard and SitRep numbers leave out equipment on its way or received back at the warehouse, and a kind the DR has never had gets no dashboard tile; one that ran out keeps it (sample: radio `RAD-0001` went back, satellites were never there) | `StockTileTests`, `SqlServerTests`, `home.spec.ts` |
| 290 | An Admin adds an equipment category, empty and with no tile; a blank, long or taken name is refused | `CategoryTests`, `StockTiles.test.tsx`, `e2e/categories.spec.ts` |
| 291 | Item types are added to a category, leaving the one they were in, and the tiles follow (sample: `PROJ` in Projectors) | `CategoryTests`, `StockTiles.test.tsx`, `e2e/categories.spec.ts` |
| 292 | An empty category is removed, and the same name brings it back (sample: Drones) | `CategoryTests`, `StockTiles.test.tsx`, `e2e/categories.spec.ts` |
| 293 | A category in use is removed only by choosing where its item types go, and no equipment is lost | `CategoryTests`, `SqlServerTests`, `StockTiles.test.tsx`, `e2e/categories.spec.ts` |
| 294 | A restart does not undo what an Admin changed, also when a built-in category was added back in other letters; loading the sample data does | `CategoryTests`, `SqlServerTests` |
| 295 | Only an Admin changes categories | `CategoryTests`, `e2e/categories.spec.ts` |
