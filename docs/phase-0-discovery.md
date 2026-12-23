# Phase 0: discovery

What the legacy Access application does, read from the database itself (106 forms, 49 reports, 282 queries, 20 VBA modules, 52 tables). The exported VBA and queries are kept privately, the full object list is in [`discovery/object-inventory.md`](discovery/object-inventory.md), and the export can be repeated with [`tools/Export-AccessSource.ps1`](../tools/Export-AccessSource.ps1).

**Method and limits.** I read the VBA modules, form captions and record sources, and the reference data. I did not run the application or watch someone use it, so each workflow below is a reading of the code and needs a walkthrough with someone who uses the Access app to confirm. Items marked **Confirm** are assumptions the web app depends on.

## 1. The most important finding: one database per location

The Access app is installed per disaster response office (DRO). The switchboard has "Inventory at OTHER Locations", "Create Inventory Import File" and a **Transfer** routine that writes a file to a folder the user picks. The receiving office imports that file into its own DIMS. Equipment moves between locations by passing files between separate databases, and `ReLocated` records each move.

A central web app removes this: one database, locations are rows, a transfer is a shipment that changes an item's location when it is received. The import/export files stay only as a way to bring in outside data (see section 3).

**Confirm:** whether each DRO should see only its own inventory (row-level scoping by DR/location) or everything. The cloud prototype entities already scope by disaster response, which suggests the former.

## 2. Workflows found in the Access app

| Workflow | Access forms | What it does | Web app |
|---|---|---|---|
| Add inventory | Property Input, Property Input - TUBE, Vendor Entry | Add an item or a case (Comm Box). "Add Same" repeats the last item. Required fields by type. Types control the box-label mask, whether a name or telephone number is required, and whether an item can sit outside a case ("orphanable"). Acquisition: purchased, donated, loan, rental, each with its own dates and values. | Item/case CRUD with acquisition details; type rules enforced server-side |
| Issue / return | Property Issue, Property Issue dialogs (Issue, Return, Maintenance), Property Return | Look up an item, issue it to a named person at a location (name required for some types), record the maintenance issue, return all items issued to a person by member number or name. Writes `History`. | Issue/return wizard, history by item and by person |
| Relocate / transfer | Relocate Equipment, rtv_TransferDialog | Select items or whole cases, choose From/To location and a date, move them, write `ReLocated`, produce a transfer file and report. Selecting an item inside an unselected case removes it from that case. "Orphaned" items are tracked. | Shipment between locations; removing an item from a case is an explicit, logged action |
| Return to vendor | Return To Vendor, Return To Vendor with FSM, rtv_* dialogs | Choose cases that are fully marked out of stock, set a ship date, then ship by FedEx Ship Manager, FedEx Online, or return another way (box truck, delivered, vendor pickup, by site, transfer to another DRO, manual). Prints bills of lading and an inventory sheet. Status moves through "label pending" to a tracking number. | Vendor return shipment with the same methods and a tracking number (see section 3) |
| Inventory count | Inventory Count, Physical Inventory reports | Counts in stock, issued and at other locations; lists records missing return dates; count by vendor. `Physical Inventory` flag on each item. | Count sessions: scan a case, mark counted, list discrepancies |
| Import from shipper | IF_frmImportStart, mdlImportFile (DSMC Import, Add Import Wizard) | Reads a shipper's inventory file (versioned format, currently v3), maps each line through `IF_Items` (description to type and box-label mask), skips anything in `IF_DoNotImport`, and creates items. Logs to `EventLog`. | Import with mappings kept as data, a preview, and row errors |
| Staff and days off | StaffInput, Days Off, StaffAssignment, StaffQualification, StaffTraining, StaffEvaluation, OutprocessSoon, WhoIsIn | Personnel on the DRO, assignments, qualifications, training tasks, days off, outprocessing check sheet, hotel and vehicle assignment. | Phase 6, if kept |
| Situation report | SitRepEntry-* (equipment, staff, supported users, narratives for AR, CS, SA) | Counts equipment and staff per site and writes narratives; reports for the DOCC. | Phase 6, if kept |
| DR information | DR Entry Form, DR Information Form, Location dialogs | The disaster response (number, name, dates, addresses, fax) and the locations under it, including DST contacts. | Phase 1 (disaster responses and locations) |
| Lists | Lists - Types / Vendors / Positions / Functions / Locations | Maintain reference data. | Admin screens |

