# Test scenarios: vendors

What it does: [vendors.md](../features/vendors.md). How scenarios work: [test-scenarios.md](../test-scenarios.md).

## Covered by the sample data

| # | Scenario | Sample data (tornado DR unless noted) | API test (`ScenarioSeedTests`) | Screen (phase) |
|---|---|---|---|---|
| 8 | Vendor returns by each method | `OKI-0001` FedEx Ship Manager, `OKI-0002` Manual, `OKI-0003` Transferred | `Scenario_8_...` | Vendor returns (history only) |
| 8b | Transferred item arrives in another DR under the same number | `OKI-0003` in the wildfire DR, "Transfer from DR 466-22" | `Scenario_8b_...` | Vendor returns (history only) |

## Scenarios

Tests named without a file are in `EquipmentControllerTests` (`Scenario_N_...`), `SqlServerTests` and `e2e/equipment.spec.ts`.

| # | Scenario | Test |
|---|---|---|
| 25 | Vendors: the internal ones plus the DR's own; a DR user edits only the DR's own; a code is not repeated in a DR's list | `Scenario_25_...` |
| 155 | A DR ships only to internal vendors and its own external ones, and only while they are active and can be sent to | `VendorListTests`, `vendors.spec.ts` |
| 156 | What is shipped to a vendor leaves the DR's inventory | `VendorListTests`, `vendors.spec.ts` |
| 157 | Only the center brings equipment back into a DR | `VendorListTests`, `vendors.test.tsx`, `vendors.spec.ts` |
| 175 | A vendor keeps a contact name, phone and email, and the place shipped to follows it | `VendorListTests`, `vendors.test.tsx`, `vendors.spec.ts` |
| 250 | An external vendor is seen on its own DR and nowhere else; the center sees every one in All DRs (sample: `SHR` on the tornado DR, `SGR` on the wildfire DR) | `VendorListTests`, `vendors.test.tsx`, `vendors.spec.ts` |
| 251 | A DR user adds external vendors only; the center manages internal ones and says which can be sent to | `VendorListTests`, `vendors.test.tsx`, `vendors.spec.ts` |
| 252 | An external vendor can be made internal, and back only while no other DR uses it | `VendorListTests`, `vendors.test.tsx` |
| 253 | An internal vendor's code must be free on every DR | `VendorListTests` |
| 254 | Existing vendors and outside places become one list; equipment, returns and shipments keep what they point at | `SqlServerTests` |
| 255 | The menu has one Vendors entry for every role, and an old Outside Places link opens it | `AppRoutes.test.tsx`, `vendors.spec.ts` |
