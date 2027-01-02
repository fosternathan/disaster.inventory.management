# Test scenarios: shipper file import

What it does: [shipper-import.md](../features/shipper-import.md). How scenarios work: [test-scenarios.md](../test-scenarios.md).

## Scenarios

| # | Scenario | Test |
|---|---|---|
| 165 | A shipper file becomes the cases to expect; left out lines are counted | `ShipperImportTests`, `shipperImport.test.tsx`, `import.spec.ts` |
| 166 | Unknown descriptions and bad lines are reported; the center says what they are | `ShipperImportTests`, `shipperImport.test.tsx` |
| 167 | A number already in the DR is reported; another DR's import is hidden | `ShipperImportTests` |
| 176 | A shipment exports a shipper file that the import reads | `ShipperImportTests`, `import.spec.ts` |
