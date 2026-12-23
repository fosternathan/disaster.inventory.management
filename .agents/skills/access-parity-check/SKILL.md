---
name: access-parity-check
description: Use when implementing or changing a feature that existed in the legacy Access database, to take field names, rules and workflows from the Access source and the cloud prototype reference code instead of guessing.
---

# Legacy parity check

The app is a rewrite of a Microsoft Access application. Field and column names, status values and business rules must match it unless a deliberate improvement is documented. The cloud prototype (`C:\Users\ngfos\OneDrive\ARC\cloudtims.webapi` and `cloudtimsui`) is the earlier web attempt: use it for workflow shape (ship/receive and issue/return wizards, shipment, case and item entities), not as the source of truth for rules.

1. Find the legacy object. Names are in `docs/discovery/object-inventory.md`; The exported VBA, saved queries, forms and reports are not committed; export them with `tools/Export-AccessSource.ps1 -Db <accdb> -Out <folder>` (forms and reports are UTF-16: convert before searching). Table and column names come from the empty template `DIMS v15.accdb` in the ARC OneDrive folder; populated databases in the same folder are for data checks.
2. Write down: field names and labels (form `Caption`, `ControlSource`), defaults, required fields and validation (form events and VBA, for example required fields by item type), calculated fields, and who could edit.
3. Compare against the web form, API validation and DTOs. List each difference as *intentional* (record it in the feature doc) or a *gap* (fix it).
4. Port exactly: box-label masks (for example `AUB-nnnn`), the type flags (case, name required, telephone, orphanable), what counts as "in stock", the rule that a case can be returned only when all its contents are out of stock, and date handling for ship, issue and return.
5. Add a test per ported rule and cite the legacy source (form or module name) in a code comment.
6. Never open or run a downloaded `.accdb` with macros enabled. The export script turns macros off.
