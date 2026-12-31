# Test scenarios

Every scenario the app has to handle, the sample data that represents it, and the test that proves it. The sample data is **test only**: it is loaded by `DatabaseSeeder.SeedAsync` ("Reset to test data", `dotnet run -- seed`, or automatically in the Test environment when `Database:SeedSampleData` is true) and is never loaded in production. Names such as `E547-0001` are constants in `api/Dims.Infrastructure/Persistence/SeedScenarios.cs`, so a test, a doc and a screen all point at the same record.

All people, phone numbers and item numbers are made up. Only reference data (item groups, containers, item types, valid cases, lookup values) came from the cloud prototype seed scripts; see [seed-data.md](seed-data.md).

A new feature adds its scenarios here **and** to the seed, in the same change, with a test per row.

## Disaster Responses used by the scenarios

| DR | Status | Purpose |
|---|---|---|
| `466-22` Tornado | Open | The full equipment lifecycle. The sample DR user (`dr.user@example.org`) is assigned only to this one, and so is the sample Full Access user (which matters only while that role is DR only). The sample Logistics Fulfillment user (`logistics@example.org`) sees every DR. |
| `512-27` Wildfire | Open | Minimal equipment; proves the same item number can exist in two DRs, receives a transferred item, has hotel, vehicle and SitRep. Nobody is assigned. |
| `301-26` Flood | Closed | Finished history: everything issued, returned and sent back to the vendor. |
| `991-27`, `992-27`... | Open | Training DRs (see scenario 18). |

## Scenarios

| # | Scenario | Sample data (tornado DR unless noted) | API test (`ScenarioSeedTests`) | Screen (phase) |
|---|---|---|---|---|
| 0 | The catalog comes from the cloud prototype and re-seeding adds nothing | 15 item groups, 23 containers, 150 item types, 40 valid cases, extra lookup values | `The_catalog_comes_from_the_cloud_prototype...`, `Seeding_the_catalog_again_adds_nothing` | Item types (2) |
| 1 | Loose items in stock: with a serial number, with only an asset number, retired | `E547-0001`, `E547-0002`, `E547-0009` | `Scenario_1_...` | Inventory (2) |
| 2 | A case holds items; issued items leave the case | Case `VZN-0001` with 7 phones left, `VZN-0101..0103` issued | `Scenario_2_...` | Inventory (2) |
| 3 | Issue to staff, return later | 3 open issue records; `E547-0004` issued then returned | `Scenario_3_...` | Issue and return (4) |
| 4 | Shipment received complete, tracked per case | LFC to HQ, cases `E547-C01` (`794600000011`) and `AIHS-C01` (`794600000012`) | `Scenario_4_...` | Shipping and receiving (3, built) |
| 5 | Shipment partly received | `GALT-C01` on the shelf; `CPK-C01` (`794600000022`) still in transit | `Scenario_5_...` | Shipping and receiving (3, built) |
| 6 | Received with a discrepancy | `VZH5-C01` arrived with 4 of 5 hotspots; `VHS-0005` is Missing, with a receiving note | `Scenario_6_...` | Shipping and receiving (3, built) |
| 7 | Return shipment DR to LFC in transit | `E548-C01`, UPS `1Z999AA10123456784` | `Scenario_7_...` | Shipping and receiving (3, built) |
| 8 | Vendor returns by each method | `OKI-0001` FedEx Ship Manager, `OKI-0002` Manual, `OKI-0003` Transferred | `Scenario_8_...` | Vendor returns (history only) |
| 8b | Transferred item arrives in another DR under the same number | `OKI-0003` in the wildfire DR, "Transfer from DR 466-22" | `Scenario_8b_...` | Vendor returns (history only) |
| 9 | Counts: found, not found, unexpected, and an unfinished count | Completed count (3 found, 1 not found so Missing, 2 unexpected) and an open one | `Scenario_9_...` | Counts (2) |
| 10 | Staff, including someone who has left | Four active staff and `jordan.ellis@example.org` departed | `Scenario_10_...` | Staff (6) |
| 11 | Locations: parent and child, storage spot (not a site), closed site, national center | `DROHQ` > `SHELTER`, `CLOSET`, `OLDSITE` closed, `LFC` with no DR | `Scenario_11_...` | Locations (2) |
| 12 | Item numbers are unique within a DR, not across DRs | `E547-0001` in the tornado and wildfire DRs | `Scenario_12_...`, SQL Server `The_database_refuses_a_duplicate...` | Inventory (2) |
| 13 | A closed DR keeps its history | Flood DR | `Scenario_13_...` | Disaster Responses (1) |
| 14 | Hotels, vehicles and SitReps | Two hotels, an organization van with a gas card and a rental car, three SitReps | `Scenario_14_...` | Hotels, vehicles, SitReps (6) |
| 15 | A DR user sees only the DRs they are assigned to; others return 404 | Sample DR user and `466-22` | `DisasterResponsesControllerTests`; e2e `a DR user only reaches...` | Disaster Responses (1) |
| 16 | A DR that holds records cannot be deleted | Tornado DR | `DisasterResponsesControllerTests`; SQL Server `A_disaster_response_with_records...`; e2e `...cannot be deleted` | Disaster Responses (1) |
| 17 | An administrator adds a DR; a duplicate number is refused (409); a stale edit is refused (409) | e2e adds `888-26` | `DisasterResponsesControllerTests`, `RowVersionTests`; e2e `an administrator can add...` | Disaster Responses (1) |
| 18 | Training: empty numbered DRs for trainees | `99{n}-{fiscal year}` named "Training Disaster Response {n}", each with only a headquarters | `Training_data_is_the_same_scenario...`; SQL Server `The_training_data_loads...` | Test and Training Data (1) |
| 19 | Sample data is consistent: status matches location, issues match status, case children share the case's DR | every item | `Every_item_is_in_exactly_the_state_its_status_says` | n/a |
| 20 | Resetting replaces the sample data without duplicating it | n/a | `Reseeding_replaces...`, SQL Server `The_sample_data_loads...` | Test and Training Data (1) |

