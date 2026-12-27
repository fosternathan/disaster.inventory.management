# Architecture

Same shape as Lodging Ops.

```
api/  Dims.slnx
  Dims.Domain          entities, enums, catalog and lookup defaults (no dependencies)
  Dims.Application     DTOs, validators, abstractions (IApplicationDbContext, IDrAccessScope)
  Dims.Infrastructure  EF Core (SQL Server), configurations, migrations, seeders, services
  Dims.Api             controllers, auth, startup
  Dims.Tests           unit and controller tests (in-memory)
  Dims.Tests.SqlServer migrations and constraints on real SQL Server (Testcontainers)
web/  React 19, Fluent UI v9, TanStack Query and Table, Vite, Vitest, Playwright
infra/ Bicep (Azure) and Terraform (Entra app registrations)
```

## Data model (built, phase 1)

All entities are audited (created/modified by and when; field-level audit log) and optimistic concurrency uses a row version on records that people edit.

- **Scope**: `DisasterResponse` (number like `466-22`, status, dates, addresses) and `DisasterResponseUser` (who a `DrUser` may reach). `IDrAccessScope` limits every DR-owned query; an unassigned DR returns 404.
- **Catalog** (global): `ItemGroup`, `Container`, `ItemType` (case or single item, prefix, name required for issue), `ItemTypeValidCase` (which case types hold which item types).
- **Places and parties**: `Location` (belongs to a DR, or national when `DisasterResponseId` is null, as the Logistics Fulfillment Center; parent location; open/closed dates), `Vendor`, `Staff`.
- **Equipment**: `InventoryItem` belongs to one DR, has a unique `ItemNumber` per DR, an optional `ParentCaseId`, a maintenance note, a sealed flag (cases), a `Status` (InStock, Issued, InTransit, ReturnedToVendor, Missing) and a `LocationId` that is set only while in stock.
- **Movement**: `Shipment` (from/to location) has `ShipmentCase` rows (**each with its own tracking number and carrier**) which have `ShipmentCaseItem` rows (received or not). `IssueRecord`, `VendorReturn`, `CountSession` and `CountLine` record the rest.
- **Operations**: `Hotel`, `Vehicle`, `SitRep`.

Foreign keys are Restrict except Shipment to cases to case items, count session to lines and item type to valid cases, so a DR with records cannot be deleted.

## Access control

Roles: Admin, FullAccess, Viewer, DrUser. Sign-in is Microsoft Entra ID or an emailed code. Policies and the screen lists per role are in `api/Dims.Api/Auth`; the web app hides what the API would refuse.

## API (phase 2)

Equipment endpoints live under `api/disaster-responses/{drId}/...` (`DrScopedController`: a DR the user may not reach is 404). Reads are open to every role; writes need `CanEditEquipment`.

| Route | What |
|---|---|
| `GET api/item-types` | The shared catalog |
| `.../locations` | List (the DR's plus the national center), create, update, delete |
| `.../vendors` | List (national plus the DR's), create, update |
| `.../inventory` | List with filters, `lookup?number=`, get, create, update, `move`, `retire`, `reactivate`, `{id}/history` (Admin, Logistics Fulfillment) |
| `.../counts` | List, get, start, `scan`, `complete` |
| `.../issues` | History, `gap`, issue, `return`, `{id}/document` (PDF) and `{id}/document/email` |
| `.../staff` | People equipment can be issued to: list, add |
| `.../shipments` | List, get, `by-tracking`, create (send cases or expected cases), `warehouse-cases` (center staff), `ship-date`, `cases/{id}/tracking`, `ship`, `cases/{id}/receive`, `packing-list`, cancel; `.../cases`: list, get, new box, `lookup`, `candidates`, `contents`; `item-types/{id}/cases` and `/size` (Admin); `accessories` |

Queries must order the entity before projecting to a DTO that contains a correlated count; ordering the DTO does not translate to SQL (the in-memory tests do not show this, the SQL Server tests and e2e do).

## Planned (see the plan)

Built: phase 2 inventory, locations, vendors, counts; phase 3 shipping and receiving, the PWA, offline queue and camera scanning (the shipper-file import is not); phase 4 issue and return and vendor returns. Planned: phase 5 dashboards and reports; phase 6 staff, vehicles, hotels, SitReps.
