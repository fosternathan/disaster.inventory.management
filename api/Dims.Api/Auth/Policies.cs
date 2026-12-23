using Dims.Application.Abstractions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.DependencyInjection;

namespace Dims.Api.Auth;

/// <summary>
/// The authorization policies controllers declare with <c>[Authorize(Policy = Policies.X)]</c>. An endpoint with no policy only needs a
/// signed-in user with a role (the fallback policy), which is what every read endpoint wants.
/// </summary>
public static class Policies
{
    /// <summary>Admin or FullAccess: may create, change and delete records.</summary>
    public const string CanEdit = "CanEdit";

    /// <summary>Admin, FullAccess or a DR user: may change equipment records (a DR user only inside the DRs they are assigned to).</summary>
    public const string CanEditEquipment = "CanEditEquipment";

    /// <summary>Admin only: administration screens and sensitive actions.</summary>
    public const string Admin = "Admin";

    /// <summary>Adds both policies and the handler that decides them.</summary>
    public static AuthorizationBuilder AddDimsPolicies(this AuthorizationBuilder authorization)
    {
        authorization.Services.AddScoped<IAuthorizationHandler, RoleAuthorizationHandler>();
        return authorization
            .AddPolicy(CanEdit, Build(new CanEditRequirement()))
            .AddPolicy(CanEditEquipment, Build(new CanEditEquipmentRequirement()))
            .AddPolicy(Admin, Build(new AdminRequirement()));
    }

    // The same rules as the fallback policy (a signed-in user who has a role), plus the requirement.
    private static AuthorizationPolicy Build(IAuthorizationRequirement requirement) =>
        new AuthorizationPolicyBuilder(EntraAuth.DimsScheme)
            .RequireAuthenticatedUser()
            .RequireClaim(EntraAuth.AppRoleClaim)
            .AddRequirements(requirement)
            .Build();
}

public sealed class CanEditRequirement : IAuthorizationRequirement;

public sealed class CanEditEquipmentRequirement : IAuthorizationRequirement;

public sealed class AdminRequirement : IAuthorizationRequirement;

/// <summary>
/// Decides both requirements from <see cref="ICurrentUserService"/> rather than from the raw claims, so an Admin who is acting as
/// another role (the role override) is held to that role, exactly as the controllers' own checks used to do.
/// </summary>
public sealed class RoleAuthorizationHandler(ICurrentUserService currentUser) : IAuthorizationHandler
{
    public Task HandleAsync(AuthorizationHandlerContext context)
    {
        foreach (var requirement in context.PendingRequirements.ToList())
        {
            var allowed = requirement switch
            {
                CanEditRequirement => currentUser.CanEdit,
                CanEditEquipmentRequirement => currentUser.CanEditEquipment,
                AdminRequirement => currentUser.IsAdmin,
                _ => (bool?)null,
            };
            if (allowed == true) context.Succeed(requirement);
        }
        return Task.CompletedTask;
    }
}
