# Home dashboard

Home shows every open Disaster Response you may see, or just the one picked under **Show** (remembered for you). A DR user sees only the DR named in the header, with nothing to pick. It refreshes every 30 seconds.

## Tiles

Each Disaster Response has a tile for each kind of equipment (Cell Phones, Laptops, Printers...) that an Admin has put on the dashboard: how many are in stock and how many are issued. Only equipment on the Disaster Response counts: not what is still on its way, and not what the warehouse has received back, which is the warehouse's stock. A kind the Disaster Response has never had gets no tile; one it had and ran out of keeps its tile, in red. Missing items, items under national control and shipping cases are not counted. A tile is green when stock is ample and takes another color when it is low, and says so in words too. Closed Disaster Responses are not on the dashboard.

An Admin sets the tiles under **Settings > Dashboard and SitRep tiles** (a line in the settings grid that opens its own page): which kinds show on the dashboard, which on the SitRep, and up to two levels (below this many, this color), such as yellow and red, so a tile has at most three colors. The setting is the same for every Disaster Response, and each one's own stock is compared with it. The lowest level that applies wins. Without levels a tile is green, and red only when none are in stock. These follow the inventory tiles of the cloud prototype, whose colors could not be set.

API: `GET /api/item-groups`, `PUT /api/item-groups/{id}/tile` (Admin). Scenarios 206 to 210 and 217.

Admins, Full Access and Logistics Fulfillment see the same tiles for each warehouse: what is in stock there, against the same levels. Nothing is issued from a shelf, so no issued count is shown.

## Figures

Under the tiles is a card for every Disaster Response you may see (equipment, which is what is in stock and issued there, then in stock, issued, shipments on the way, missing, staff on site) with a button to open its inventory. Admins, Full Access and Logistics Fulfillment also see each warehouse (items and cases in stock, shipments going out).

## Colors and restock warnings

An Admin uses **Item colors and restock levels** to give an item type a color and a level. Each open DR that has that type shows it in that color with the number in stock, and **Restock** when the number is below the level. A DR's Details tab can turn warnings off (**We will not be restocking this DR**) or stop them a number of days before its close date.
