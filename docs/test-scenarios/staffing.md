# Test scenarios: staff, hotels and vehicles

What it does: [staffing.md](../features/staffing.md). How scenarios work: [test-scenarios.md](../test-scenarios.md).

## Covered by the sample data

| # | Scenario | Sample data (tornado DR unless noted) | API test (`ScenarioSeedTests`) | Screen (phase) |
|---|---|---|---|---|
| 10 | Staff, including someone who has left | Four active staff and `jordan.ellis@example.org` departed | `Scenario_10_...` | Staff (6) |
| 14 | Hotels, vehicles and SitReps | Two hotels, an organization van with a gas card and a rental car, three SitReps | `Scenario_14_...` | Hotels, vehicles, SitReps (6) |

## Scenarios

| # | Scenario | Test |
|---|---|---|
| 158 | A GAP assignment carries a hotel and a vehicle until the person leaves | `StaffingTests`, `staffing.test.tsx`, `staffing.spec.ts` |
| 159 | Another DR's hotel is refused; deleting a hotel clears it from staff | `StaffingTests`, `staffing.test.tsx` |
| 161 | DR users and Logistics have no staffing screens | `StaffingTests`, `staffing.spec.ts` |
| 171 | Group, Activity and Position cascade on the staff form; a mismatch is refused | `DrStaffTests`, `staffing.test.tsx`, `staffing.spec.ts` |
| 220 | An Admin turns on hotels from Lodging Management with an https address; others cannot see or change it | `LodgingHotelsTests`, `LodgingCard.test.tsx`, `lodging.spec.ts` |
| 221 | Test connection says whether Lodging accepted this app's key, or why not, and never shows the key | `LodgingHotelsTests`, `LodgingCard.test.tsx`, `lodging.spec.ts` |
| 222 | The Hotel list offers the DR's hotels from Lodging, without the ones already here. Sample data: Holiday Inn Express on `466-22` came from Lodging | `LodgingHotelsTests`, `staffing.test.tsx`, `lodging.spec.ts` |
| 223 | Picking one copies it onto the DR once; a typed-in hotel with the same name and city is used as it is | `LodgingHotelsTests`, `SqlServerTests`, `staffing.test.tsx`, `lodging.spec.ts` |
| 224 | A hotel that is not on this DR in Lodging, or cannot be read, is refused and nothing is saved | `LodgingHotelsTests` |
| 225 | When Lodging is down, slow or does not know the DR, its own hotels are still offered with a message | `LodgingHotelsTests`, `staffing.test.tsx`, `lodging.spec.ts` |
| 226 | Switched off, Lodging is never called; nobody reads hotels for a DR they may not use | `LodgingHotelsTests` |
| 227 | While Lodging is on, only an Admin adds or changes a hotel; others still pick one for a person | `LodgingHotelsTests`, `staffing.test.tsx`, `lodging.spec.ts` |
