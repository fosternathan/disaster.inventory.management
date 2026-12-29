# Reports and dashboard

Per Disaster Response, for Admin, Full Access and Viewer. The dashboard counts items by status and location, staff, items out and shipments on the way. Each report is a grid with filters and CSV export:

| Report | Replaces (Access) |
|---|---|
| Inventory | In Inventory, In Stock, Inventory Sheet, Location Inventory |
| Inventory by type | Physical Inventory by Type, Type List |
| Case listing | Case Listing |
| Issued now | Issued by Individual, Issued by Location |
| Issue and return history | History by Item, History by Individual |
| Shipments and relocations | Relocated Report, Case Delivery |
| Equipment and staff by site | the counts in the SitRep reports |

Missing stock, items under national control, equipment the warehouse has received back and equipment sent outside are not counted. Issue and return history and Shipments and relocations still show what happened to them on the DR. The layouts have not been compared side by side with the Access output.

## API

`GET /api/disaster-responses/{drId}/reports/dashboard` and `/reports/{inventory|by-type|cases|issued|history|movements|situation}`.

## Equipment on hand, staff and notes

One report with everything the DR holds, everyone who has been on its staff with their start and end dates, and a notes box saved with the DR.

## More reports, bars, dates and PDF

Also: Needs maintenance, Missing stock, Staff roster, Lodging and Vehicles. Each report says what it is, draws bars of its main figure above the table, and downloads as a landscape PDF with the DR, who printed it and when. Issue and return history and Shipments and relocations can be narrowed by From and To dates. Inventory by type shows what the items cost to buy. The table itself still sorts, filters and exports to CSV.
