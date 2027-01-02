# Test scenarios: reports

What it does: [reports.md](../features/reports.md). How scenarios work: [test-scenarios.md](../test-scenarios.md).

## Scenarios

| # | Scenario | Test |
|---|---|---|
| 163 | Every report has rows that match its columns | `ReportTests`, `reports.spec.ts` |
| 164 | Reports are closed to DR users and Logistics | `ReportTests`, `reports.spec.ts` |
| 179 | The DR report lists equipment on hand and staff start and end dates, and keeps notes | `OverviewTests`, `reports.test.tsx`, `reports.spec.ts` |
| 194 | Reports for maintenance, missing stock, the staff roster, lodging and vehicles, each with only that DR's records | `ReportTests`, `reports.spec.ts` |
| 195 | A report shows bars, narrows by date and downloads as a PDF | `ReportTests`, `reports.test.tsx`, `reports.spec.ts` |
