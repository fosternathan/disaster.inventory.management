# Staff, hotels, vehicles and situation reports

Per Disaster Response. Admin and Full Access change them, Viewer reads them; DR users and Logistics Fulfillment staff have no staffing screens.

- **Staff**: name, member number, contact, GAP assignment (group, activity, position), personnel class, staffing category, arrival and departure, hotel and vehicle. Someone who departs is kept for history, leaves the issue picker and gives up their hotel and vehicle. The list shows how many items each person still holds. Legacy: `Personnel`.
- **Hotels**: name, address, phone, and how many staff are lodged. Deleting one clears it from staff.
- **Vehicles**: make, model, color, plate, key, gas card, organization or rental, and who it is assigned to.
- **SitReps**: a dated narrative, one per day.

Staff qualifications are not built.

## API

`/api/disaster-responses/{drId}/roster` (and `/options`), `/hotels`, `/vehicles`, `/sitreps`: GET, POST, PUT, and DELETE for all but the roster.
