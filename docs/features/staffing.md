# Staff, hotels, vehicles and situation reports

Per Disaster Response. Admin and Full Access change them, Viewer reads them; DR users and Logistics Fulfillment staff have no staffing screens.

- **Staff**: name, member number, contact, GAP assignment (group, activity, position), personnel class, staffing category, arrival and departure, hotel and vehicle. Someone who departs is kept for history, leaves the issue picker and gives up their hotel and vehicle. The list shows how many items each person still holds. Legacy: `Personnel`.
- **Sign-in**: an Admin can tick **Can sign in to this DR** on a person with an email. That makes them a DR user here with every equipment permission (adjust them on the DR's Users tab), creating the account if needed. Everyone added as a DR user is put on the staff.
- **Group, Activity, Position**: the lists cascade, using the same GAP table as issuing. Values an Admin adds that the table does not know are offered everywhere. The table itself has no screen.
- **Hotels**: name, address, phone, and how many staff are lodged. Deleting one clears it from staff. **Source** says whether it was entered here or came from Lodging Management.
- **Vehicles**: make, model, color, plate, key, gas card, organization or rental, and who it is assigned to.
- **SitReps**: a dated narrative, one per day.

Staff qualifications are not built.

## Hotels from Disaster Lodging Management

When an Admin has turned it on ([Settings](settings-and-branding.md#hotels-from-disaster-lodging-management)), the Hotel list on the staff form also offers the hotels in use on the same DR in Disaster Lodging Management, marked "(from Lodging)" and matched by DR number (`466-22`).

- Saving a person with one copies the hotel's name, address and phone onto this DR, once. From then on it is an ordinary hotel here: later changes in Lodging are not copied.
- A hotel already typed in here with the same name and city is used instead of a second copy.
- While it is on, only an Admin can add a hotel or change one on the Hotels screen, even when Lodging is down. Everyone else who edits staff still picks from the list, and can still delete a hotel.
- If Lodging is off, down, refuses the key or has no such DR, the DR's own hotels are still listed, and the form says why the others are missing.

## API

`/api/disaster-responses/{drId}/roster` (and `/options`), `/hotels`, `/vehicles`, `/sitreps`: GET, POST, PUT, and DELETE for all but the roster. `GET .../hotels/lodging` lists the Lodging hotels that can be picked; the roster takes one as `lodgingHotelId`. `GET .../hotels/rules` says whether the caller may add and change hotels.

## Equipment tiles

Above the reports are tiles of what the DR has now, for the kinds of equipment an Admin has put on the SitRep. They work like the [dashboard's](home.md#tiles) and refresh every 30 seconds, but a kind the DR has never had is shown too, as out of stock. A closed DR shows only the kinds it still has. The tiles are not part of the emailed report.

## Sending a SitRep

An Admin sets the SitRep email addresses on the DR's Details tab. **Send** on a report's row, or in the opened report, emails it to them.
