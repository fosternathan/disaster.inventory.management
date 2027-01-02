# Issue and return

Equipment > Issue and Return (`/issue-return`), phase 4. Hands equipment to a person, or to a group and activity, at one of the DR's locations, and takes it back. It works inside the current DR.

## The screen

- **Out now** and **All history**: two views of the same grid (item, type, serial, person, member number, group, activity, position, location, dates, accessories, comments), with the usual column filters and CSV export. Filter by item or person for one item's or one person's history.
- **Issue equipment**: scan (camera or wedge scanner) or type an item, serial or asset number; choose the person, their group, activity and position, and the location where the equipment will be used; tick each item's accessories, add any others and comments. **New person** adds someone by name and member number, with the group and position already chosen.
- **Checking each number:** every number entered is looked up against the latest records. The screen says it is free and adds it, or says why not: already assigned (to whom, where and since when), waiting to be sent from this device, on a shipment not yet received, returned to a vendor, inactive, in a warehouse you cannot issue from, or no such item in this Disaster Response.
- **Return equipment**: scan items, or type a name or member number to list what that person has out; untick what has not come back, choose where it is returned to, and return. Something looked for while the list is still loading shows **Checking** until it arrives; if the list cannot load, the screen says so and it can be tried again. The arrow on a grid row returns that one record.

## Rules

Taken from the Access `Property Issue` and `Property Return` forms and the `#frmPropertyIssueDialog1` to `3` queries.

- Only an active item that is **in stock** can be issued. If any item in a request cannot be, nothing is issued (409).
- **A case brings its contents.** Each gets its own record, noted "Issued as contents of <case>".
- **Anything issued leaves its case**, including the contents of an issued case, and the case it came from is marked open. It is packed again when it next goes into a case.
- Types marked **name required** can only be issued to a named person. Others can go to a group and activity alone.
- **Group, Activity and Position** describe who the equipment is for; they do not limit the location. Each narrows the next, using the combinations from the cloud prototype `GAP` table (`GapDefaults`). Group is required, activity is required unless the position belongs to the group itself (a chief, say) or the group has no activities, and position is optional. A combination the table does not allow is refused (400). A value an administrator adds is not held to the table. Choosing a person fills in what they last had.
- The location must be an open location of this DR.
- An issued item has status `Issued` and no location; the record holds where it was issued.
- A returned item goes in stock at the chosen location, loose.
- Returning a record that is already returned changes nothing.
- A DR user cannot issue an item out of a warehouse (403).

## Accessories

Each inventory item lists what goes with it (Equipment > Inventory, edit the item: ticks for the accessories on Form 4611C, plus others typed with commas). A new item starts with its type's [default accessories](inventory.md#default-accessories). Issuing shows them under each item, and under a case's contents, **ticked**; untick what is not going out. The record keeps each item's own list, which prints on the issue document and shows again when returning.

## Issue document

Each issue has a document: the **Technology Equipment Loan Record**, as a PDF, based on the Access report `4611C$`. It does not print a form number or revision. It lists everything issued in that request with the recipient, group and activity, position, location, accessories, comments, the loan statement and signature lines. Returned dates appear once items come back. Dates are written in the time zone of the device asking.

- After issuing, the screen offers **Download document** and **Email to <address>**. It can also be ticked in the issue dialog, **Email the issue document to <address>**, to send it straight away. Later, use the document button on a grid row.
- The email goes only to the address on the person's record; the caller cannot give another. With no named person or no address, email is disabled and the screen says why. **New person** accepts an email address.
- Emailing needs the Issuing permission and is rate limited. If mail fails, the issue stays saved and the screen says so (502).
- An issue queued offline with email ticked is emailed after it is sent. The device keeps no addresses, only whether there is one.
- Differences from Access: the policy extract on the form's second page is not included; accessories print under their item.

## Who can do it

Everyone who reaches the DR can see the history. Issuing, returning and adding a person need an editing role, and for a DR user the **Issuing** permission on that DR ([Disaster Responses](disaster-responses.md)).

## Offline

With no signal the screen uses the lists saved on this device when it was last open (items in stock, open records, people without email or phone, locations, types, group, activity and position choices). An issue or return is queued and sent when the connection returns, in order, with the receipts ([Shipping and receiving](shipping-and-receiving.md)). Items and records waiting to be sent cannot be chosen again. Each issue carries a request id, so sending it twice issues once. If the server refuses one (the item was issued or shipped meanwhile) it shows in the banner with the reason and nothing is overwritten. Adding a person needs a connection.

## API

Under `api/disaster-responses/{drId}`: `GET issues?open=&itemId=&staffId=`, `GET issues/gap`, `POST issues`, `POST issues/return`, `GET issues/{id}/document?timeZone=`, `POST issues/{id}/document/email`, `GET staff`, `POST staff`.

## Differences from Access

- A person is a record on the DR, not typed text and initials; who issued and returned is the signed-in user.
- Returning to vendor and maintenance are not part of this screen. Note a fault in the return comments.

Tests: `IssueControllerTests`, `IssueReturnPage.test.tsx`, `OfflineStatus.test.tsx`, `e2e/issue.spec.ts`. Scenarios 87 to 103 and 230.

## Packed items

An item in a case cannot be issued. Open the case from Inventory first, which takes it out. A whole case can still be issued, with everything in it.

## At the warehouse

Logistics Fulfillment staff, Full Access and Admin can also issue from the warehouse and take returns there. Issued equipment is listed in inventory at the location it was issued at.

## National control

When a DR is closing but some staff keep their equipment, those same roles can move an issued item to national control (Issue and Return, the building icon). The person keeps it; it leaves the DR's inventory, shows under All DRs, and is returned to the warehouse. Shipping it to a DR again makes it that DR's.
