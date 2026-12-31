# Counts

Equipment > Counts (`/counts`). A physical count of one location. Legacy: the inventory count forms.

1. **New count**: choose a location (one open count per location).
2. **Scan**: type or scan an item, serial or asset number and press Enter (the box clears and keeps focus, so a barcode scanner can run down the shelf). The result is **Found** (in stock at that location), or **Unexpected** (known but recorded elsewhere, issued, in transit, or a number that matches nothing). Scanning the same item again returns the same line, so replaying an offline queue cannot double count.
3. **Finish count**: everything the system expected at the location that was not scanned becomes **Not found**, its status becomes Missing and it leaves the shelf. A finished count takes no more scans.

The grid shows expected, found, not found and unexpected per count. Writers: Admin, Full Access, and DR users inside assigned DRs. Scenarios 9, 37 to 41.

## Updating the inventory from a count

**Finish count** first shows what does not match: items that will be marked missing, items that were missing or on another shelf of the DR and will be put on this one, and anything left as it is (issued, in transit, sent outside, retired or unknown). **Update the inventory and finish** applies it.

## Counting from other screens

**Print count sheet** and **New count** are also at the top of the Inventory and Locations screens, for the Disaster Response chosen there, and a count started there opens in place. They are hidden from roles without View on Counts, and there is no **New count** in the All DRs view.

## Printing a count sheet

**Print count sheet** asks for a location and downloads a PDF to take to the shelf: what the system holds there, each case followed by what is in it, a checkbox to tick, a barcode of each item number (scan it into an open count, or into any other scan box), whether each case is still sealed (Yes or No; blank for boxes and other items), a Notes column, lines for anything found that is not listed, and who counted and when. Anyone who can see Counts can print it, including Viewers. Ticks on paper are not read back: start a **New count** to enter them. `GET /api/disaster-responses/{drId}/counts/sheet?locationId=`.

Admin, Full Access and Logistics Fulfillment choose from every open location: each DR's, the warehouses and the vendors equipment is sent to, also in the All DRs view. A sheet for a place that is not on a DR has a DR column, and for a vendor lists what was sent to it. `GET /api/count-sheets/places`, `GET /api/count-sheets?locationId=`. A count can only be entered for a DR's location, so a warehouse sheet is for ticking on paper.
