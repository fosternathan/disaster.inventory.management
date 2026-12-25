# Shipper file import

**Shipping and Receiving, Import shipper file** reads a CSV file and makes an expected shipment from the Logistics Fulfillment Center out of it, after a preview.

The first line names the columns, in any order: `CaseNumber`, `TrackingNumber`, `ItemNumber`, `SerialNumber`, `Description`. Each case needs a line of its own: its `ItemNumber` equals its `CaseNumber` and its description means a case type. An item with no number is known by its serial number. See [shipper-import-sample.csv](shipper-import-sample.csv).

What a description means (an item type, or "do not import") is kept as data and shared by all DRs. When a file has a new description, Logistics Fulfillment staff, Full Access or an Admin answer it in the preview.

**Not confirmed:** this column layout is our own. The real ShipManager or DSMC export has not been seen, and the legacy mappings (`IF_Items`, `IF_DoNotImport`) are not loaded.

## API

`POST /api/disaster-responses/{drId}/shipper-import/preview`, `PUT .../shipper-import/mappings`.

## Exporting

A shipment's **Shipper file** button saves it in the same columns, one line per case and one per thing in it, with the item type as the description. The import understands an item type name without a mapping. Shipping straight from one DR to another is not built.
