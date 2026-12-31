# Lookups

Administration > Lookups. Dropdown values shared by all screens, in categories: State, Shipping Carrier, SIM Carrier, Return Method, Activity, Functional Group, Personnel Class, Staff Position, Staffing Category, Vehicle Color, Document Type.

**Equipment Category** is listed here too, though it is not a lookup value: these are the same [categories](home.md#categories) as in **Settings > Equipment categories and tiles**. **New Lookup Value** with that list chosen adds one by name; the buttons on its line show and add its item types, and remove it. Tiles are set in Settings. The lists themselves are fixed: a new kind of list would need a screen that uses it. Scenario 296.

**Change order** puts one list in order, by dragging, with the arrows (which work on a phone and from the keyboard) or with **Sort A to Z**. Every dropdown and tick list that offers the values follows it, for everyone. For equipment categories, so do the Home and SitRep tiles, the Settings page and the item type dropdowns. A new value goes last. Values that people type, such as a vehicle's color, have no dropdown to put in order, and grids still sort by the column a person picks. The whole list is saved at once, and is refused if someone added a value meanwhile. API (Admin): `PUT /api/lookups/order`, `PUT /api/item-groups/order`. Scenarios 297 and 298.

Built-in values are seeded at startup and cannot be removed or have their code changed (the app depends on them, for example the return methods FedExShipManager, Manual, Transferred); administrators can add, rename, reorder and deactivate the rest. Saves are validated against the active values.

Tests: `LookupsControllerTests`, `order.test.ts`, `ValidatorAndLookupConstantTests`, `LookupsPage.test.tsx`.
