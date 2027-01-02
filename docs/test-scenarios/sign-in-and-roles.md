# Test scenarios: sign-in, roles and screen permissions

What it does: [sign-in-and-roles.md](../features/sign-in-and-roles.md). How scenarios work: [test-scenarios.md](../test-scenarios.md).

## Scenarios

| # | Scenario | Test |
|---|---|---|
| 67 | Logistics Fulfillment staff see every DR unassigned, get the equipment screens only, and are a seeded role with a sample user | `ReceivingByRoleTests`, `AppRoutes.test.tsx`, `RolesControllerTests` |
| 69 | An Admin acting as a DR user reaches every DR without being assigned; a real DR user is still limited to assigned DRs | `AdminActingAsDrUserTests` |
| 73 | Only Admins and Logistics Fulfillment have warehouse access | `WarehouseAccessTests` |
| 74 | An Admin switches warehouse access off and on for the Logistics role; no other role can have it | `WarehouseAccessTests`, `RolesManager.test.tsx` |
| 192 | A role is held to the View, Add, Edit and Delete ticked for it on each screen | `ScreenAccessTests`, `RolesManager.test.tsx`, `home.spec.ts` |
| 193 | Without View, a screen leaves the menu and its reports are refused; Administrators are never restricted | `ScreenAccessTests`, `useMyScreens.test.tsx`, `home.spec.ts` |
| 213 | Full Access or Viewer made DR only reaches only the DRs the person is on, from the next request, and none of the center's work | `DrOnlyRoleTests`, `home.spec.ts` |
| 214 | An Admin switches DR only on a role, with a warning when people hold it; it is fixed on for DR User and refused for Admin and Logistics | `DrOnlyRoleTests`, `RolesManager.test.tsx`, `DisasterResponseUsersPanel.test.tsx`, `home.spec.ts` |
| 216 | An added role works like a built-in one (never Administrator), is given to people on the Users tab, and holds them to its own ticks and DR only switch; changes reach them at once, and a held role cannot be deleted (sample: `dr.reporter@example.org`, DR Reporter) | `AddedRoleTests`, `RolesManager.test.tsx`, `UsersPage.test.tsx`, `home.spec.ts` |
| 248 | Remember my email address fills in the address next time and never signs anyone in; unticking forgets it (sample user: `viewer@example.org`) | `LoginPage.test.tsx`, `e2e/sign-in.spec.ts` |
| 249 | An emailed-code sign-in lasts 8 hours and closing the browser ends it, including sign-ins once given 30 days | `EmailSignInTests`, `ApiPipelineTests`, `session.test.ts`, `e2e/sign-in.spec.ts` |
