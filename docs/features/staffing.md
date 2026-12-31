# Staff, hotels, vehicles and situation reports

Per Disaster Response. Admin and Full Access change them, Viewer reads them; DR users and Logistics Fulfillment staff have no staffing screens.

- **Staff**: name, member number, contact, GAP assignment (group, activity, position), personnel class, staffing category, arrival and departure, hotel and vehicle. Someone who departs is kept for history, leaves the issue picker and gives up their hotel and vehicle. The list shows how many items each person still holds. Legacy: `Personnel`.
- **Sign-in**: an Admin can tick **Can sign in to this DR** on a person with an email. That makes them a DR user here with every equipment permission (adjust them on the DR's Users tab), creating the account if needed. Everyone added as a DR user is put on the staff.
- **Group, Activity, Position**: the lists cascade, using the same GAP table as issuing. Values an Admin adds that the table does not know are offered everywhere. The table itself has no screen.
- **Hotels**: name, address, phone, and how many staff are lodged. Deleting one clears it from staff. **Source** says whether it was entered here or came from Lodging Management.
- **Vehicles**: make, model, color, plate, key, gas card, organization or rental, and who it is assigned to.
- **SitReps**: the day's situation report, one per day. See [below](#situation-reports).

Staff qualifications are not built.

## Hotels from Disaster Lodging Management

When an Admin has turned it on ([Settings](settings-and-branding.md#hotels-from-disaster-lodging-management)), the Hotel list on the staff form also offers the hotels in use on the same DR in Disaster Lodging Management, marked "(from Lodging)" and matched by DR number (`466-22`).

- Saving a person with one copies the hotel's name, address and phone onto this DR, once. From then on it is an ordinary hotel here: later changes in Lodging are not copied.
- A hotel already typed in here with the same name and city is used instead of a second copy.
- While it is on, only an Admin can add a hotel or change one on the Hotels screen, even when Lodging is down. Everyone else who edits staff still picks from the list, and can still delete a hotel.
- If Lodging is off, down, refuses the key or has no such DR, the DR's own hotels are still listed, and the form says why the others are missing.

## API

`/api/disaster-responses/{drId}/roster` (and `/options`), `/hotels`, `/vehicles`, `/sitreps`: GET, POST, PUT, and DELETE for all but the roster. `GET .../sitreps/{id}` is one report as filed, `/pdf` prints it, `/email` (POST) sends it, and `GET .../sitreps/figures?date=` is the staff and equipment a report of that date would be filed with now. `GET .../hotels/lodging` lists the Lodging hotels that can be picked; the roster takes one as `lodgingHotelId`. `GET .../hotels/rules` says whether the caller may add and change hotels.

## Above the reports

**Inventory on the way** and **Current staff** show above the list as they are now, refreshed every 30 seconds, with the **Equipment** tiles below them. These are tiles of what the DR has now, for the kinds of equipment an Admin has put on the SitRep. They work like the [dashboard's](home.md#tiles) and refresh every 30 seconds, but a kind the DR has never had is shown too, as out of stock. A closed DR shows only the kinds it still has. The tiles always show now; a report has the numbers from when it was filed.

## Situation reports

**New report** asks for the date and:

- **What happened since the last report** (the only part that must be filled in; reports written before the other parts existed have their text here)
- **What is being planned**
- **Problems and concerns**
- **Staff notes**, added under the staff summary
- **Staffing needs**
- **Anticipated inventory needs**

Each holds up to 4000 characters. A part left empty is left out of the report.

The app adds three parts itself, at the top of the report, and shows them in the form before saving:

- **Inventory on the way**: each case shipped to the DR, or from it, and not yet received, with what is in it by kind, where it comes from or goes to, the day it was sent and its tracking number. What goes to a vendor counts as arrived when it is sent, so it is not listed. A shipment that has not left yet is not listed either.
- **Current staff**, by name and position under each group, from the arrival and departure dates on the Staff screen: how many are on the DR and in which group, who arrived and who left since the last report, and who is arriving and leaving in the next 7 days. The first report looks back 7 days. Someone is gone on the day they depart. To list someone as coming, add them to the staff with a future arrival date; to list them as leaving, fill in their departure date ahead of time.
- **Equipment**: in stock and issued, for the kinds on the SitRep tiles.

These are saved with the report, so an old one still reads as it did when filed. Editing the text does not change them. Tick **Replace the staff and equipment in this report with what they are now** to take them again; equipment is always counted now, and is headed with the day it was counted. Reports filed before this was built say that staff numbers were not kept; a few filed soon after have numbers without names or shipments.

**Open** on a report's row shows the whole report, whatever its date. **Print** there downloads it as a PDF; anyone who sees the screen can. The PDF's fonts cover Western European letters; others print as "?".

Every section, in a report, in the form and above the list, opens and closes by its heading. Except for the text boxes in the form, a section you close stays closed for you there next time. The PDF and the email always have everything.

## Sending a SitRep

An Admin sets the SitRep email addresses on the DR's Details tab. **Send** on a report's row, or in the opened report, emails the whole report to them, with the PDF attached. It names everyone on the DR and who is coming and going, with their position and group, but not their contact details.
