# Vendors

One list, **Vendors** (`/vendors`), of who equipment is bought from and where it can be sent back: companies, chapters, and anywhere else outside a Disaster Response. It replaces two screens. **Vendors** held who an item was bought from; **Outside Places** held where equipment was shipped to, because a shipment needs a location and a vendor did not have one. The same company could be on both.

## Internal and external

| Kind | Who sees and uses it | Who adds and changes it |
|---|---|---|
| **Internal** | Every DR | Logistics Fulfillment, Full Access, Admin |
| **External** | The one DR it was added on | Anyone who can edit equipment on that DR |

- In the **All DRs** view Logistics Fulfillment and Admins see every DR's external vendors with the internal ones, with a **DR** column, and a new external vendor asks which DR it is for.
- The center can make an external vendor internal, and an internal one external while no other DR has equipment, returns or shipments with it.
- A code is not repeated in a DR's list, so an internal vendor's code must be free on every DR.
- Vendors are made inactive, not deleted. An inactive one is not offered when adding or sending equipment.
- A DR user cannot change equipment bought from an internal vendor (see [shipping-and-receiving.md](shipping-and-receiving.md)); this has not changed.
- When equipment moves to another DR, an external vendor is taken off the item.

## Sending equipment to a vendor

- The center ticks **Equipment can be sent here** on a vendor. It is then a destination in **Shipping and Receiving**: an internal one on every DR, an external one on its own. Only the center can send there.
- Nobody receives it in the app; it leaves the DR's inventory as soon as it ships.
- The box button on a vendor's row shows how much is there. **Add back** puts an item in stock at a location of the DR, or the warehouse. The **Vendors: equipment sent to them** ticks on a role (Users and Roles) close this part.

Each such vendor has a `Location` on no DR (`Vendor.LocationId`), which shipments and the equipment sent there point at. Its name, address and contact follow the vendor's, it is not listed on Locations, and it is kept when the tick is taken off so the history still says where things went.

## API

- `GET .../vendors` (a DR's list), `GET /api/vendors` (All DRs, limited to the DRs the user can reach), `POST`, `PUT .../vendors/{id}`
- `GET /api/vendor-returns`, `POST /api/vendor-returns/{vendorId}/return-to-dr`

## Records from before

The `OneVendorList` migration moved existing records:

- National vendors are internal; a DR's own are external.
- A vendor that was shared with other DRs was copied to each of them, and their equipment and past returns point at the copy.
- An outside place listed on one DR, and never used by another, is that DR's external vendor. The others are internal, so every DR can now be sent from to them. A closed place is inactive.
- A place with the same code and name as a vendor was joined to it, unless their addresses differ. A code that was already taken has the place's number added.

Returns recorded before outside places existed stay in the `VendorReturns` table; there is no screen for them.
