# Shipping and receiving

Equipment > Shipping and Receiving (`/shipping-receiving`). Cases move between the national Logistics Fulfillment Center (LFC) and a DR's locations, or between two locations of one DR. **Each case carries its own carrier tracking number** (one number may be shared by the cases of one shipment, but never by two shipments). Legacy: the Access shipping and receiving forms, with the better workflow from the cloud prototype.

A shipment belongs to one DR. The grid shows direction (inbound when it ends in the DR), from, to, status, cases received, items, tracking numbers and the shipped date.

## Status

Worked out from the cases, never stored: **Being packed** (not shipped), **In transit**, **Partly received**, **Received**.

## Sending cases out (Send cases)

A wizard:

1. **Where**: choose From (one of the DR's open locations) and To (any open location, including the LFC).
2. **Scan the cases**: scan or type each case's number. What is in stock there is listed. A case must be in stock at the From location. **Pack a new box** starts an empty cardboard box (`CASE-BOX`, numbered `BOX-0001` and up) for things with no case; write the number on it. A box started and not sent stays in inventory, empty.
3. **Check the contents**, one case at a time. Scan every item (item, serial or asset number). Remove one that is not there (it stays in stock, out of the case), or scan in a loose item that is (from the same shelf, or one recorded as Missing). An item scanned while the list of what can be added is still loading shows **Checking** and is dealt with once the list arrives; if the list cannot load, the screen says so and the item can be scanned again. If **the seal on this case has not been broken**, only confirm the list; nothing is scanned or changed. Coming from a DR, a maintenance issue can be noted against each item. Confirming saves the contents and marks the case sealed.
4. **Ship**: tracking number and carrier per case (optional) and the ship date. The cases and what is in them become **In transit** and leave the shelf.
5. **Print**: from a DR, a **packing list** of each case's contents with their maintenance issues; from the LFC, which is not on a DR, an **inventory list** only. The same button (**Print list**) is on every shipment.

**Tracking numbers can be added or corrected at any time**, including after the case arrives: open the shipment.

A shipment that was created but not shipped shows **Check and ship**, which runs the same scan and check, and can be **cancelled**. The ship date can be corrected afterwards (not in the future, not more than a year back, not after receipt).

## Cases and opening them

On Equipment > Inventory each case has an **Open case** icon, and its items are listed under it. Scan or type a case number in **Scan a case to open** to see inside (including a case on the LFC shelf, for those who send from it). **Open this case** lists what is recorded in it. Scan each item as you take it out (scan in anything extra too, and note maintenance issues). Anything not scanned becomes **Missing**, after you tick that it is not in the case. The scanned items are then loose stock at the same location, the case is empty and **Open** (its seal is broken). A case taken out keeps its own contents.

Issuing anything takes it out of its case and marks that case open.

## Defining, filling and sealing a case

1. **New case** on Equipment > Inventory: a number, a case type and a location. The dimensions come from the case type and can be changed for this case. Saving opens the case.
2. **Fill it.** The case shows what is in it as **Items** and **Cases** (cases packed inside it), and beside that everything that could go in: loose stock at the same location, what is in another case there, and what is recorded as missing (adding it means it is found). Choose an **Item type** to see only that kind (each type shows how many there are; **Tick all** takes every one shown), or find something by number, serial, asset number or description. Ticks stay when you change the type, so one case can be filled from several types before you press Add. Tick what goes in and press **Add**, or **drag** it onto the case; dragging a ticked one brings everything ticked. A touch screen has no dragging, so phones and tablets use the button. **Remove** takes something out.
3. **Seal this case** when it is ready, and type or scan the [number of its seal](#seals-and-their-history) (or leave it empty). It needs at least one item, and the Shipping permission on the DR. The send wizard still checks the contents, and offers the "seal has not been broken" shortcut for a sealed case.

Adding or removing anything breaks the seal, also from the item form and also of the case something was taken from. **Break the seal** marks a case open without changing what is in it. **Open this case** is for a case that arrived: it scans everything out and leaves the case empty.

## Seals and their history

A case can be sealed again as often as needed, each time with a new seal:

- **Seal this case** (or **Put on a new seal**, for one that is still sealed) in the open case asks for the seal's number, at most 40 characters. It can be left empty. The send wizard asks for it too, unless the seal was never broken, when the case keeps the seal it has.
- The number shows in the open case, in the **Condition** column of the Inventory list, on the count sheet, and on the packing list, which keeps saying what the case left with after it has been opened.
- **Every seal is kept**: its number, who recorded it and when, and who broke or replaced it and when. **Seal history** in the open case shows them, and so does the **Seals** tab of the case's history, to everyone who can edit equipment on the DR (`GET .../cases/{id}/seals`).
- The history is written when a case is saved, so every way of opening one is in it: packing, issuing, opening it, or taking something out from the item form. A case that arrives unsealed is marked sealed when it is received, which is recorded under the name of whoever received it.
- A case that was sealed before this was built starts its history with a seal that has no number or date.

**Settings > Cases and seals** turns seals off for the whole installation. Nothing about them is then shown or asked for, and packing a case no longer seals it. What was recorded is kept and shows again if seals are turned back on. Scenarios 272 to 276.

## Cases inside cases

Any case can be packed in another, to any depth, but never inside itself. Case Contents settings limit which case types go in which. The outer case is what moves, ships, is received, returned to a vendor or issued, and everything inside goes with it; issuing takes it all apart. A case that is inside another cannot be sent on its own. Checking a case lists only what is directly in it, so check an inner case from Inventory first. An incoming shipment added by hand can list a case among a case's contents, but not what is inside that one.

## Dimensions of each case

Every case has its own length, width and height in inches (the space inside). A new case, box or expected case starts with its item type's. Change them in the open case (**Change dimensions**) or the item form; the type and other cases do not change. Left blank, they go back to the type's. They show in the Inventory grid, in the send wizard and on the packing list.

- Changing a type's dimensions later does not change cases that already have some. A case with none takes them.
- Changing a case's type gives it the new type's dimensions.
- A DR user can change them only on cases that belong to their DR alone (the same rule as [Retiring](#retiring)).
- Cases that existed before this was added were given their type's dimensions, and a case type with none was given its container's (a Pelican 1520 is 20 x 16 x 8). Types with no container size, such as the cardboard box, have none until an Admin enters them.

## Sizes and suggestions

Admin > **Case Contents** also records each item type's size in inches (for a case, the space inside). The screen shows which cases are big enough for each type, and packing lists what is small enough to go in and warns about something that looks too big. It is a suggestion only: it compares one thing with an empty case, by that case's own dimensions, turned any way square to the sides, and does not add up what is already inside. In the catalog a case type has the size of its container and nothing else has a size; the test data has made-up ones.

## Retiring

A DR user can edit, retire (or bring back) only equipment that belongs to their DR alone: not anything from a national vendor, and not anything kept at the Logistics Fulfillment Center. Logistics Fulfillment staff, Full Access and Admin can change any of it. A DR user can still read the history of any item on their DR: where it has been, maintenance issues, and who it was issued to and received by, on every DR. In any dropdown, type to narrow the list and press Enter or Tab to take the match.

## Ship date and seals

Only the sending side can correct a shipment's ship date: for one sent from the Logistics Fulfillment Center that is Logistics Fulfillment staff, Full Access or an Admin, never the DR receiving it. A cardboard box offers no "seal has not been broken" shortcut, so everything in it is scanned.

## How much goes in a case

A case or box holds at least one item before it can be sealed or shipped; an empty case can still be moved. A case type can say how many items it holds (Case Contents, "How many it holds"). Packing fewer asks for confirmation and says how much matching stock is still on the shelf and how many other empty cases of that kind are there.

## What fits in a case

Admin > **Case Contents** (`/case-contents`) lists item types on two tabs, **Items** and **Cases**, and sets which case types each item type may be packed in. With none ticked it fits any case, and **a cardboard box takes anything**. The defaults come from the catalog; once an admin changes a type, the defaults are no longer added back to it. Items already packed stay. Packing screens, inventory editing and the API all apply the rule.

## Sending from the Logistics Fulfillment Center

Logistics Fulfillment staff, Full Access and Admin can send from the center's stock. Choose the DR in the header, then **Send cases** with **From** set to the Logistics Fulfillment Center. The wizard lists the numbers of the cases on the center's shelf, whichever DR they last belonged to.

- The DR sees the shipment at once as inbound, **Being packed**, and **In transit** once it ships. Nobody types a packing list. The DR cannot pack, ship, change or cancel it, only receive it.
- **When it ships**, the case and what is in it become the receiving DR's equipment. Anything unticked stays at the center, unpacked. A vendor that belongs to another DR is dropped from the item. Issue history stays with the DR it happened on.
- Item numbers are unique in a DR, so a case or item whose number the receiving DR already uses is refused until it is renumbered.
- The center's stock is what DRs have returned to it. Entering new equipment directly into the center is not built.
- `GET .../shipments/warehouse-cases`. A DR user gets 403.

## Expecting a shipment (Expect shipment)

For equipment from the LFC that is not in its stock in this app (new purchases, for example). It has already shipped, so enter its packing list: the case number and type, tracking number, carrier, ship date, and the items inside (one per line, optionally `number, serial`). The shipment starts **In transit** and the case and items are created In transit with no location, ready to receive. This is also the entry point for the shipper-file import (planned). Item numbers must be new in the DR; a case type must be a case; a case cannot hold a case.

## Receiving

- **Receive cases**: scan each box (tracking number, or the number on the case when there is no tracking number yet), then receive them all, with an optional note. A tracking number shared by several cases of a shipment takes all of them. The items are not scanned, because the boxes are not opened.
- A row in the grid with cases on the way has its own **Receive** button: the same screen with that shipment's cases already listed. Take off any that did not come.
- A case can also be received from its shipment (**Receive**).
- The case and everything recorded in it go **in stock at the destination**, and the case is marked sealed. Anything not there is found when the case is [opened](#cases-and-opening-them). When every case is received the shipment is **Received**. The API still accepts a shorter list of items and marks the rest Missing.
- Receiving the same case twice returns the same result and changes nothing, so a phone replaying its offline queue is safe.
- A closed destination is refused.
- **Receiving is by role and by where the shipment is going.** A shipment going to the Logistics Fulfillment Center (for example a case returned from a DR) can be received only by Logistics Fulfillment staff, Full Access and Admin. A DR user cannot receive it: the screen says why and the API answers 403. A shipment going to a DR location is received by that DR's users, Full Access and Admin; Logistics Fulfillment staff cannot receive it. Each shipment the API returns carries `canReceive` for the signed-in role, and the rule is `ReceivingRules`.

## On a phone: install, camera and no signal

- **Install**: the app is a PWA (`manifest.webmanifest`, `sw.js`). On iPhone use Share > Add to Home Screen; on Android use Install app. It opens full screen and the app files are kept on the device, so it starts with no signal. The service worker is registered in production builds only and never caches API calls.
- **Scan with camera**: the button beside each scan box opens the back camera and reads Code 128, Code 39, ITF, EAN/UPC, QR and Data Matrix. Chrome on Android uses the browser's own detector; Safari on iPhone uses a bundled reader (ZXing) that loads only when the camera is first opened. A label can encode more than the tracking number (USPS adds `420` and the ZIP; FedEx labels are longer), so the usual tracking numbers inside the scan are tried in turn. If camera access is blocked the dialog says so and the box can still be typed into.
- **No signal**: every shipment on its way is saved on the device (up to 100) whenever the list loads. Offline, **Receive cases** finds a scanned or typed number in those copies and saves the receipt in a queue on the device instead of sending it. The case shows **Saved, waiting to send** and the banner above the screen lists what is waiting. When the connection returns (or every 30 seconds, or with **Send now**) the queue is sent oldest first; a failure to connect or a server error stops the run and keeps the rest.
- **Conflicts**: if the server refuses a queued receipt (the case was changed meanwhile, the DR was closed, or the person lost access) it is kept as a red banner with the server's reason and is not retried. Open the shipment, check what is on the shelf and receive it again if needed. Sending and opening cases need a connection. Receiving a case twice changes nothing, so a replay that is sent twice is safe.
- Limits: the queue and the saved shipments live in the browser's local storage on that device, so clearing site data loses unsent receipts. The shipments grid itself is not kept offline; use Receive cases. Sending, expecting and tracking changes need a connection; [issue and return](issue-and-return.md) also works offline and shares the queue.

## Who can do what

Everyone signed in reads the shipments of the DRs they can reach. Writing (create, set tracking, ship, receive, cancel) needs the `CanEditEquipment` policy: Admin, Full Access, DR users inside their assigned DRs, and Logistics Fulfillment staff. Viewers read only. Receiving has the extra rule above (role and destination).

## API

`api/disaster-responses/{drId}/shipments`: `GET` (filters `q`, `status`), `GET {id}`, `GET by-tracking?number=`, `POST`, `PUT {id}/cases/{caseId}/tracking`, `POST {id}/ship` (ship date and checked contents), `PUT {id}/ship-date`, `POST {id}/cases/{caseId}/receive`, `GET {id}/packing-list` (PDF), `DELETE {id}`.

`api/disaster-responses/{drId}/cases`: `GET`, `GET lookup?number=`, `GET {id}/candidates`, `PUT {id}/contents`.

A shipper's file can be imported: see [shipper-import.md](shipper-import.md). A shipment between two DRs (transfer) is not built; the sample data's transferred printer is a past vendor return.

Scenarios 4 to 7, 43 to 53, 104 to 107 and 122 to 128.

## From one DR to another

Admin, Full Access and Logistics staff can send cases from a DR's location straight to a location on another open DR (**To** lists them with their DR number). When it ships, the equipment and the shipment belong to the receiving DR, which receives it as usual. The sending DR still sees the shipment and can add tracking numbers, but cannot receive it. DR users cannot send this way.