## 3. Integrations

- **FedEx Ship Manager (FSM).** `mdlFedEx Integration (FXI)` drives the desktop FedEx Ship Manager application: it reads its registration and configuration XML, starts the application, copies addresses to and from FSM's own Access database (`FedEx Ship Manager Data.mdb`), and brings tracking numbers back ("# from Ship Manager"). Settings are stored in `fxi_Properties` (sender contact and account, third-party account, notification emails). This cannot run in a browser. **Decision needed:** replace with the FedEx Ship API (label creation and tracking in the web app), or keep it manual (type the tracking number). The Azure plan assumes the API option can be added later; phase 3 starts with manual tracking numbers.
- **Shipper import file.** The DSMC/RMC inventory file feeds `IF_Items` and `IF_DoNotImport`. The cloud prototype has an equivalent (ImportFileDefinition, ImportedFile). The mappings (504 items, 81 exclusions, 59 Pelican models) should seed the new import definitions.
- **Email.** Notification addresses in `fxi_Properties` (sender, recipient, two others) become application settings and use the same SMTP and sign-in email infrastructure as Lodging Ops.
- **Printing.** 49 reports, many of them forms to print (bills of lading, 4611C forms, labels, fax cover sheet). In the web app these become printable pages or PDFs.

## 4. Reports to replace

Grouped from the 49 Access reports.

| Group | Access reports | Plan |
|---|---|---|
| Inventory | In Inventory, In Stock Report, Inventory Sheet, Location Inventory, Daily Inventory Activity, Physical Inventory, Physical Inventory - by Type, Type List | Inventory grid with saved filters and export; physical inventory as a count report |
| Cases | Case Listing, Case Listing by DST Activity, Case Delivery, Equipment Delivery | Case contents report; delivery/packing list from a shipment |
| History | History By Item, History By Individual, Issued - by Individual, Issued - by Location, Relocated Report | History views on the item and person screens, plus exportable reports |
| Vendors and returns | Returned To Vendor, Returned To Vendor - FedEx Online, Return Label Request, Vendor List | Vendor return report and labels |
| Forms | 4611C$, 4611C Blanks, FAX Cover Sheet | Printable templates. **Confirm** which are still used |
| Staff | DST Staff List, Phone List, Day Off Schedule, Hotel List, Vehicle List, Qualifications, Training Record, Work History, Work Locations, COB Hit List, Cellphone Users List, Outprocessing Check Sheet | Phase 6 |
| Situation report | SitRep reports and the DOCC variants | Phase 6 |
| Lists | Location List | Admin export |

## 5. Reference data to carry over

| Data | Rows | Notes |
|---|---|---|
| Type | 182 | Box label mask, data format, flags (case, name required, telephone, orphanable), dimensions and weight, DST activity (CM, CO, NT, CS) and container (Pelican 1520/1550/1600/1620, tube) |
| IF_Items / IF_DoNotImport / IF_PelicanModels | 504 / 81 / 59 | Seed the import mapping |
| Chapters / ChapterRegions / State | 236 / 52 / 58 | Chapter reference |
| Carriers | 7 | Phone carriers (AT&T, Sprint, Verizon, Iridium, BGAN, VerizonVOIP, no SIM). These are SIM carriers, not shipping carriers: the web app needs a separate shipping carrier list |
| Function / Position / Credentials / SpecialtyTracks / TrainingTasks | 56 / 15 / 21 / 11 / 60 | Staff phase |
| VehicleMakes / VehicleModels / LogColors / LogFuels | 129 / 391 / 32 / 5 | Fleet phase |

