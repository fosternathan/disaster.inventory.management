# Test scenarios

Every scenario the app has to handle, the sample data that represents it, and the test that proves it. The sample data is **test only**: it is loaded by `DatabaseSeeder.SeedAsync` ("Reset to test data", `dotnet run -- seed`, or automatically in the Test environment when `Database:SeedSampleData` is true) and is never loaded in production. Names such as `E547-0001` are constants in `api/Dims.Infrastructure/Persistence/SeedScenarios.cs`, so a test, a doc and a screen all point at the same record.

All people, phone numbers and item numbers are made up. Only reference data (item groups, containers, item types, valid cases, lookup values) came from the cloud prototype seed scripts; see [seed-data.md](seed-data.md).

A new feature adds its scenarios to its file below **and** to the seed, in the same change, with a test per row.

## The scenarios, by feature

| File | Covers |
|---|---|
| [disaster-responses.md](test-scenarios/disaster-responses.md) | Disaster Responses and who is on them |
| [sign-in-and-roles.md](test-scenarios/sign-in-and-roles.md) | Sign-in, roles and screen permissions |
| [home.md](test-scenarios/home.md) | Home, dashboard tiles and notifications |
| [inventory.md](test-scenarios/inventory.md) | Inventory and item types |
| [item-history.md](test-scenarios/item-history.md) | Item history and maintenance notes |
| [cases.md](test-scenarios/cases.md) | Cases, boxes and seals |
| [counts.md](test-scenarios/counts.md) | Counts and count sheets |
| [missing-stock.md](test-scenarios/missing-stock.md) | Missing stock |
| [locations.md](test-scenarios/locations.md) | Locations and warehouses |
| [vendors.md](test-scenarios/vendors.md) | Vendors |
| [shipping-and-receiving.md](test-scenarios/shipping-and-receiving.md) | Shipping and receiving, also offline |
| [shipper-import.md](test-scenarios/shipper-import.md) | Shipper file import |
| [issue-and-return.md](test-scenarios/issue-and-return.md) | Issue and return |
| [staffing.md](test-scenarios/staffing.md) | Staff, hotels and vehicles |
| [sitreps.md](test-scenarios/sitreps.md) | Situation reports |
| [reports.md](test-scenarios/reports.md) | Reports |
| [lookups.md](test-scenarios/lookups.md) | Lookup lists, and the order of lists and categories |
| [settings-and-branding.md](test-scenarios/settings-and-branding.md) | Settings, branding and wording |
| [screens.md](test-scenarios/screens.md) | Behavior shared by every screen |
| [test-and-training-data.md](test-scenarios/test-and-training-data.md) | Test and training data |

Adding a scenario:

- Put the row at the end of its feature's file, never in this one. That is what keeps two pull requests from changing the same lines. A new feature gets a new file and a line in the table above.
- Give it the next number no file uses, and look at the open pull requests too. Numbers are never reused or changed, because tests refer to them. `scenarios.files.test.ts` fails when a number is used twice.

## Disaster Responses used by the scenarios

| DR | Status | Purpose |
|---|---|---|
| `466-22` Tornado | Open | The full equipment lifecycle. The sample DR user (`dr.user@example.org`) is assigned only to this one, and so is the sample Full Access user (which matters only while that role is DR only). The sample Logistics Fulfillment user (`logistics@example.org`) sees every DR. |
| `512-27` Wildfire | Open | Minimal equipment; proves the same item number can exist in two DRs, receives a transferred item, has hotel, vehicle and SitRep. Nobody is assigned. |
| `301-26` Flood | Closed | Finished history: everything issued, returned and sent back to the vendor. |
| `991-27`, `992-27`... | Open | Training DRs (see scenario 18). |

## Not covered yet

These need behaviour that is not built, so they are added with it: the conflict case end to end (item already received elsewhere); a real phone camera; mobile layouts of the screens other than issue and return.
