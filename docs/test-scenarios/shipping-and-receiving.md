# Test scenarios: shipping and receiving, also offline

What it does: [shipping-and-receiving.md](../features/shipping-and-receiving.md). How scenarios work: [test-scenarios.md](../test-scenarios.md).

## Covered by the sample data

| # | Scenario | Sample data (tornado DR unless noted) | API test (`ScenarioSeedTests`) | Screen (phase) |
|---|---|---|---|---|
| 4 | Shipment received complete, tracked per case | LFC to HQ, cases `E547-C01` (`794600000011`) and `AIHS-C01` (`794600000012`) | `Scenario_4_...` | Shipping and receiving (3, built) |
| 5 | Shipment partly received | `GALT-C01` on the shelf; `CPK-C01` (`794600000022`) still in transit | `Scenario_5_...` | Shipping and receiving (3, built) |
| 6 | Received with a discrepancy | `VZH5-C01` arrived with 4 of 5 hotspots; `VHS-0005` is Missing, with a receiving note | `Scenario_6_...` | Shipping and receiving (3, built) |
| 7 | Return shipment DR to LFC in transit | `E548-C01`, UPS `1Z999AA10123456784` | `Scenario_7_...` | Shipping and receiving (3, built) |

## Scenarios

Tests named without a file are in `ShipmentControllerTests` (`Scenario_N_...`), `SqlServerTests` and `e2e/shipping.spec.ts`.

| # | Scenario | Test |
|---|---|---|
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
| 104 | Shipping needs each case's contents confirmed; an item not in the case is unpacked and stays in stock | `ShipmentControllerTests`, `ShippingPage.test.tsx`, `e2e/shipping.spec.ts` |
| 105 | The actual ship date is recorded at shipping and can be corrected | `ShipmentControllerTests`, `ShippingPage.test.tsx` |
| 106 | The center sends from its stock; the DR sees it inbound and the equipment becomes the DR's when it ships | `ShipmentControllerTests`, `ShippingPage.test.tsx`, `e2e/shipping.spec.ts` |
| 107 | A DR user cannot list or send the center's stock, or change a shipment it is packing | `ShipmentControllerTests`, `ShippingPage.test.tsx`, `e2e/shipping.spec.ts` |
| 112 | The sample data has cases with contents on the center's shelf (`LFC-C01`, `LFC-C02`), ready to send | `ScenarioSeedTests`, `e2e/shipping.spec.ts` |
| 124 | Packing needs every item scanned or removed, takes a scanned extra, and an unbroken seal only needs confirming | `CaseControllerTests`, `wizards.test.tsx`, `e2e/shipping.spec.ts` |
| 127 | The list from a DR shows maintenance issues (`RTV-0001`); the one from the warehouse is an inventory list; a tracking number can be added later | `CaseControllerTests`, `wizards.test.tsx`, `e2e/shipping.spec.ts` |
| 128 | Receiving scans boxes and receives them whole, offline too | `wizards.test.tsx`, `ShippingPage.test.tsx`, `e2e/shipping.spec.ts` |
| 129 | A grid row with cases on the way has a Receive button that lists them; finished shipments and people who cannot receive have none | `wizards.test.tsx`, `ShippingPage.test.tsx`, `e2e/shipping.spec.ts` |
| 144 | Only the sending side changes a ship date | `ShipmentControllerTests`, `shipping.spec.ts` |
| 187 | A case sent from one DR to another joins it, and the sender still sees the shipment | `DrToDrShippingTests`, `wizards.test.tsx`, `shipping.spec.ts` |
| 188 | A DR user cannot send to another DR | `DrToDrShippingTests`, `shipping.spec.ts` |