The transactional tables are empty in this template. A populated database is available (section 9).

## 6. Decisions

Settled on 2026-12-18 unless marked **Confirm**.

| Question | Decision |
|---|---|
| Scope | Everything in section 2: inventory and cases, ship/receive, relocate, issue/return, return to vendor, counts, **and staffing, vehicles, hotels and situation reports** |
| Tracking numbers | Per case. Manual entry first; carrier API later |
| Stack | The Lodging Ops stack (.NET API, EF Core, SQL Server, React + Fluent UI, Azure, Bicep + Terraform) in this repository, with the Lodging Ops standards pulled in as skills (see `CLAUDE.md`) |
| Sign-in | Entra ID or an emailed code, set per user, as in Lodging Ops |
| Devices | iPhone and Android, as an installable PWA |
| Offline | Required. Scans and actions queue on the device and sync later; conflicts are flagged, not overwritten |
| Schema source | The empty legacy `.accdb`. Populated databases in the same folder are for data checks and migration trials |
| Data scoping | **Confirm** whether each DRO sees only its own DR's inventory. Each Access database holds one DR (see section 9), which supports scoping by DR and location |
| Barcodes | Item and case numbers follow the type's box-label mask (for example `AUB-nnnn`); scanning matches the exact item number |

## 7. Gaps and risks

- **The Access forms hold business rules in VBA and in form events** (required fields by type, name required when issuing, case validation before return to vendor). The modules are exported; the rules inside the 106 forms still need to be read feature by feature as each phase starts.
- **Per-DRO databases mean duplicate item numbers are possible** across offices. A central load needs a uniqueness check and a rule for conflicts. **Confirm** whether item numbers are unique across the whole organization.
- **History is text based** (initials, names, DSHR number), so linking old history to staff records needs matching and some manual cleanup.
- **FedEx Ship Manager** is end-of-life software on the desktop; the integration is the highest-value and highest-risk piece to replace.
- **The `4611C` forms and the fax cover sheet** may be obsolete; confirm before building.

## 9. A populated database: DR 466-22

The DR 466-22 "Left Behind" database (version v14.945CY22KY, one Disaster Response) is a real database in the same OneDrive folder. Only counts are recorded here; it holds staff names and phone numbers, so it is not copied into the repository.

| Table | Rows | Table | Rows |
|---|---|---|---|
| Inventory | 655 | Personnel | 20 |
| History (issue/return) | 911 | StaffAssignments / StaffQualifications | 5 / 9 |
| Returned To Vendor | 148 | Vehicles | 17 |
| Location | 39 | Hotels | 9 |
| Vendor | 9 | SitRep (narrative, equipment, staff, users) | 1 / 1 / 1 / 5 |
| EventLog | 490 | Type | 184 |

What it shows:

- **One Disaster Response per database.** `DR Information` has a single row, so the central web app's DR scoping matches how the data is organized today.
- **Most equipment has been returned.** Of 655 items, 600 are marked returned to vendor, 12 are in stock and 43 are out of stock and not returned (issued or missing). Dates in stock run 12/13/2021 to 1/26/2022.
- **The acquisition flags are unused here.** No item is marked purchased, donated, loan or rental, so the separate acquisition records can start optional.
- **Item numbers are unique within the database** (no duplicates in `Reference Number`). Uniqueness across several DR databases still needs checking when more than one is loaded.
- **Types drift between versions** (184 types here, 182 in the template), so the migration maps types by code and reports unknown ones.

Next, load this database into a scratch SQL Server with the new schema as the first migration trial, and check issue history against staff.

## 8. Next steps

1. Walk through Property Input, Issue/Return, Relocate and Return To Vendor with someone who uses the Access app and correct section 2.
2. Run a migration trial from the DR 466-22 database; get more populated databases from other DRs to test cross-DR item numbers.
3. Confirm the decisions marked above, then start phase 1 (foundation) with the infrastructure in [deployment](deployment.md).
