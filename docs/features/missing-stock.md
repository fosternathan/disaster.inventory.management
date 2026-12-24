# Missing stock

An item becomes missing when a count does not find it, a case arrives without it, or it is not there when its case is opened. It then leaves the inventory of its site and DR, and the Logistics Fulfillment Center is emailed at the **contact email** on the warehouse location (Locations, edit the warehouse).

## Finding it

**Missing Stock** (Admin, Full Access, Logistics Fulfillment) lists missing items from every DR. Record where one actually is: it returns to stock at that location, on its own and not in a case. A location on another DR moves the item to that DR; it is refused if that DR already uses the item number.

## Confirming it on site

When the location is on a DR, its DR Lead is emailed, and Home and Inventory show a notice until someone with inventory permission answers **It is here** or **Not here**. Not here puts the item back to missing, which emails the center again.

## Email

Messages are queued in the database with the change that caused them and sent in the background over the app's SMTP settings, with up to five attempts. With no contact email on the warehouse, nothing is queued.