## Phase 2 scenarios (inventory, locations, vendors, counts)

Tests are in `EquipmentControllerTests` (API), `equipmentPages.test.tsx` (screens), `SqlServerTests` and `e2e/equipment.spec.ts` (real SQL Server).

| # | Scenario | Test |
|---|---|---|
| 21 | The catalog lists every type with its group, container and valid cases | `Scenario_21_...` |
| 22 | Locations list the DR's own plus the national center, with item counts | `Scenario_22_...` |
| 23 | A location code is unique in the DR (case-insensitive); a parent cannot loop | `Scenario_23_...` |
| 24 | A location holding equipment cannot be closed or deleted; an unused one can; the national center cannot be edited from a DR | `Scenario_24_...`, `An_unused_location...` |
| 25 | Vendors: the internal ones plus the DR's own; a DR user edits only the DR's own; a code is not repeated in a DR's list | `Scenario_25_...` |
| 26 | Inventory filters by status, location, type, text and retired | `Scenario_26_...`; e2e `inventory filters...` |
| 27 | A case lists its children and counts them | `Scenario_27_...` |
| 28 | Lookup by item, serial or asset number (what a scanner reads) | `Scenario_28_...` |
| 29 | A DR user works only in assigned DRs; a viewer reads every DR but cannot write; every write action needs `CanEditEquipment` | `Scenario_29_...`; e2e `a DR user reaches...` |
| 30 | A new loose item is in stock at its location and takes its type's description | `Scenario_30_...` |
| 31 | Item numbers are unique within a DR only; a location from another DR is refused | `Scenario_31_...`; e2e `the same item number...` |
| 32 | Packing into a case takes the case's location, checks the type's valid-case list, and refuses a case inside a case | `Scenario_32_...` |
| 33 | Unpacking keeps the location; a non-case cannot hold items | `Scenario_33_...` |
| 34 | An issued or in-transit item cannot be repacked, moved or retired | `Scenario_34_...` |
| 35 | Moving a case moves its contents; a packed item cannot move alone; a closed location is refused | `Scenario_35_...` |
| 36 | Retire and reactivate; a case that holds items cannot retire | `Scenario_36_...` |
| 37 | A count finds items on the shelf and flags unknown and misplaced numbers | `Scenario_37_...` |
| 38 | Scanning the same number twice adds one line (safe to replay offline) | `Scenario_38_...` |
| 39 | Completing a count marks unscanned items Missing and takes them off the shelf | `Scenario_39_...`; e2e `a count marks...` |
| 40 | A finished count refuses scans and a second completion; one open count per location | `Scenario_40_...` |
| 41 | Counts are scoped to the DR | `Scenario_41_...` |
| 42 | The queries translate to SQL and a count runs end to end | `The_equipment_endpoints_translate_to_SQL...` |
| 43 | The shipment list shows status, direction and tracking numbers; filters by status and tracking or case number | `ShipmentControllerTests.Scenario_43_...`; e2e `the shipment list...` |
| 44 | A scanned tracking number opens its case; unknown and other-DR numbers find nothing | `Scenario_44_...` |
| 45 | Sending a case out needs its contents checked (tracking can come later), then puts the case and its contents in transit (shipping twice is harmless) | `Scenario_45_...`; e2e `a case in stock ships...` |
| 46 | A draft can be cancelled, a shipped shipment cannot | `Scenario_46_...` |
| 47 | Receiving puts the case and ticked items in stock at the destination | `Scenario_47_...` |
| 48 | An item that did not arrive becomes Missing and the case keeps a note | `Scenario_48_...`; e2e `an expected case is received...`, screen test |
| 49 | Receiving is idempotent; items from another case and unshipped cases are refused | `Scenario_49_...`; e2e (replay) |
| 50 | A return to the LFC lands the cases at the national center | `Scenario_50_...` |
| 51 | Expected cases from the LFC arrive in transit with their contents and can then be received | `Scenario_51_...` |
| 52 | A shipment is refused when the rules are broken (same place, closed site, not a case, not in stock, already shipping, duplicate numbers, duplicate tracking) | `Scenario_52_...` |
| 53 | A DR user ships in assigned DRs only; a viewer reads but cannot write; every write needs `CanEditEquipment` | `Scenario_53_...`; e2e `a DR user ships...` |
| 54 | The shipment queries translate to SQL and a case ships and is received end to end | `The_shipment_endpoints_translate_to_SQL...` |
| 55 | A receiver scans the tracking number on the screen and receives the case with an item left out | e2e `a receiver scans...`; `ShippingPage.test.tsx` |
| 56 | Tracking-number scans: a label's extra digits (USPS 420 + ZIP, long FedEx) are tried down to the tracking number | `trackingCandidates.test.ts`, `shipping.api.test.ts` |
| 57 | Offline: a shipment on its way is saved on the device and a tracking number is found with no network | `offlineStore.test.ts`, `shipping.api.test.ts` |
| 58 | Offline: a receipt is queued, shows as waiting, and replaces an unsent one for the same case | `offlineStore.test.ts`, `ShippingPage.test.tsx` |
| 59 | Sync: oldest first; stops on no network, server error or expired sign-in; a refused receipt becomes a conflict with its reason; never two runs at once | `offlineStore.test.ts`, `OfflineStatus.test.tsx` |
| 60 | Camera: asks for the back camera, reports the first barcode, releases the camera, explains a blocked or broken camera | `BarcodeScanner.test.tsx` |
| 61 | A receipt taken with the network off is sent when it returns and the case ends up received | e2e `a receipt taken offline...` |
| 62 | A DR user cannot receive a shipment going to the Logistics Fulfillment Center (403, case stays unreceived) | `ReceivingByRoleTests`, `ShippingPage.test.tsx` |
| 63 | Logistics Fulfillment staff receive a shipment going to the center | `ReceivingByRoleTests` |
| 64 | Logistics Fulfillment staff cannot receive at a DR location | `ReceivingByRoleTests` |
| 65 | A DR user still receives at their own DR location; Admin and Full Access receive at either | `ReceivingByRoleTests` |
| 66 | Each shipment says whether the signed-in role can receive it (`canReceive`), and the screen hides Receive and says why | `ReceivingByRoleTests`, `ShippingPage.test.tsx` |
| 67 | Logistics Fulfillment staff see every DR unassigned, get the equipment screens only, and are a seeded role with a sample user | `ReceivingByRoleTests`, `AppRoutes.test.tsx`, `RolesControllerTests` |
| 68 | Header logo: an admin uploads a PNG, JPEG or WebP, replaces it or goes back to the default; SVG, wrong types and over 256 KB are refused; the audit log never holds the image | `BrandingControllerTests`, `HeaderLogoCard.test.tsx` |
| 69 | An Admin acting as a DR user reaches every DR without being assigned; a real DR user is still limited to assigned DRs | `AdminActingAsDrUserTests` |
| 70 | A DR user can edit, retire and bring back the DR's own items at its locations | `InventoryWarehouseAccessTests` |
| 71 | A DR user cannot edit, retire or bring back an item in a warehouse (403) | `InventoryWarehouseAccessTests`, `equipmentPages.test.tsx` |
| 72 | Logistics Fulfillment staff, Full Access and Admin can change items in a warehouse; everyone who reaches the DR can view inventory | `InventoryWarehouseAccessTests` |
| 73 | Only Admins and Logistics Fulfillment have warehouse access | `WarehouseAccessTests` |
| 74 | An Admin switches warehouse access off and on for the Logistics role; no other role can have it | `WarehouseAccessTests`, `RolesManager.test.tsx` |
| 75 | Logistics manages the warehouse only while the role has it switched on; it never deletes a national location | `WarehouseAccessTests`, `equipmentPages.test.tsx` |
| 76 | The locations grid shows each location's DR; an Admin can list every DR's locations; others cannot | `WarehouseAccessTests`, `equipmentPages.test.tsx` |
| 77 | An Admin edits and deletes the warehouse and other DRs' locations; other roles cannot | `WarehouseAccessTests`, `EquipmentControllerTests`, `equipmentPages.test.tsx` |
| 78 | Without the Inventory permission a DR user can view but not add, edit, move or retire items (403) | `DrPermissionsTests`, `equipmentPages.test.tsx` |
| 79 | Shipping and Receiving are separate permissions | `DrPermissionsTests` |
| 80 | The DR Lead has every permission; other roles are not limited by the flags | `DrPermissionsTests` |
| 81 | The DR Lead adds and removes users and sets permissions on their own DR only | `DrPermissionsTests`, `DisasterResponseUsersPanel.test.tsx` |
| 82 | A non-Lead cannot manage users; a Lead cannot remove their own lead; an Admin can replace the Lead | `DrPermissionsTests` |
| 83 | The All DRs inventory lists every DR for Admin, Logistics and Viewer | `AllDrsTests` |
| 84 | A DR user sees only their own DRs in the All DRs lists | `AllDrsTests` |
| 85 | All DRs shipments carry their DR and filter by status; All DRs inventory filters by text | `AllDrsTests` |
| 86 | The location details set a national location and the warehouse mark; a DR's own location cannot be a warehouse; only warehouse access sets either | `WarehouseAccessTests`, `equipmentPages.test.tsx` |
| 87 | Issuing a case issues its contents, and orphanable items leave the case | `IssueControllerTests` |
| 88 | Anything issued leaves its case, opens it, and comes back loose | `IssueControllerTests` |
| 89 | A type that needs a name cannot be issued to a function alone | `IssueControllerTests`, `IssueReturnPage.test.tsx` |
| 90 | Only items in stock can be issued; if one cannot, nothing is issued | `IssueControllerTests` |
| 91 | Returning twice changes nothing; return comments are kept | `IssueControllerTests` |
| 92 | A replayed issue does not issue twice | `IssueControllerTests`, `e2e/issue.spec.ts` |
| 93 | Another DR's items, people and records cannot be seen or used | `IssueControllerTests` |
| 94 | Without the Issuing permission a DR user can view but not issue, return or add people | `IssueControllerTests`, `IssueReturnPage.test.tsx` |
| 95 | A DR user cannot issue out of a warehouse | `IssueControllerTests` |
| 96 | A person is added once per member number; departed staff are not offered | `IssueControllerTests` |
| 97 | Issue and return work on the screen at phone, tablet and desktop widths, and offline with a queue | `e2e/issue.spec.ts`, `IssueReturnPage.test.tsx`, `OfflineStatus.test.tsx` |
| 98 | Group, activity and position must go together (e.g. Technology, Communications, Service Associate) and are kept on the record | `IssueControllerTests`, `OfflineStatus.test.tsx` |
| 99 | Each number entered is looked up: already assigned (who, where, when), in transit or unknown shows a message; a free item is confirmed | `IssueReturnPage.test.tsx`, `e2e/issue.spec.ts` |
| 100 | Choosing a person fills in group, activity and position; activity and position offer only what fits the group | `IssueReturnPage.test.tsx` |
| 101 | The issue document lists everything issued together with no form number or revision, downloads as a PDF and is emailed to the person's address, also after an offline issue | `IssueControllerTests`, `IssueReturnPage.test.tsx`, `OfflineStatus.test.tsx`, `e2e/issue.spec.ts` |
| 103 | Accessories are defined on the inventory item, ticked per item when issuing, and kept on the record and document | `EquipmentControllerTests`, `IssueControllerTests`, `IssueReturnPage.test.tsx`, `e2e/issue.spec.ts` |
| 104 | Shipping needs each case's contents confirmed; an item not in the case is unpacked and stays in stock | `ShipmentControllerTests`, `ShippingPage.test.tsx`, `e2e/shipping.spec.ts` |
| 105 | The actual ship date is recorded at shipping and can be corrected | `ShipmentControllerTests`, `ShippingPage.test.tsx` |
| 106 | The center sends from its stock; the DR sees it inbound and the equipment becomes the DR's when it ships | `ShipmentControllerTests`, `ShippingPage.test.tsx`, `e2e/shipping.spec.ts` |
| 107 | A DR user cannot list or send the center's stock, or change a shipment it is packing | `ShipmentControllerTests`, `ShippingPage.test.tsx`, `e2e/shipping.spec.ts` |
| 122 | A scanned case number shows what is in it and whether it is sealed (`LFC-C01`) | `CaseControllerTests`, `CaseDialog.test.tsx` |
| 123 | Opening a case marks what is not there Missing and breaks the seal | `CaseControllerTests`, `CaseDialog.test.tsx`, `e2e/shipping.spec.ts` |
| 124 | Packing needs every item scanned or removed, takes a scanned extra, and an unbroken seal only needs confirming | `CaseControllerTests`, `wizards.test.tsx`, `e2e/shipping.spec.ts` |
| 125 | A case takes only stock on its own shelf (or a missing item) and never another case | `CaseControllerTests` |
| 126 | A DR user sees no other DR's cases and no warehouse case | `CaseControllerTests` |
| 127 | The list from a DR shows maintenance issues (`RTV-0001`); the one from the warehouse is an inventory list; a tracking number can be added later | `CaseControllerTests`, `wizards.test.tsx`, `e2e/shipping.spec.ts` |
| 128 | Receiving scans boxes and receives them whole, offline too | `wizards.test.tsx`, `ShippingPage.test.tsx`, `e2e/shipping.spec.ts` |
| 129 | A grid row with cases on the way has a Receive button that lists them; finished shipments and people who cannot receive have none | `wizards.test.tsx`, `ShippingPage.test.tsx`, `e2e/shipping.spec.ts` |
| 130 | A new box takes the next number (`BOX-0001` is seeded with mixed items) and holds anything | `CaseControllerTests`, `wizards.test.tsx`, `e2e/shipping.spec.ts` |
| 131 | An item goes only in the cases its type allows; an admin changes that and the defaults do not come back | `CaseControllerTests`, `caseContents.test.tsx`, `e2e/shipping.spec.ts` |
| 132 | A new accessory joins the shared list once; a removed one is not re-added | `CaseControllerTests`, `e2e/shipping.spec.ts` |
| 133 | Items in a case appear under it in the inventory list and can be hidden | `caseContents.test.tsx`, `e2e/shipping.spec.ts` |
| 134 | Sheet labels can start part way down a used sheet | `LabelPrintDialog.test.tsx` |
| 135 | A case in a case ships and arrives with everything inside, and cannot be sent on its own (`VZN-C90` in `BOX-0001` is seeded) | `CaseControllerTests`, `wizards.test.tsx`, `e2e/shipping.spec.ts` |
| 136 | What is deep inside moves, goes missing, is found and is issued with the outer case | `CaseControllerTests` |
| 137 | Sizes are checked, show which cases are big enough, and suggest what to pack | `CaseControllerTests`, `caseContents.test.tsx`, `wizards.test.tsx`, `e2e/shipping.spec.ts` |
| 138 | A case is opened from its Inventory row or by scanning it, only by those who may see it | `CaseControllerTests`, `equipmentPages.test.tsx`, `CaseDialog.test.tsx`, `e2e/shipping.spec.ts` |
| 139 | Opening a case needs each item scanned, takes them out, and marks the rest Missing | `CaseControllerTests`, `CaseDialog.test.tsx`, `e2e/shipping.spec.ts` |
| 140 | A packed item is issued only after its case is opened | `CaseControllerTests`, `issue.spec.ts` |
| 141 | An emptied case still moves and ships | `CaseControllerTests`, `issue.spec.ts` |
| 142 | A DR user cannot edit or retire national equipment, but reads its history | `CaseControllerTests`, `equipmentPages.test.tsx`, `issue.spec.ts` |
| 143 | Enter or Tab takes the typed match in a dropdown | `Dropdown.test.tsx` |
| 144 | Only the sending side changes a ship date | `ShipmentControllerTests`, `shipping.spec.ts` |
| 145 | A cardboard box has no unbroken-seal option | `wizards.test.tsx`, `shipping.spec.ts` |
| 146 | Case types have a size and a capacity; packing fewer asks first; an empty case is not sealed or shipped | `CaseControllerTests`, `wizards.test.tsx`, `shipping.spec.ts` |
| 147 | Missing stock emails the center and leaves the DR's inventory | `MissingStockTests`, `missing.spec.ts` |
| 148 | An item found on another DR joins it, and the DR Lead is told | `MissingStockTests`, `missing.test.tsx`, `missing.spec.ts` |
| 149 | An item that is not at the site goes back to missing | `MissingStockTests`, `missing.test.tsx` |
| 150 | A confirmed item stays, and another DR cannot answer for it | `MissingStockTests`, `missing.spec.ts` |
| 151 | Queued email is sent once, and a failing one is given up on | `MissingStockTests` |
| 152 | Equipment is issued at the warehouse, listed there and returned there | `NationalControlTests`, `issue.spec.ts` |
| 153 | Issued equipment moves to national control and leaves the DR's inventory | `NationalControlTests`, `IssueReturnPage.test.tsx`, `issue.spec.ts` |
| 154 | An Admin creates a DR user while adding them to a DR; a DR Lead cannot create accounts | `DrNewUserTests`, `DisasterResponseUsersPanel.test.tsx`, `disaster-responses.spec.ts` |
| 155 | A DR ships only to internal vendors and its own external ones, and only while they are active and can be sent to | `VendorListTests`, `vendors.spec.ts` |
| 156 | What is shipped to a vendor leaves the DR's inventory | `VendorListTests`, `vendors.spec.ts` |
| 157 | Only the center brings equipment back into a DR | `VendorListTests`, `vendors.test.tsx`, `vendors.spec.ts` |
| 158 | A GAP assignment carries a hotel and a vehicle until the person leaves | `StaffingTests`, `staffing.test.tsx`, `staffing.spec.ts` |
| 159 | Another DR's hotel is refused; deleting a hotel clears it from staff | `StaffingTests`, `staffing.test.tsx` |
| 160 | A situation report is written, changed and listed newest first | `StaffingTests`, `staffing.test.tsx`, `staffing.spec.ts` |
| 161 | DR users and Logistics have no staffing screens | `StaffingTests`, `staffing.spec.ts` |
| 162 | The dashboard counts the DR's own inventory | `ReportTests`, `reports.test.tsx`, `reports.spec.ts` |
| 163 | Every report has rows that match its columns | `ReportTests`, `reports.spec.ts` |
| 164 | Reports are closed to DR users and Logistics | `ReportTests`, `reports.spec.ts` |
| 165 | A shipper file becomes the cases to expect; left out lines are counted | `ShipperImportTests`, `shipperImport.test.tsx`, `import.spec.ts` |
| 166 | Unknown descriptions and bad lines are reported; the center says what they are | `ShipperImportTests`, `shipperImport.test.tsx` |
| 167 | A number already in the DR is reported; another DR's import is hidden | `ShipperImportTests` |
| 168 | A DR has an email address; a bad one is refused | `DrStaffTests`, `DisasterResponseFormDialog.test.tsx`, `disaster-responses.spec.ts` |
| 169 | Adding a user to a DR adds them to its staff, once | `DrStaffTests`, `disaster-responses.spec.ts` |
| 170 | Only an Admin gives a staff person sign-in access | `DrStaffTests`, `staffing.test.tsx`, `disaster-responses.spec.ts` |
| 171 | Group, Activity and Position cascade on the staff form; a mismatch is refused | `DrStaffTests`, `staffing.test.tsx`, `staffing.spec.ts` |
| 172 | The long edit screens keep their buttons on screen | `home.spec.ts` |
| 173 | Home: an Admin and the center see every open DR and the warehouses, and no closed one | `OverviewTests`, `HomePage.test.tsx`, `home.spec.ts` |
| 174 | Home: a DR user sees only their own DR and no warehouse | `OverviewTests` |
| 175 | A vendor keeps a contact name, phone and email, and the place shipped to follows it | `VendorListTests`, `vendors.test.tsx`, `vendors.spec.ts` |
| 176 | A shipment exports a shipper file that the import reads | `ShipperImportTests`, `import.spec.ts` |
| 177 | Locations are a tree of DRs and places on no DR | `locationTree.test.ts`, `home.spec.ts` |
| 178 | Items are added to and removed from a case on the Inventory screen | `CaseDialog.test.tsx`, `cases.spec.ts` |
| 179 | The DR report lists equipment on hand and staff start and end dates, and keeps notes | `OverviewTests`, `reports.test.tsx`, `reports.spec.ts` |
| 180 | A SitRep is emailed to the DR's SitRep addresses, from the grid or the report | `SitRepEmailTests`, `staffing.test.tsx`, `staffing.spec.ts` |
| 181 | A DR user, lead or not, cannot place missing stock in another DR | `MissingStockTests` |
| 182 | A count shows what does not match, then marks and clears missing stock | `CountsReviewTests`, `equipmentPages.test.tsx` |
| 183 | A DR's location can be put on other DRs, and only its own DR changes it | `SharedPlacesTests`, `equipmentPages.test.tsx`, `locations.spec.ts` |
| 184 | A DR user cannot share, and sees nothing that is not shared with their DR | `SharedPlacesTests`, `locations.spec.ts` |
| 185 | A watched item type shows its color on the dashboard and warns when a DR is low | `RestockTests`, `Overview.test.tsx`, `home.spec.ts` |
| 186 | No restock warnings for a DR that is not restocking or is within its stop days of closing | `RestockTests` |
| 187 | A case sent from one DR to another joins it, and the sender still sees the shipment | `DrToDrShippingTests`, `wizards.test.tsx`, `shipping.spec.ts` |
| 188 | A DR user cannot send to another DR | `DrToDrShippingTests`, `shipping.spec.ts` |
| 189 | A maintenance note marks the item until it is marked fixed; the record shows where it has been and who had it | `NotesAndNoticesTests`, `equipmentPages.test.tsx`, `home.spec.ts` |
| 190 | A user sees only their DRs' notes and notifications; reading clears the count | `NotesAndNoticesTests`, `NotificationsBell.test.tsx`, `home.spec.ts` |
| 191 | Missing equipment raises a notification | `NotesAndNoticesTests` |
| 192 | A role is held to the View, Add, Edit and Delete ticked for it on each screen | `ScreenAccessTests`, `RolesManager.test.tsx`, `home.spec.ts` |
| 193 | Without View, a screen leaves the menu and its reports are refused; Administrators are never restricted | `ScreenAccessTests`, `useMyScreens.test.tsx`, `home.spec.ts` |
| 194 | Reports for maintenance, missing stock, the staff roster, lodging and vehicles, each with only that DR's records | `ReportTests`, `reports.spec.ts` |
| 195 | A report shows bars, narrows by date and downloads as a PDF | `ReportTests`, `reports.test.tsx`, `reports.spec.ts` |
| 196 | An Admin renames the app, its menus and words, and sets its color; others cannot | `CustomizationTests`, `customize.test.tsx`, `customize.spec.ts` |
| 197 | A color too light to read, or not a color, is refused | `CustomizationTests` |
| 198 | A count sheet prints what a location holds, with tick boxes and blank lines | `CountSheetTests`, `countSheet.test.tsx`, `equipment.spec.ts` |
| 199 | No count sheet for a location of another DR | `CountSheetTests` |
| 200 | The count sheet says whether each case is still sealed; a box says nothing | `CountSheetTests`, `equipment.spec.ts` |
| 201 | Each item on the count sheet has a barcode that reads back as its item number | `CountSheetTests` |
| 202 | Print a count sheet or start a count from the Inventory and Locations screens, as far as the role allows | `equipmentPages.test.tsx`, `equipment.spec.ts` |
| 203 | A grid wider than the window can be scrolled sideways without first scrolling down the page | `equipment.spec.ts` |
| 204 | Admin, Full Access and Logistics Fulfillment print a count sheet for any location, on any DR, a warehouse or an outside place | `CountSheetTests`, `equipmentPages.test.tsx`, `equipment.spec.ts` |
| 205 | Nobody else can print for a location outside their DR | `CountSheetTests` |
| 206 | Each kind of equipment a DR has or once had has a dashboard tile, green when ample and in its level's color when low; with no levels it is red only when none are in stock (sample: laptops are low, printers ample, tablets have no levels, radios are out) | `StockTileTests`, `StockTiles.test.tsx`, `Overview.test.tsx`, `home.spec.ts` |
| 207 | The SitReps screen has its own choice of tiles, for that DR only (sample: radios only on the dashboard, GPS only on the SitRep) | `StockTileTests`, `staffing.test.tsx`, `home.spec.ts` |
| 208 | An Admin sets which tiles show, their levels and colors, once for every DR; bad levels and other roles are refused | `StockTileTests`, `StockTiles.test.tsx`, `home.spec.ts` |
| 209 | The dashboard shows every open DR or just one, and refreshes by itself | `Overview.test.tsx`, `home.spec.ts` |
| 210 | A DR user sees only their own DR's tiles and no SitRep tiles; a closed DR is off the dashboard, and its SitRep tiles show only what it still has | `StockTileTests` |
| 211 | Each warehouse has the dashboard tiles too, for what is in stock there, seen only by Admin, Full Access and Logistics Fulfillment | `StockTileTests`, `Overview.test.tsx`, `home.spec.ts` |
| 212 | A DR user sees only their DR, with its name in the header in place of the dropdown; one on several DRs keeps the dropdown; an Admin acting as a DR user is held to the last DR chosen | `CurrentDrContext.test.tsx`, `AppRoutes.test.tsx`, `Overview.test.tsx`, `home.spec.ts` |
| 213 | Full Access or Viewer made DR only reaches only the DRs the person is on, from the next request, and none of the center's work | `DrOnlyRoleTests`, `home.spec.ts` |
| 214 | An Admin switches DR only on a role, with a warning when people hold it; it is fixed on for DR User and refused for Admin and Logistics | `DrOnlyRoleTests`, `RolesManager.test.tsx`, `DisasterResponseUsersPanel.test.tsx`, `home.spec.ts` |
| 215 | The tile settings, the logo, and the names and color each have their own page, opened from a line in the settings grid that says what is set; Admin only | `AppSettingsCard.test.tsx`, `home.spec.ts`, `branding.spec.ts` |
| 216 | An added role works like a built-in one (never Administrator), is given to people on the Users tab, and holds them to its own ticks and DR only switch; changes reach them at once, and a held role cannot be deleted (sample: `dr.reporter@example.org`, DR Reporter) | `AddedRoleTests`, `RolesManager.test.tsx`, `UsersPage.test.tsx`, `home.spec.ts` |
| 217 | A DR's dashboard and SitRep numbers leave out equipment on its way or received back at the warehouse, and a kind the DR has never had gets no dashboard tile; one that ran out keeps it (sample: radio `RAD-0001` went back, satellites were never there) | `StockTileTests`, `SqlServerTests`, `home.spec.ts` |
| 218 | Equipment the warehouse has received back is not in its old DR's inventory or reports; Admin and Logistics find it under All DRs as "Warehouse", and the center can still issue it (sample: radio `RAD-0001`) | `AllDrsTests`, `ReportTests`, `equipmentPages.test.tsx`, `equipment.spec.ts` |
| 220 | An Admin turns on hotels from Lodging Management with an https address; others cannot see or change it | `LodgingHotelsTests`, `LodgingCard.test.tsx`, `lodging.spec.ts` |
| 221 | Test connection says whether Lodging accepted this app's key, or why not, and never shows the key | `LodgingHotelsTests`, `LodgingCard.test.tsx`, `lodging.spec.ts` |
| 222 | The Hotel list offers the DR's hotels from Lodging, without the ones already here. Sample data: Holiday Inn Express on `466-22` came from Lodging | `LodgingHotelsTests`, `staffing.test.tsx`, `lodging.spec.ts` |
| 223 | Picking one copies it onto the DR once; a typed-in hotel with the same name and city is used as it is | `LodgingHotelsTests`, `SqlServerTests`, `staffing.test.tsx`, `lodging.spec.ts` |
| 224 | A hotel that is not on this DR in Lodging, or cannot be read, is refused and nothing is saved | `LodgingHotelsTests` |
| 225 | When Lodging is down, slow or does not know the DR, its own hotels are still offered with a message | `LodgingHotelsTests`, `staffing.test.tsx`, `lodging.spec.ts` |
| 226 | Switched off, Lodging is never called; nobody reads hotels for a DR they may not use | `LodgingHotelsTests` |
| 227 | While Lodging is on, only an Admin adds or changes a hotel; others still pick one for a person | `LodgingHotelsTests`, `staffing.test.tsx`, `lodging.spec.ts` |
| 228 | An item scanned before the list of what can go in a case has loaded is checked once it has, not refused | `wizards.test.tsx` |
| 229 | A click or the keyboard focus on a button in a grid's row survives the page redrawing | `DataTable.behaviour.test.tsx` |
| 230 | Equipment looked for in Return equipment before what is out has loaded is checked once it has, not reported as not out | `IssueReturnPage.test.tsx` |
| 108 | Barcode labels print for one or many ticked items; a scanner reads back the item number | `code128.test.ts`, `LabelPrintDialog.test.tsx`, `e2e/equipment.spec.ts` |
| 109 | From All DRs an admin edits, moves, retires and adds items, each in its own DR; a viewer cannot | `equipmentPages.test.tsx` |
| 110 | An item's history shows its changes and issues with names, for Admin and Logistics Fulfillment | `ItemHistoryTests`, `equipmentPages.test.tsx` |
| 111 | History is refused to other roles, and an item is not found under another DR | `ItemHistoryTests`, `equipmentPages.test.tsx` |
| 240 | An item's location history says from when until when, who put it there and what came next (sample: `E547-0004`) | `ItemHistoryTests`, `equipmentPages.test.tsx`, `equipment.spec.ts` |
| 241 | Its DR history has each stay and how it ended, and leaves out time in a warehouse (sample: `E547-0004`, on the flood DR before the tornado DR) | `ItemHistoryTests`, `equipmentPages.test.tsx`, `equipment.spec.ts` |
| 242 | Its maintenance history has the notes and what was typed while packing, with who reported and closed each (sample: `E547-0004`) | `ItemHistoryTests`, `equipmentPages.test.tsx`, `equipment.spec.ts` |
| 243 | A problem typed while packing can be marked fixed, and a later note does not end it | `ItemHistoryTests`, `equipmentPages.test.tsx`, `equipment.spec.ts` |
| 244 | Clearing the problem while packing closes its note | `ItemHistoryTests` |
| 245 | Its issue and return history has the accessories and comments | `ItemHistoryTests`, `equipmentPages.test.tsx`, `equipment.spec.ts` |
| 246 | Every item in the sample data has every history, agreeing with where it is and what is wrong with it now | `ItemHistoryTests` |
| 247 | The DR and maintenance histories are refused to a Viewer, to Full Access and to a user of another DR | `ItemHistoryTests`, `equipment.spec.ts` |
| 248 | Remember my email address fills in the address next time and never signs anyone in; unticking forgets it (sample user: `viewer@example.org`) | `LoginPage.test.tsx`, `e2e/sign-in.spec.ts` |
| 249 | An emailed-code sign-in lasts 8 hours and closing the browser ends it, including sign-ins once given 30 days | `EmailSignInTests`, `ApiPipelineTests`, `session.test.ts`, `e2e/sign-in.spec.ts` |
| 250 | An external vendor is seen on its own DR and nowhere else; the center sees every one in All DRs (sample: `SHR` on the tornado DR, `SGR` on the wildfire DR) | `VendorListTests`, `vendors.test.tsx`, `vendors.spec.ts` |
| 251 | A DR user adds external vendors only; the center manages internal ones and says which can be sent to | `VendorListTests`, `vendors.test.tsx`, `vendors.spec.ts` |
| 252 | An external vendor can be made internal, and back only while no other DR uses it | `VendorListTests`, `vendors.test.tsx` |
| 253 | An internal vendor's code must be free on every DR | `VendorListTests` |
| 254 | Existing vendors and outside places become one list; equipment, returns and shipments keep what they point at | `SqlServerTests` |
| 255 | The menu has one Vendors entry for every role, and an old Outside Places link opens it | `AppRoutes.test.tsx`, `vendors.spec.ts` |
| 256 | Marking a problem fixed asks what was done and keeps it; it may be left blank (sample: the battery of `E547-0004`) | `ItemHistoryTests`, `equipmentPages.test.tsx`, `equipment.spec.ts` |
| 257 | A new case takes its type's dimensions and can be given its own; so do a new box and an expected case | `CaseDimensionTests`, `equipmentPages.test.tsx`, `e2e/cases.spec.ts` |
| 258 | Changing one case's dimensions leaves its type and other cases alone; blank goes back to the type's; a new type brings its own (sample: `VZN-C01`) | `CaseDimensionTests`, `CaseDialog.test.tsx`, `e2e/cases.spec.ts` |
| 259 | Dimensions are all three, over 0 and at most 500 inches | `CaseDimensionTests`, `CaseDialog.test.tsx` |
| 260 | A DR user cannot change the dimensions of another DR's case or of national equipment (sample: `RTV-C01`) | `CaseDimensionTests`, `e2e/cases.spec.ts` |
| 261 | Every case has dimensions, existing ones filled in from their type (sample: `BOX-0001` has its own) | `CaseDimensionTests`, `SqlServerTests` |
| 262 | What fits goes by the case's own dimensions | `CaseDimensionTests` |
| 263 | A case is defined, filled, sealed and shipped, with its dimensions on the packing list; an empty case is not sealed | `CaseDimensionTests`, `CaseDialog.test.tsx`, `e2e/cases.spec.ts` |
| 264 | Packing or unpacking breaks the seal, also from the item form and of the case something came from | `CaseDimensionTests` |
| 265 | A case shows the items and the cases in it separately (sample: `BOX-0001`) | `CaseDialog.test.tsx`, `e2e/cases.spec.ts` |
| 266 | Several items are found, ticked and added to a case at once | `CaseDialog.test.tsx`, `e2e/cases.spec.ts` |
| 267 | Items are dragged onto a case, one or everything ticked | `CaseDialog.test.tsx`, `e2e/cases.spec.ts` |
| 268 | Case Contents lists items and cases on their own tabs | `caseContents.test.tsx`, `e2e/shipping.spec.ts` |
| 269 | What goes in a case is chosen by item type, several types in turn, or every one of a type | `CaseDialog.test.tsx`, `e2e/cases.spec.ts` |
| 270 | The Inventory list shows cases in heavier type, with one color when sealed and another when not (sample: `E547-C01`, `BOX-0001`) | `equipmentPages.test.tsx`, `CaseDimensionTests`, `e2e/cases.spec.ts` |
| 271 | Items and cases with a maintenance issue have their own color, also when the case is sealed, and the Condition column says it in words (sample: `RTV-0001`, `AIHS-C01`) | `equipmentPages.test.tsx`, `CaseDimensionTests`, `e2e/cases.spec.ts` |
| 280 | A SitRep is written in parts (what happened, planned, problems, staff notes, staffing needs, inventory needs) and read back in order without the empty ones | `SitRepReportTests`, `staffing.test.tsx`, `staffing.spec.ts` |
| 281 | Its staff summary counts who is on the DR and lists who came, went, is coming and is leaving, from their dates | `SitRepReportTests`, `SqlServerTests`, `staffing.spec.ts` |
| 282 | A filed report keeps its staff and equipment when people and equipment move or its text is edited, until asked to replace them | `SitRepReportTests`, `staffing.test.tsx`, `staffing.spec.ts` |
| 283 | A previous report opens as it was filed; one from before the figures were kept says so (sample: the tornado DR's three reports) | `SitRepReportTests`, `staffing.test.tsx`, `staffing.spec.ts` |
| 284 | A previous report prints as a PDF, and is emailed whole with that PDF; a Viewer opens and prints only | `SitRepReportTests`, `staffing.test.tsx`, `staffing.spec.ts` |
| 285 | A long report runs over several pages, and bullets pasted from Word print (no sample data needed) | `SitRepReportTests` |
| 286 | Another DR's report cannot be opened, printed or sent, and DR users and Logistics cannot open any | `SitRepReportTests`, `staffing.spec.ts` |
| 290 | An Admin adds an equipment category, empty and with no tile; a blank, long or taken name is refused | `CategoryTests`, `StockTiles.test.tsx`, `e2e/categories.spec.ts` |
| 291 | Item types are added to a category, leaving the one they were in, and the tiles follow (sample: `PROJ` in Projectors) | `CategoryTests`, `StockTiles.test.tsx`, `e2e/categories.spec.ts` |
| 292 | An empty category is removed, and the same name brings it back (sample: Drones) | `CategoryTests`, `StockTiles.test.tsx`, `e2e/categories.spec.ts` |
| 293 | A category in use is removed only by choosing where its item types go, and no equipment is lost | `CategoryTests`, `SqlServerTests`, `StockTiles.test.tsx`, `e2e/categories.spec.ts` |
| 294 | A restart does not undo what an Admin changed, also when a built-in category was added back in other letters; loading the sample data does | `CategoryTests`, `SqlServerTests` |
| 295 | Only an Admin changes categories | `CategoryTests`, `e2e/categories.spec.ts` |
| 296 | Equipment categories are a list under Lookups too: added, filled and removed there (sample: Projectors, Drones) | `LookupsPage.test.tsx`, `e2e/categories.spec.ts` |
| 297 | An Admin puts any lookup list in order, hidden values too, and dropdowns follow it; a new value goes last; an order read before the list changed is refused (sample: accessories start with Power Supply, not A to Z) | `LookupsControllerTests`, `order.test.ts`, `LookupsPage.test.tsx`, `e2e/categories.spec.ts` |
| 298 | The equipment categories are put in order, and the tiles and item type lists follow; categories from before start in order of name (sample: Projectors and Drones come last) | `CategoryTests`, `SqlServerTests`, `LookupsPage.test.tsx`, `e2e/categories.spec.ts` |
| 112 | The sample data has cases with contents on the center's shelf (`LFC-C01`, `LFC-C02`), ready to send | `ScenarioSeedTests`, `e2e/shipping.spec.ts` |
| 113 | The header logo, tab icon and installed app icons are the stocked-shelving inventory mark (no sample data needed) | `brandMark.files.test.ts`, `HeaderLogoCard.test.tsx`, `e2e/branding.spec.ts` |
| 102 | No named person or no address: email is disabled and refused; the document is not reachable from another DR; a mail failure keeps the issue | `IssueControllerTests`, `IssueReturnPage.test.tsx` |

## Not covered yet

These need behaviour that is not built, so they are added with it: import a shipper file; the conflict case end to end (item already received elsewhere); a real phone camera; mobile layouts of the screens other than issue and return; a transfer shipment between two DRs.
