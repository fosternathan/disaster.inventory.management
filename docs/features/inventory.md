# Inventory

Equipment > Inventory (`/inventory`). Every item and case in the current Disaster Response. Legacy: the `Inventory` form.

- **Tabs**: All, Items, Cases, Needs maintenance and Retired, each with how many it holds for the current search and status (Retired once it is opened). Retired equipment shows only on its own tab. On All, what is in a case sits under it; on the other tabs an item whose case is not on that tab stands alone, with **In case** saying where it is. Scenarios 310 and 311.
- **Grid**: item number, type, description, serial, asset, status pill, condition, location, case (or "holds N"). Dimensions, vendor and accessories are off until you turn them on under **Columns**; anyone who has already changed this list's layout keeps their own columns. Search matches item, serial, asset number and description; filter by status. Scenario 314.
- **Details and history**: click an item number to open [the item's record](#an-items-record).
- **Row buttons**: open a case, edit, and **More** (...) for Move and Retire or Bring back.
- **Row colors**: cases are in heavier type and have a background color: green when sealed, blue when not sealed. An item or a case with a maintenance issue is yellow, which wins over the color of the seal. The key is above the list, and the **Condition** column says the same in words (Sealed, Not sealed, Needs maintenance), so it can be sorted, filtered and exported and nothing depends on seeing color. Scenarios 270 and 271.
- **Barcode labels**: tick one item or many (the header box ticks every row the column filters show; ticks stay while you change the search), then **Print labels**. Choose a letter sheet of 30 (Avery 5160) or a 2.25 x 1.25 in label printer; the choice is remembered on the device. Each label has a Code 128 barcode of the item number, the number, the description and the serial. Set the scale to 100% in the print window. Anyone who can see the inventory can print. Scenario 108.
- **New / edit item**: item number (unique in the DR), type, serial, asset, description (blank takes the type's description), manufacturer, model, vendor, price. A loose item needs a location. An item can be packed in an in-stock case; the case list offers only cases the type fits (its valid cases from the cloud prototype; any case when it has none), and a packed item takes the case's location. A case cannot go inside a case.
- **All DRs**: Admin and Logistics Fulfillment can edit, move and retire any row from the All DRs list, and **New item** asks which Disaster Response it is for.
- **Back at the warehouse**: once the Logistics Fulfillment Center has received equipment a DR sent back, it leaves that DR's list. Admin and Logistics Fulfillment find it under **All DRs**, where the DR column is blank and the location says where it is. The item keeps its last DR on record until it ships again, and its history is unchanged. The center's staff can still issue it from the warehouse. Scenario 218. API: `GET .../inventory?includeWarehouse=true` lists it too, except for a DR user.
- **Accessories**: what goes with an item (mouse, charger, cable lock and so on): tick the ones on Form 4611C or type others, separated by commas. Shown in the item's details and, when turned on, in the grid, and offered as ticks when the item is [issued](issue-and-return.md). At most 500 characters. A new item starts with its type's [default accessories](#default-accessories).
- **Rules**: only an item that is in stock can change type or be packed or unpacked; a case that holds items cannot change type.
- **Move** (in stock, not packed): to an open location in this DR; a case takes its contents along.
- **Retire / bring back**: refused while issued or in transit, or while a case still holds items.
- **Lookup**: `GET .../inventory/lookup?number=` finds an item by item, serial or asset number, in that order of precedence.
- **Edits carry a row version**; a stale edit returns 409.

Viewers read only; Full Access, Admin and DR users (in assigned DRs) edit. Scenarios 1 to 3, 26 to 36.

## Default accessories

Each item type can have default accessories: what usually goes with one, such as a laptop's power supply. An Admin sets them on Admin > **Case Contents** (`/case-contents`): the plug button on a type's row opens the ticks, and the **Default accessories** column lists them.

- **A new item starts with its type's**, ticked in the New item form. Change them there and only that item differs. Choosing another type swaps the defaults and keeps anything else ticked.
- A new cardboard box, and equipment on an incoming shipment typed in or imported from a shipper file, start with their types' too.
- **Changing a type does not change items that already exist**, and neither does changing an item's type. When editing an item that lacks some of them, **Tick the usual ones** adds its type's.
- The catalog has none until an Admin enters them; the test data has made-up ones. At most 500 characters.
- API: `PUT api/item-types/{id}/accessories` (Admin). `POST .../inventory` without `accessories` takes the type's; an empty text means none.

Scenarios 320 to 325.

## Who can see and change items

**Everyone who can reach a DR can view its inventory** (a DR user only in the DRs they are assigned to). Changing an item:

- **Anyone on the DR who can edit equipment** (DR user, Logistics Fulfillment staff, Full Access, Admin) can edit, retire and bring back the items at the DR's locations.
- **Items in a warehouse** (a national location marked as a warehouse, not on any DR) need **warehouse access**: Logistics Fulfillment staff, Full Access and Admin have it; a **DR user does not**. On those items the Edit and Retire buttons are replaced by a lock with the reason, and the API answers 403.
- **A Viewer** changes nothing.

Each item carries `inWarehouse` and `canModify` for the signed-in user. Tests: `InventoryWarehouseAccessTests`. Scenarios 70 to 72.

## An item's record

Clicking an item number opens one window with the item's **details** (what it is, where it is, its case, dimensions, accessories, vendor and so on; what is blank is left out) beside its **history**, or above it on a phone. **Edit** is there for those who may edit the item. Everyone who can see the item sees the details; the purchase price is for roles that edit equipment. Scenarios 312 and 313.

The history is everything recorded about the item, across every DR it has been on, newest first. Admin, Logistics Fulfillment and DR users (for the items on their DRs) see it.

| Tab | What it shows | API (`.../inventory/{id}/`) |
|---|---|---|
| **Timeline** | Everything: added and changed fields, issues and returns, shipments and counts | `history` |
| **Locations** | Each place it has been, from when until when, who put it there, and what came next when it left (issued, in transit, missing) | `history/places` |
| **Disaster Responses** | Each DR it has been on, from when until when, who made the change, and how it ended. Time in a warehouse, at a vendor, under national control or retired is not time on a DR | `history/drs` |
| **Maintenance** | Each problem, who reported it and when, on which DR, and who closed it and when. **Add problem** records one. **Mark fixed** asks what was done (optional, at most 500 characters), closes it and keeps the answer | `history/maintenance` |
| **Issues and returns** | Who had it, where, who issued it and took it back, accessories and comments | `history/issues` |
| **Notes** | Anything people wrote about it. A note ticked **It needs maintenance** is a problem on the Maintenance tab too | `notes` |

The newest open problem is the item's current maintenance issue. A problem typed while packing or opening a case has no note: marking it fixed gives it one, dated when it was typed. It is **Cleared** when somebody blanks it, and **Replaced** when somebody types another over it. Blanking it while packing also marks the item's open maintenance notes fixed.

**How far back it goes.** The location and DR histories, and problems typed while packing, are read from the audit log, so they start when the item was first recorded in DIMS and need nothing extra to be entered. What happened before that (in the Access database) is not there. An item sent to another DR as a new record starts a new history.

Scenarios 110, 111, 189 and 240 to 247, and 256.

## Notifications

The bell in the header lists what happened on your Disaster Responses: a shipment on the way, equipment recorded as missing, found equipment to confirm, and new maintenance notes. A number shows how many you have not read; closing the list marks them read.
