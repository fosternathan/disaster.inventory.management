# Test scenarios: issue and return

What it does: [issue-and-return.md](../features/issue-and-return.md). How scenarios work: [test-scenarios.md](../test-scenarios.md).

## Covered by the sample data

| # | Scenario | Sample data (tornado DR unless noted) | API test (`ScenarioSeedTests`) | Screen (phase) |
|---|---|---|---|---|
| 3 | Issue to staff, return later | 3 open issue records; `E547-0004` issued then returned | `Scenario_3_...` | Issue and return (4) |

## Scenarios

| # | Scenario | Test |
|---|---|---|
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
| 102 | No named person or no address: email is disabled and refused; the document is not reachable from another DR; a mail failure keeps the issue | `IssueControllerTests`, `IssueReturnPage.test.tsx` |
| 103 | Accessories are defined on the inventory item, ticked per item when issuing, and kept on the record and document | `EquipmentControllerTests`, `IssueControllerTests`, `IssueReturnPage.test.tsx`, `e2e/issue.spec.ts` |
| 152 | Equipment is issued at the warehouse, listed there and returned there | `NationalControlTests`, `issue.spec.ts` |
| 153 | Issued equipment moves to national control and leaves the DR's inventory | `NationalControlTests`, `IssueReturnPage.test.tsx`, `issue.spec.ts` |
| 230 | Equipment looked for in Return equipment before what is out has loaded is checked once it has, not reported as not out | `IssueReturnPage.test.tsx` |
