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
- **Catalog** (global): `ItemGroup`, `Container`, `ItemType` (case or single item, prefix, name required for issue, default accessories that new items copy), `ItemTypeValidCase` (which case types hold which item types).
- **Places and parties**: `Location` (belongs to a DR, or national when `DisasterResponseId` is null, as the Logistics Fulfillment Center; parent location; open/closed dates), `Vendor` (internal when `DisasterResponseId` is null, external to one DR otherwise; `LocationId` is the place equipment sent to it is recorded against), `Staff`.
- **Equipment**: `InventoryItem` belongs to one DR, has a unique `ItemNumber` per DR, an optional `ParentCaseId`, a maintenance note (`ItemNote` keeps each problem, who fixed it and what was done), a sealed flag and the number of its seal (`CaseSeal` keeps every seal, written as items are saved) and its own dimensions (cases; copied from the item type when created), a `Status` (InStock, Issued, InTransit, ReturnedToVendor, Missing) and a `LocationId` that is set only while in stock.
- **Movement**: `Shipment` (from/to location) has `ShipmentCase` rows (**each with its own tracking number and carrier**) which have `ShipmentCaseItem` rows (received or not). `IssueRecord`, `VendorReturn`, `CountSession` and `CountLine` record the rest.
- **Operations**: `Hotel` (with `LodgingHotelId` when it was picked from Disaster Lodging Management, unique per DR), `Vehicle`, `SitRep` (its text in parts, and `FiguresJson`: the staff and equipment when it was filed, kept out of the audit log).

Foreign keys are Restrict except Shipment to cases to case items, count session to lines and item type to valid cases, so a DR with records cannot be deleted.

## Access control

Roles: Admin, FullAccess, Viewer, DrUser. Sign-in is Microsoft Entra ID or an emailed code. Policies and the screen lists per role are in `api/Dims.Api/Auth`; the web app hides what the API would refuse.

## API (phase 2)

Equipment endpoints live under `api/disaster-responses/{drId}/...` (`DrScopedController`: a DR the user may not reach is 404). Reads are open to every role; writes need `CanEditEquipment`.

| Route | What |
|---|---|
| `GET api/item-types` | The shared catalog |
| `.../locations` | List (the DR's plus the national center), create, update, delete |
| `.../vendors` | List (internal plus the DR's external ones), create, update; `api/vendors` lists every DR's |
| `.../inventory` | List with filters, `lookup?number=`, get, create, update, `move`, `retire`, `reactivate`, `{id}/history` (Admin, Logistics Fulfillment) |
| `.../counts` | List, get, start, `scan`, `complete` |
| `.../issues` | History, `gap`, issue, `return`, `{id}/document` (PDF) and `{id}/document/email` |
| `.../staff` | People equipment can be issued to: list, add |
| `.../issues/national` | Move issued equipment to national control (center staff) |
| `api/missing-stock`, `.../confirmations` | Record where missing stock was found; the DR confirms it |
| `api/vendor-returns`, `.../{vendorId}/return-to-dr` | Equipment sent to vendors; bring it back |
| `.../shipper-import` | `preview`, `mappings` |
| `api/overview` | The home dashboard across DRs and warehouses |
| `.../shipments/{id}/shipper-file`, `.../shipments/other-dr-destinations` | Export a shipper file; places on other DRs a case can be sent to |
| `.../sitreps/{id}/email`, `/pdf`, `.../sitreps/figures` | Send a situation report to the DR's addresses; print it; the staff and equipment it would be filed with now |
| `.../counts/{id}/review` | What finishing a count will change |
| `.../counts/sheet`, `api/count-sheets`, `api/count-sheets/places` | A count sheet PDF for a DR's location; for any location (Admin, Full Access, Logistics Fulfillment) |
| `api/item-groups`, `.../{id}/tile`, `.../sitreps/tiles` | Tile settings (Admin, `ItemGroupStockLevels`); a DR's SitRep tiles |
| `api/item-types/{id}/dashboard` | A type's dashboard color and restock level |
| `.../inventory/{id}/history`, `.../history/places`, `.../history/drs`, `.../history/maintenance`, `.../history/issues`, `.../inventory/{id}/notes` | An item's full record |
| `api/notifications` | In-app notices and marking them read |
| `.../reports/summary`, `.../reports/{key}/pdf` | The DR report with notes; any report as a PDF |
| `api/roles`, `api/me/screens` | View, Add, Edit and Delete by screen; screens off the user's menu |
| `api/settings/lodging`, `.../test`, `.../hotels/lodging` | Reading hotels by DR from Disaster Lodging Management (server to server, shared key) |
| `api/branding`, `api/branding/customization` | Logo, names, words and color |
| `api/case-options` | Whether cases have seals, and the colors and font of cases |
| `.../roster`, `.../hotels`, `.../vehicles`, `.../sitreps`, `.../reports` | Staffing screens and reports (not DR users or Logistics) |
| `.../shipments` | List, get, `by-tracking`, create (send cases or expected cases), `warehouse-cases` (center staff), `ship-date`, `cases/{id}/tracking`, `ship`, `cases/{id}/receive`, `packing-list`, cancel; `.../cases`: list, get, new box, `lookup`, `candidates`, `contents`; `item-types/{id}/cases`, `/size` and `/accessories` (Admin); `accessories` |

Queries must order the entity before projecting to a DTO that contains a correlated count; ordering the DTO does not translate to SQL (the in-memory tests do not show this, the SQL Server tests and e2e do).

## Built and not built

Phases 2 to 6 are built: inventory, locations, vendors and counts; shipping and receiving with the PWA, offline queue, camera scanning and shipper-file import; issue and return; vendors and returns to them; dashboards and reports; staff, hotels, vehicles and SitReps. Not built: a carrier API, staff qualifications, a transfer between two DRs, and migration of the legacy data.
