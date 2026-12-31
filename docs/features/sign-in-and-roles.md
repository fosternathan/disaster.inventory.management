# Sign-in and roles

Users sign in with **Microsoft (Entra ID)**, when `ENTRA_SIGNIN_ENABLED` is true, or with an **emailed one-time code** (the same flow as Lodging Ops). The first administrator comes from `BOOTSTRAP_ADMIN_EMAIL`. Sessions expire; an expired session returns the user to sign-in (`dims:session-expired`).

**How long an emailed-code sign-in lasts.** 8 hours from signing in (`Auth:SessionHours`), and only until the browser is closed, so each person on a shared computer signs in for themselves. Signing out, deactivating the user or switching them to Microsoft-only sign-in ends it at once. Sign-ins that an earlier version kept for 30 days end after 8 hours too.

**Remember my email address on this computer.** Ticked, the address is filled in the next time the sign-in page opens in that browser; it never signs anyone in, and a new code is still needed. The address is kept in the browser only, after a successful sign-in, and unticking the box forgets it. One address is kept: the next person to sign in with the box ticked replaces it. Tests: `EmailSignInTests`, `ApiPipelineTests`, `LoginPage.test.tsx`, `session.test.ts`, `e2e/sign-in.spec.ts`. Scenarios 248 and 249.

| Role | Can do |
|---|---|
| Admin | Everything, across all DRs, including users, lookups, settings, logs, test data |
| FullAccess | Create and edit equipment records in every DR; no administration |
| Viewer | Read only, every DR |
| Logistics | Logistics Fulfillment Center staff (shown as "Logistics Fulfillment"): the same equipment screens as a DR user, but they see **every** DR without being assigned, and they receive shipments going to the Logistics Fulfillment Center (and only there). Set on the Users page; sample user `logistics@example.org`. Also sees and manages [warehouse details](locations-and-vendors.md) while the role has **Warehouse details on locations** switched on (Roles tab; on by default, Admins always have it) |
| DrUser | The equipment screens (inventory, locations, vendors, counts), reading and writing, but only in the DRs they are assigned to; every other URL returns 403 |

Tests: `AuthorizationPolicyTests`, `EntraAuthTests`, `EmailSetupTests`, `RolesControllerTests`, `AppRoutes.test.tsx`. Scenario 15.

**Receiving** is by role and by destination (`ReceivingRules`): Admin and Full Access receive anywhere; a DrUser cannot receive at the Logistics Fulfillment Center; Logistics receives only at the Logistics Fulfillment Center; Viewer never. See [Shipping and receiving](shipping-and-receiving.md#receiving).

**Acting as a DR user.** An Admin who uses the role switcher in the header to act as **DR User** reaches every DR without being added to it (the real person is still an Admin, `ActualAdmin`), so they see what a DR user sees in any DR. The screens keep to one DR, the last one chosen as an Admin, and name it in the header as they do for a DR user; switch back to Admin to choose another. Everything else is the DR user's: only the equipment screens, and the receiving rule above. A real DR user is still limited to the DRs they are assigned to.

Policies: `CanEdit` (Admin, FullAccess), `CanEditEquipment` (those plus DrUser and Logistics, for equipment writes) and `Admin`. Admin and Logistics always reach every DR and the DR user only assigned ones; FullAccess and Viewer reach every DR unless an Admin makes the role DR only. A DR user and a Logistics user are default-denied everywhere except the equipment endpoints (`[AllowDrUser]`). What a DR user may do on each DR (inventory, shipping, receiving, issuing) is set per person by an Admin or the DR Lead ([Disaster Responses](disaster-responses.md)); items in a warehouse are closed to them ([Inventory](inventory.md#who-can-see-and-change-items)).

## DR only

On Users and Roles, the **DR only** switch on a role limits everyone who has it to the Disaster Responses they are on (the DR's Users tab). It can be set for Full Access, Viewer and [added roles](#added-roles) that work like them; it is always on for DR User, and never for Admin or Logistics Fulfillment. The server enforces it from the next request; the header then names their DR in place of the dropdown. Full Access that is DR only keeps its editing and staffing screens on that DR, but loses the center's work: warehouses, internal vendors, equipment sent to vendors, Missing Stock, count sheets for other places, and receiving at the Logistics Fulfillment Center. Someone on no DR sees nothing. The per-person ticks on a DR (inventory, shipping, receiving, issuing) limit only the DR User role. In code: `RoleDefinition.DrOnly`, `ICurrentUserService.DrOnly` and `EquipmentRole`, `DrAccessScope`. Tests: `DrOnlyRoleTests`, `RolesManager.test.tsx`. Scenarios 213 and 214.

## Added roles

An Admin adds a role on Users and Roles and gives it to people on the Users tab, next to the built-in ones. Each added role **works like** a built-in one (Full Access, Viewer, DR User or Logistics Fulfillment, never Administrator), which sets the most it can do; a new role starts with that role's ticks. Its own ticks and DR only switch apply to its people, not the built-in role's. Changing any of these reaches the people in it on their next request. A role someone holds cannot be deleted. Two limits: an added role that works like Logistics Fulfillment follows that role's warehouse details switch, and an Admin can act only as the built-in roles.

In code: `RoleDefinition.WorksLike`, `AppUser.AddedRoleId` (with `AppUser.Role` holding the built-in role, which the policies read), `ICurrentUserService.RoleName`. Sample: the role DR Reporter, held by `dr.reporter@example.org`. Tests: `AddedRoleTests`, `RolesManager.test.tsx`, `UsersPage.test.tsx`. Scenario 216.

## View, Add, Edit and Delete by screen

On Users and Roles, each role has four ticks for each screen. They only take away: a tick never gives a role more than it can do by its nature, and Administrators are never restricted. Add covers creating; Edit covers changes and actions on something that exists (move, ship, receive, return, finish a count); Delete covers deleting. Without View the screen leaves the menu; for Shipping and Receiving, Vendors: equipment sent to them, Counts, Situation Reports and Reports its data is refused too (other screens' data is also read while working elsewhere, such as locations while shipping). Buttons still show, and the server says why when an action is refused.
