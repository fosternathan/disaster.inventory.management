# Outside places (returns)

Sending equipment to a chapter, a vendor (such as Microsoft) or anywhere else outside a Disaster Response is a shipment like any other. It replaces the separate Return to Vendor screen.

- An **outside place** is a location on no DR that is not the warehouse. Logistics Fulfillment staff, Full Access and Admins add them on **Outside Places** and list them on the DRs that may send to them. A new DR lists none.
- Send from **Shipping and Receiving**: put the equipment in a case or box and ship it to the place. Only those same roles can send there. Nobody receives it in the app; it leaves the DR's inventory as soon as it ships.
- To use it again, **Add back** on Outside Places puts an item in stock at a location of the current DR, or the warehouse.

## API

- `GET/POST /api/outside-places`
- `PUT/DELETE /api/outside-places/{id}/disaster-responses/{drId}`
- `POST /api/outside-places/{id}/return-to-dr`

Returns recorded before this change stay in the `VendorReturns` table; there is no screen for them.

## Who to reach

Each place keeps a contact name, phone number and email, set when adding it or with its Edit button.
