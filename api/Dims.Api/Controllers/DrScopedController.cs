using Dims.Application.Abstractions;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

/// <summary>
/// Base for the controllers under <c>api/disaster-responses/{drId}/...</c>. A DR the user may not reach answers 404, the same as one
/// that does not exist, so ids cannot be probed. The DR user role may use these endpoints (inside its assigned DRs); the write
/// endpoints add the CanEditEquipment policy.
/// </summary>
[Auth.AllowDrUser]
public abstract class DrScopedController(IApplicationDbContext db, IDrAccessScope scope) : ControllerBase
{
    protected IApplicationDbContext Db { get; } = db;

    /// <summary>A 403 for a DR user who lacks this permission on the DR, or null when they have it. Call after <see cref="CanUseDrAsync"/>.</summary>
    protected async Task<ObjectResult?> LackingAsync(int drId, Dims.Domain.Enums.DrPermission permission, CancellationToken ct)
    {
        if (await scope.HasAsync(drId, permission, ct)) return null;
        var what = permission switch
        {
            Dims.Domain.Enums.DrPermission.Inventory => "change inventory",
            Dims.Domain.Enums.DrPermission.Shipping => "ship equipment",
            Dims.Domain.Enums.DrPermission.Receiving => "receive shipments",
            _ => "issue equipment",
        };
        return StatusCode(StatusCodes.Status403Forbidden, $"You do not have permission to {what} on this Disaster Response. Ask the DR Lead.");
    }

    /// <summary>The ids of the DRs the user is limited to, or null when they are not limited (every role but the DR user), for the all-DRs lists.</summary>
    protected async Task<int[]?> ReachableDrIdsAsync(CancellationToken ct) => scope.SeesAll ? null : (await scope.AssignedDrIdsAsync(ct)).ToArray();

    /// <summary>True when the DR exists and the user may work in it.</summary>
    protected async Task<bool> CanUseDrAsync(int drId, CancellationToken ct) =>
        await scope.CanAccessAsync(drId, ct) && await Db.DisasterResponses.AnyAsync(d => d.Id == drId, ct);

    protected static string? FirstError<T>(FluentValidation.IValidator<T> validator, T dto) =>
        validator.Validate(dto) is { IsValid: false } result ? result.Errors[0].ErrorMessage : null;

    protected static string Clean(string? value) => value?.Trim() ?? string.Empty;
}
