# Shipping and receiving

Equipment > Shipping and Receiving (`/shipping-receiving`). Cases move between the national Logistics Fulfillment Center (LFC) and a DR's locations, or between two locations of one DR. **Each case carries its own carrier tracking number** (one number may be shared by the cases of one shipment, but never by two shipments). Legacy: the Access shipping and receiving forms, with the better workflow from the cloud prototype.

A shipment belongs to one DR. The grid shows direction (inbound when it ends in the DR), from, to, status, cases received, items, tracking numbers and the shipped date.

## Status

Worked out from the cases, never stored: **Being packed** (not shipped), **In transit**, **Partly received**, **Received**.

## Sending cases out (Send cases)

1. Choose **From** (one of the DR's open locations) and **To** (any open location, including the LFC). The list shows the cases in stock at the From location.
2. Tick the cases and give each its tracking number and carrier. The shipment is created as **Being packed**; nothing has moved yet.
3. Open it. Tracking number and carrier can be added or changed on each case here. **Check the contents**: each case lists what the system says is in it; untick anything that is not (it is taken out of the case and stays in stock), then tick **I have checked what is in** the case. Give the actual **Ship date** (today unless changed) and press **Ship**. Every case needs a tracking number and carrier first. The cases and what is in them become **In transit** and leave the shelf (no location). Shipping twice does nothing. If the case's contents changed while you were checking, the request is refused and you check again.
4. The ship date can be corrected afterwards (not in the future, not more than a year back, not after receipt).
5. Before it ships a shipment can be **cancelled**. A case's tracking can be corrected until it is received, and a case received with no tracking number can still have one added.

A case must be a case, in stock at the From location, with no other open shipment.

## Sending from the Logistics Fulfillment Center

Logistics Fulfillment staff, Full Access and Admin can send from the center's stock. Choose the DR in the header, then **Send cases** with **From** set to the Logistics Fulfillment Center. The list is every case on the center's shelf, with the DR it last belonged to.

- The DR sees the shipment at once as inbound, **Being packed**, and **In transit** once it ships. Nobody types a packing list. The DR cannot pack, ship, change or cancel it, only receive it.
- **When it ships**, the case and what is in it become the receiving DR's equipment. Anything unticked stays at the center, unpacked. A vendor that belongs to another DR is dropped from the item. Issue history stays with the DR it happened on.
- Item numbers are unique in a DR, so a case or item whose number the receiving DR already uses is refused until it is renumbered.
- The center's stock is what DRs have returned to it. Entering new equipment directly into the center is not built.
- `GET .../shipments/warehouse-cases`. A DR user gets 403.

## Expecting a shipment (Expect shipment)

For equipment from the LFC that is not in its stock in this app (new purchases, for example). It has already shipped, so enter its packing list: the case number and type, tracking number, carrier, ship date, and the items inside (one per line, optionally `number, serial`). The shipment starts **In transit** and the case and items are created In transit with no location, ready to receive. This is also the entry point for the shipper-file import (planned). Item numbers must be new in the DR; a case type must be a case; a case cannot hold a case.

## Receiving

- **By tracking number**: type or scan the number in the box above the grid. The shipment opens with that case ready to receive.
- Tick each item that came out of the box. Anything left unticked is marked **Missing** (no location) and the case keeps a note (type your own, or "3 of 5 items arrived.").
- Receiving puts the case and the ticked items **in stock at the destination**. When every case is received the shipment is **Received**.
- Receiving the same case twice returns the same result and changes nothing, so a phone replaying its offline queue is safe.
- A closed destination is refused.
- **Receiving is by role and by where the shipment is going.** A shipment going to the Logistics Fulfillment Center (for example a case returned from a DR) can be received only by Logistics Fulfillment staff, Full Access and Admin. A DR user cannot receive it: the Receive button is not offered, the screen says why, and the API answers 403. A shipment going to a DR location is received by that DR's users, Full Access and Admin; Logistics Fulfillment staff cannot receive it. Each shipment the API returns carries `canReceive` for the signed-in role, and the rule is `ReceivingRules`.

## On a phone: install, camera and no signal

- **Install**: the app is a PWA (`manifest.webmanifest`, `sw.js`). On iPhone use Share > Add to Home Screen; on Android use Install app. It opens full screen and the app files are kept on the device, so it starts with no signal. The service worker is registered in production builds only and never caches API calls.
- **Scan with camera**: the button beside the tracking box opens the back camera and reads Code 128, Code 39, ITF, EAN/UPC, QR and Data Matrix. Chrome on Android uses the browser's own detector; Safari on iPhone uses a bundled reader (ZXing) that loads only when the camera is first opened. A label can encode more than the tracking number (USPS adds `420` and the ZIP; FedEx labels are longer), so the usual tracking numbers inside the scan are tried in turn. If camera access is blocked the dialog says so and the box can still be typed into.
- **No signal**: every shipment on its way is saved on the device (up to 100) whenever the list loads. Offline, a scanned or typed tracking number is found in those copies, the shipment opens, and **Receive case** saves the receipt in a queue on the device instead of sending it. The case shows **Saved, waiting to send** and the banner above the screen lists what is waiting. When the connection returns (or every 30 seconds, or with **Send now**) the queue is sent oldest first; a failure to connect or a server error stops the run and keeps the rest.
- **Conflicts**: if the server refuses a queued receipt (the case was changed meanwhile, the DR was closed, or the person lost access) it is kept as a red banner with the server's reason and is not retried. Open the shipment, check what is on the shelf and receive it again if needed. Receiving a case twice changes nothing, so a replay that is sent twice is safe.
- Limits: the queue and the saved shipments live in the browser's local storage on that device, so clearing site data loses unsent receipts. The shipments grid itself is not kept offline; use the tracking box. Sending, expecting and tracking changes need a connection; [issue and return](issue-and-return.md) also works offline and shares the queue.

## Who can do what

Everyone signed in reads the shipments of the DRs they can reach. Writing (create, set tracking, ship, receive, cancel) needs the `CanEditEquipment` policy: Admin, Full Access, DR users inside their assigned DRs, and Logistics Fulfillment staff. Viewers read only. Receiving has the extra rule above (role and destination).

## API

`api/disaster-responses/{drId}/shipments`: `GET` (filters `q`, `status`), `GET {id}`, `GET by-tracking?number=`, `POST`, `PUT {id}/cases/{caseId}/tracking`, `POST {id}/ship` (ship date and checked contents), `PUT {id}/ship-date`, `POST {id}/cases/{caseId}/receive`, `DELETE {id}`.

Not yet built: the shipper-file import. A shipment between two DRs (transfer) is not built; the sample data's transferred printer is a vendor-return method (phase 4).

Scenarios 4 to 7, 43 to 53 and 104 to 107.
