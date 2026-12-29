# Inventory

Equipment > Inventory (`/inventory`). Every item and case in the current Disaster Response. Legacy: the `Inventory` form.

- **Grid**: item number, type, description, serial, asset, status pill, location, case (or "holds N"), vendor. Search matches item, serial, asset number and description; filter by status; **Show retired** includes retired items.
- **Barcode labels**: tick one item or many (the header box ticks every row the column filters show; ticks stay while you change the search), then **Print labels**. Choose a letter sheet of 30 (Avery 5160) or a 2.25 x 1.25 in label printer; the choice is remembered on the device. Each label has a Code 128 barcode of the item number, the number, the description and the serial. Set the scale to 100% in the print window. Anyone who can see the inventory can print. Scenario 108.
- **New / edit item**: item number (unique in the DR), type, serial, asset, description (blank takes the type's description), manufacturer, model, vendor, price. A loose item needs a location. An item can be packed in an in-stock case; the case list offers only cases the type fits (its valid cases from the cloud prototype; any case when it has none), and a packed item takes the case's location. A case cannot go inside a case.
- **All DRs**: Admin and Logistics Fulfillment can edit, move and retire any row from the All DRs list, and **New item** asks which Disaster Response it is for.
- **Back at the warehouse**: once the Logistics Fulfillment Center has received equipment a DR sent back, it leaves that DR's list. Admin and Logistics Fulfillment find it under **All DRs**, where the DR column says **Warehouse**. The item keeps its last DR on record until it ships again, and its history is unchanged. The center's staff can still issue it from the warehouse. Scenario 218. API: `GET .../inventory?includeWarehouse=true` lists it too, except for a DR user.
- **History**: the clock button on a row (Admin and Logistics Fulfillment) lists everything recorded about the item, newest first: added and changed fields, issues and returns, shipments and counts, across every DR it has been on. API: `GET /api/disaster-responses/{drId}/inventory/{id}/history`. Scenarios 110 and 111.
- **Accessories**: what goes with an item (mouse, charger, cable lock and so on): tick the ones on Form 4611C or type others, separated by commas. Shown in the grid, and offered as ticks when the item is [issued](issue-and-return.md). At most 500 characters.
- **Rules**: only an item that is in stock can change type or be packed or unpacked; a case that holds items cannot change type.
- **Move** (in stock, not packed): to an open location in this DR; a case takes its contents along.
- **Retire / bring back**: refused while issued or in transit, or while a case still holds items.
- **Lookup**: `GET .../inventory/lookup?number=` finds an item by item, serial or asset number, in that order of precedence.
- **Edits carry a row version**; a stale edit returns 409.

Viewers read only; Full Access, Admin and DR users (in assigned DRs) edit. Scenarios 1 to 3, 26 to 36.

## Who can see and change items

**Everyone who can reach a DR can view its inventory** (a DR user only in the DRs they are assigned to). Changing an item:

- **Anyone on the DR who can edit equipment** (DR user, Logistics Fulfillment staff, Full Access, Admin) can edit, retire and bring back the items at the DR's locations.
- **Items in a warehouse** (a national location marked as a warehouse, not on any DR) need **warehouse access**: Logistics Fulfillment staff, Full Access and Admin have it; a **DR user does not**. On those items the Edit and Retire buttons are replaced by a lock with the reason, and the API answers 403.
- **A Viewer** changes nothing.

Each item carries `inWarehouse` and `canModify` for the signed-in user. Tests: `InventoryWarehouseAccessTests`. Scenarios 70 to 72.

## An item's record

The history button opens everything recorded about an item: **Timeline**, **Where it has been**, **Issued to** and **Notes**. A note ticked **It needs maintenance** becomes the item's current maintenance issue until **Mark fixed**. Admin, Logistics Fulfillment and DR users (for their DRs' items) see the record.

## Notifications

The bell in the header lists what happened on your Disaster Responses: a shipment on the way, equipment recorded as missing, found equipment to confirm, and new maintenance notes. A number shows how many you have not read; closing the list marks them read.
