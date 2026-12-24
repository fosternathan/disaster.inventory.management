# Vendor returns

Equipment > Vendor Returns (`/vendor-returns`): equipment sent back to the vendor it came from. Legacy: the Access `Return To Vendor` forms and `mdlReturnToVendor`.

The grid lists what has gone back from the DR: item, the case it went in, type, serial number, vendor, method, tracking number, date and reason, with CSV export.

## Return to vendor

1. Choose the **vendor**. The list shows what is on the shelf from that vendor (and items with no vendor recorded, which take the one chosen).
2. Choose **how it is going back** (the Return Method lookup), the **ship date** (within 10 days of today) and a reason if wanted.
3. Tick the cases and loose items, with a tracking number for each.

Rules:

- A case goes back whole: its contents are returned with it, under its tracking number. It cannot go while any of its contents is issued, in transit or missing, and the list says why.
- An item inside a case is not offered on its own.
- A case on a shipment that has not been received cannot be returned.
- **FedEx Online** needs a tracking number. **FedEx Ship Manager** can get one later.
- Either FedEx method needs the vendor's street, city, state and ZIP code.

Returned items are **Returned to vendor** and leave the shelf.

## Correcting

- The tracking button on a row adds or changes the number (a case's contents change with it).
- The undo button puts an item back in stock at a location you choose. Undo a case to bring back its contents with it.

## Who can do what

Admin, Full Access and Logistics Fulfillment staff return, correct and undo. Viewers read only. DR users have no vendor returns (the built-in role does not include the screen).

## Not built

- FedEx labels and the Ship Manager file exchange.
- **Transferred to another DR** records the method only; the receiving DR enters or expects the equipment itself.
- Returns need a connection (they are not queued offline).

API: `api/disaster-responses/{drId}/vendor-returns`: `GET`, `GET options`, `POST`, `PUT {id}/tracking`, `DELETE {id}?locationId=`.

Tests: `VendorReturnControllerTests`, `VendorReturnsPage.test.tsx`, `AppRoutes.test.tsx`, `e2e/vendor-returns.spec.ts`. Scenarios 114 to 121.
