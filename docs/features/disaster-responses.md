# Disaster Responses

Administration > Disaster Responses (`/disaster-responses`). A DR is the scope for all equipment.

- **List**: sortable, filterable grid (number, name, status, dates, users); saved layouts per user.
- **Add / edit**: DR number must look like `466-22` (up to four digits, a dash, two digits) and be unique; name is required; close date cannot be before the start date; mailing and location addresses and incoming fax are optional. Edits carry a row version: a stale edit returns 409.
- **Users tab** (edit only): the people with the DrUser role who may reach this DR, each with the DR's own permissions. Emails are lower-cased and de-duplicated.
- **Permissions per person per DR**: **Inventory** (add, edit, move, retire), **Shipping** (create, track, send, delete shipments), **Receiving** (receive shipments) and **Issuing** (takes effect when issue and return is built). Without one, the person can still view that area; the buttons are hidden and the API answers 403. They apply to the DR user role only: Full Access, Logistics Fulfillment and Admin are decided by their role. Existing assignments keep every permission.
- **DR Lead**: a person marked Lead has every permission and can add and remove the DR's users and set their permissions, from the **DR Team** page in the menu (an Admin can do the same from this tab). A Lead cannot remove themselves or their own lead mark; an Admin can. A Lead has no say over any other DR. API: `GET/PUT /api/disaster-responses/{id}/users` (Admin or that DR's Lead) and `GET .../{id}/access` (what the signed-in user may do). Tests: `DrPermissionsTests`, `DisasterResponseUsersPanel.test.tsx`. Scenarios 78 to 82.
- **Delete**: refused with 409 when the DR holds locations, equipment, shipments, staff, hotels, vehicles, SitReps or vendors; close it instead.
- **All DRs**: Admin and Logistics Fulfillment get an **All DRs** entry at the top of the header dropdown, and it is their default until they choose a DR (remembered per device, `dims.allDrs`). Inventory and Shipping and Receiving then list every DR's records with a **DR** column. In Inventory, editing, moving and retiring work on the row's own DR, and **New item** asks which DR it is for. Shipping is read-only there; choose a DR, or open a shipment (which switches to its DR). Counts, locations, vendors and the DR team still work in one DR, the last one chosen. API: `GET /api/inventory` and `GET /api/shipments` (every DR the user can reach). Tests: `AllDrsTests`, `CurrentDrContext.test.tsx`. Scenarios 83 to 85 and 109.
- **Current DR**: the top bar dropdown chooses the DR the user works in, remembered per device (`dims.currentDr`). A user on only one DR has no dropdown: the top bar shows its number and name. A DR user assigned to several keeps the dropdown, with only those in it. Users assigned to none see a message asking them to contact an administrator.

Only administrators create, edit, delete or assign. Everyone else gets the DRs they can reach. Scenarios 13, 15 to 17.

## Names and new users

The DR user list shows each person's name. An Admin can add an existing DR user (the email box suggests them) or type a new email and the person's name, which creates their account with the DR User role. A DR Lead can add emails but cannot create accounts. The Users page lists the Disaster Responses each person is on.

## DR email

Each Disaster Response has its own email address, set on its Details tab and listed in the grid. Nothing is sent to it yet.

## Users are staff

Everyone added to a DR's users is also put on its staff (matched by email). Removing their access leaves the staff record.
