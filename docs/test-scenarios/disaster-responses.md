# Test scenarios: Disaster Responses and who is on them

What it does: [disaster-responses.md](../features/disaster-responses.md). How scenarios work: [test-scenarios.md](../test-scenarios.md).

## Covered by the sample data

| # | Scenario | Sample data (tornado DR unless noted) | API test (`ScenarioSeedTests`) | Screen (phase) |
|---|---|---|---|---|
| 13 | A closed DR keeps its history | Flood DR | `Scenario_13_...` | Disaster Responses (1) |
| 15 | A DR user sees only the DRs they are assigned to; others return 404 | Sample DR user and `466-22` | `DisasterResponsesControllerTests`; e2e `a DR user only reaches...` | Disaster Responses (1) |
| 16 | A DR that holds records cannot be deleted | Tornado DR | `DisasterResponsesControllerTests`; SQL Server `A_disaster_response_with_records...`; e2e `...cannot be deleted` | Disaster Responses (1) |
| 17 | An administrator adds a DR; a duplicate number is refused (409); a stale edit is refused (409) | e2e adds `888-26` | `DisasterResponsesControllerTests`, `RowVersionTests`; e2e `an administrator can add...` | Disaster Responses (1) |

## Scenarios

| # | Scenario | Test |
|---|---|---|
| 78 | Without the Inventory permission a DR user can view but not add, edit, move or retire items (403) | `DrPermissionsTests`, `equipmentPages.test.tsx` |
| 79 | Shipping and Receiving are separate permissions | `DrPermissionsTests` |
| 80 | The DR Lead has every permission; other roles are not limited by the flags | `DrPermissionsTests` |
| 81 | The DR Lead adds and removes users and sets permissions on their own DR only | `DrPermissionsTests`, `DisasterResponseUsersPanel.test.tsx` |
| 82 | A non-Lead cannot manage users; a Lead cannot remove their own lead; an Admin can replace the Lead | `DrPermissionsTests` |
| 154 | An Admin creates a DR user while adding them to a DR; a DR Lead cannot create accounts | `DrNewUserTests`, `DisasterResponseUsersPanel.test.tsx`, `disaster-responses.spec.ts` |
| 168 | A DR has an email address; a bad one is refused | `DrStaffTests`, `DisasterResponseFormDialog.test.tsx`, `disaster-responses.spec.ts` |
| 169 | Adding a user to a DR adds them to its staff, once | `DrStaffTests`, `disaster-responses.spec.ts` |
| 170 | Only an Admin gives a staff person sign-in access | `DrStaffTests`, `staffing.test.tsx`, `disaster-responses.spec.ts` |
| 212 | A DR user sees only their DR, with its name in the header in place of the dropdown; one on several DRs keeps the dropdown; an Admin acting as a DR user is held to the last DR chosen | `CurrentDrContext.test.tsx`, `AppRoutes.test.tsx`, `Overview.test.tsx`, `home.spec.ts` |
