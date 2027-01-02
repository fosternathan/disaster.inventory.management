# Seed data

Three layers, from most to least widely loaded.

| Layer | What | Loaded where | Code |
|---|---|---|---|
| Lookups | States, carriers, return methods, activities, functional groups, positions, personnel classes, staffing categories, vehicle colors, document types | Every environment, at startup, only the missing ones | `LookupSeeder`, `LookupDefaults`, `CatalogDefaults.LookupExtras` |
| Catalog | Item groups, containers, item types, valid cases | Every environment, at startup, only the missing ones | `CatalogSeeder`, `CatalogDefaults` |
| Sample data | Three DRs with locations, equipment, shipments, issues, returns, counts, staff, hotels, vehicles, SitReps; the sample users | **Test and Development only** | `DatabaseSeeder`, `ScenarioSeeder`, `SeedScenarios` |

Sample users are added to the Test and Development databases on every start. Sample data is added only to an empty Test database (`Database:SeedSampleData`), by `dotnet run --project api/Dims.Api -- seed`, or by an administrator on the **Test and Training Data** screen, which exists only in Development and Test.

## Where the reference data came from

`api/Dims.Domain/Entities/CatalogDefaults.cs` is generated from the cloud prototype seed scripts (`cloudtims.webapi/Arc.Dst.CloudTims.Database/Scripts/Seed/*.sql`) by `tools/gen_catalog.py`:

```powershell
python tools/gen_catalog.py "<path to the Seed folder>" api/Dims.Domain/Entities/CatalogDefaults.cs
```

Imported: `ItemGroup`, `Container`, `ItemType`, `ItemTypeValidCase`, and the lookup groups for activities, functional groups, personnel classes, staff positions, staffing categories, vehicle colors and document types. A duplicate container name in the source is dropped.

Deliberately **not** imported: staff, DST staff, vehicles, hotels, inventory items and shipments. The cloud prototype inventory rows use real phone numbers as item numbers and the staff rows are real people. The sample data uses invented people, `example.org` addresses, `555-01xx` phone numbers and made-up serial numbers. The populated Access databases were used only to check counts and shapes, never copied.

## Warehouse stock

The Logistics Fulfillment Center starts with two cases to send: `LFC-C01` (3 Dell E5480 laptops) and `LFC-C02` (5 Verizon hot spots). They last belonged to the closed flood DR and are still sealed. One radio, `RAD-0001`, came back from the tornado DR and is on the shelf too, so that DR has run out of radios. Training data has none.

## Tiles

Loading the sample data resets the tile settings: laptops have two levels (200 and 100, so always low), printers one (below 1, so ample) and cell phones one (below 10, so yellow on the tornado DR), the rest none. Radios are on the dashboard only, GPS on the SitRep only.

It also puts every item type back in the catalog's category, brings back removed built-in categories, and adds two that an Admin might have made: **Projectors**, with the item type `PROJ` moved into it from Misc, and **Drones**, still empty. Those two come last; the others are in order of name.

## Situation reports

The tornado DR has three: the oldest has only its text and no saved figures, as reports filed before the other parts have; the other two have every kind of part and their own made-up equipment numbers (41 and 40 laptops), different from what the DR has now, to show that an old report does not change. Morgan Lee arrives in 3 days and Blake Nguyen leaves in 5.

## An item with a past

`E547-0004`, a laptop on the tornado DR, was on the flood DR first (a loose hinge was typed while packing, then cleared), went back to the Logistics Fulfillment Center, and came to the tornado DR, where it was issued, returned and had its battery replaced (the note says so). `SeedPastAsync` writes that past into the audit log, which its histories are read from.

## Ready to return

The tornado DR has `RTV-C01` (a case with 2 laptops) on the shelf to return, and `OKI-0004`, a printer from a vendor with no street address. `RTV-C01` has not been opened since it arrived, and `RTV-0001` has a cracked screen noted, for the packing list. `AIHS-C01`, a hot spot case at the tornado HQ, has a broken latch noted. So that DR's Inventory list shows every row color: `E547-C01` sealed, `BOX-0001` not sealed, `AIHS-C01` a case and `RTV-0001` an item that need maintenance. `BOX-0001` at the tornado HQ is a cardboard box holding a barcode scanner, a webcam and a phone case (`VZN-C90`) with a phone in it. A few item types have made-up sizes in inches. Every case has its type's dimensions, except `BOX-0001`, which is 24 x 18 x 16 where its type is 18 x 14 x 12. `VZH5-C01` shows a case that cannot go back.

## Default accessories

Two item types have made-up default accessories: `LT-E5470` (Power Supply, Mouse, Cable Lock) and `CELL-VS` (A/C Charger, Car Charger). Their items have the same, except the laptop `E547-0002` on the tornado DR, which has its own: Power Supply, Keyboard. Loading the sample data does not replace defaults an admin has set.

## Vendors

Internal: Logistics National Headquarters (`NHQ`), Unknown Vendor (`MISC`) and Microsoft (`MSFT`), which equipment can be sent to and has `OUT-0001` there. External on the tornado DR: Verizon Wireless (`VZW`), Regional Radio Rentals (`SHR`) and Springfield Chapter (`SPFD-CH`), which can be sent to. External on the wildfire DR: Sierra Generator Rentals (`SGR`).

## Training scenario

Same as Lodging Ops. `SeedTrainingAsync(count)` clears the feature data, ensures lookups and the catalog, and creates `count` open DRs named "Training Disaster Response {n}" numbered `99{n}-{FY}` (fiscal year July 1 to June 30, named for the end year, so `991-27` from July 2026). Each has only a headquarters location, and the national Logistics Fulfillment Center is shared, so trainees start with an empty DR and build it up. The sample users and bootstrap admin stay.

## Reset order

`DatabaseSeeder.ClearAsync` deletes children before parents: import mappings, shared locations, count lines, counts, vendor returns, issue records, shipment case items, shipment cases, shipments, case items before their cases, items, staff, hotels, vehicles, SitReps, vendors, child locations before parents, locations, DRs, audit log. The catalog and lookups stay.
