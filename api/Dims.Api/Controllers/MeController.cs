using Dims.Api.Auth;
using Dims.Application.Abstractions;
using Microsoft.AspNetCore.Mvc;

namespace Dims.Api.Controllers;

/// <summary>
/// The signed-in user and the role the API resolved for them (from the Settings groups/admin list).
/// <c>Role</c> is the effective role; <c>ActualRole</c> ignores the Development/Test admin role override.
/// </summary>
[ApiController]
[AllowDrUser]
[Route("api/me")]
public class MeController(ICurrentUserService currentUser, IDrAccessScope scope) : ControllerBase
{
    /// <summary>DisplayName is the name on the account (Entra or the Users page), falling back to the email.</summary>
    public record MeDto(string UserName, string DisplayName, string Role, string ActualRole);

    [HttpGet]
    public MeDto Get() => new(
        currentUser.UserName,
        User.FindFirst("name")?.Value ?? currentUser.UserName,
        currentUser.Role.ToString(),
        User.FindFirst(EntraAuth.AppRoleClaim)?.Value ?? currentUser.Role.ToString());

    public record WarehouseAccessDto(bool Allowed);

    /// <summary>Asked separately from the profile so it follows an Admin's "act as" role and a change to the role's switch.</summary>
    [HttpGet("warehouse-access")]
    public async Task<WarehouseAccessDto> GetWarehouseAccess(CancellationToken ct) => new(await scope.HasWarehouseAccessAsync(ct));
}
