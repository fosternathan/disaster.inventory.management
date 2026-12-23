---
name: api-endpoint-standard
description: Use when adding or changing an API endpoint or controller in api/Dims.Api — the checklist for thin controllers, authorization, validation, queries, auditing, rate limits, tests and docs.
---

# API endpoint standard

## Shape
- Route `api/<kebab-plural>`; `[ApiController]`; every action takes a `CancellationToken`.
- **Keep controllers thin**: bind → authorize → call → map. Rules that are more than a few lines belong in an Application service (an interface in `Dims.Application/Abstractions`, implementation in Infrastructure — see `ShipmentService` once it exists). Do not grow a controller past thin bind/authorize/call/map; add new behaviour as a service.
- DTOs live in `Dims.Application/Dtos`; map with extension methods in `Application/Mapping`. Never return entities.

## Authorization
- Declare access with a policy on the action, never an inline `if`: writes `[Authorize(Policy = Policies.CanEdit)]` (Admin or FullAccess), administration `[Authorize(Policy = Policies.Admin)]`. A read open to every signed-in role has no attribute. Policies live in `Auth/Policies.cs` and are decided from `ICurrentUserService`, so the Admin role override is honoured.
- Checks that depend on the data (for example "only an admin may set this flag on the DTO") stay in the action and return `StatusCode(StatusCodes.Status403Forbidden)`.
- `AuthorizationPolicyTests` fails if a POST/PUT/PATCH/DELETE action has no policy; an intentionally open one must be added to its allow-list with a reason.
- Test permissions with `await PolicyAssert.Forbids(role, typeof(XController), nameof(XController.Action))`; calling the action directly skips authorization.
- Equipment data is scoped by Disaster Response (DR) and location: every read and write must filter by the caller's assigned DRs and locations, and a 403/404 test proves another DR's data is not reachable. Admin and national roles are the only unscoped callers.
- Anything admin/test-only must also return 404 outside its environment (see `TestDataController`).

## Data access
- Read paths use `AsNoTracking()` and filter `!IsHidden` (deleted records are hidden, not removed — see `DeletedItemsController`).
- Reuse shared query helpers for repeated `Include` chains; do not paste another 7-collection Include. Prefer projecting to DTOs in SQL for lists.
- Writes call `SaveChangesAsync(ct)` once; field-level audit is automatic for `AuditableEntity`.

## Validation and errors
- Return `400` with a message naming the field, `404` when missing, `409` for a rule conflict (delete protection, duplicates). Enforce length/range limits so bad input never reaches the database as an exception.
- Uploads: check extension, size and file signature; apply `[EnableRateLimiting(RateLimiting.Heavy)]` to uploads, emails and submissions.
- Record security-relevant actions with `SecurityEventLog`.

## Done means
Tests for success, 403, 404/409 and edge cases (see `testing-standard`), docs updated (see `docs-standard`), full suites green.
