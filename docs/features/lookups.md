# Lookups

Administration > Lookups. Dropdown values shared by all screens, in categories: State, Shipping Carrier, SIM Carrier, Return Method, Activity, Functional Group, Personnel Class, Staff Position, Staffing Category, Vehicle Color, Document Type.

Built-in values are seeded at startup and cannot be removed or have their code changed (the app depends on them, for example the return methods FedExShipManager, Manual, Transferred); administrators can add, rename, reorder and deactivate the rest. Saves are validated against the active values.

Tests: `LookupsControllerTests`, `ValidatorAndLookupConstantTests`, `LookupsPage.test.tsx`.
