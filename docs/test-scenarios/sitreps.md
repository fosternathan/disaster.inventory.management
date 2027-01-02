# Test scenarios: situation reports

What it does: [staffing.md](../features/staffing.md). How scenarios work: [test-scenarios.md](../test-scenarios.md).

## Scenarios

| # | Scenario | Test |
|---|---|---|
| 160 | A situation report is written, changed and listed newest first | `StaffingTests`, `staffing.test.tsx`, `staffing.spec.ts` |
| 180 | A SitRep is emailed to the DR's SitRep addresses, from the grid or the report | `SitRepEmailTests`, `staffing.test.tsx`, `staffing.spec.ts` |
| 280 | A SitRep is written in parts (what happened, planned, problems, staff notes, staffing needs, inventory needs) and read back in order without the empty ones | `SitRepReportTests`, `staffing.test.tsx`, `staffing.spec.ts` |
| 281 | Its staff summary counts who is on the DR and lists who came, went, is coming and is leaving, from their dates | `SitRepReportTests`, `SqlServerTests`, `staffing.spec.ts` |
| 282 | A filed report keeps its staff and equipment when people and equipment move or its text is edited, until asked to replace them | `SitRepReportTests`, `staffing.test.tsx`, `staffing.spec.ts` |
| 283 | A previous report opens as it was filed; one from before the figures were kept says so (sample: the tornado DR's three reports) | `SitRepReportTests`, `staffing.test.tsx`, `staffing.spec.ts` |
| 284 | A previous report prints as a PDF, and is emailed whole with that PDF; a Viewer opens and prints only | `SitRepReportTests`, `staffing.test.tsx`, `staffing.spec.ts` |
| 285 | A long report runs over several pages, and bullets pasted from Word print (no sample data needed) | `SitRepReportTests` |
| 286 | Another DR's report cannot be opened, printed or sent, and DR users and Logistics cannot open any | `SitRepReportTests`, `staffing.spec.ts` |
| 287 | A SitRep starts with the cases on their way to and from the DR, then the current staff by name; one saved before those were kept still opens (sample: `CPK-C01` coming, `E548-C01` going) | `SitRepReportTests`, `SqlServerTests`, `staffing.spec.ts` |
| 288 | The same is shown live above the list; every section opens and closes, and one that is closed stays closed next time | `staffing.test.tsx`, `staffing.spec.ts` |
