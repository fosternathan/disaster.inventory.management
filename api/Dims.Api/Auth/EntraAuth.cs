using System.Security.Claims;
using Dims.Application.Abstractions;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using Microsoft.Identity.Web;

namespace Dims.Api.Auth;

public static class EntraAuth
{
    /// <summary>Claim added by <see cref="AppRoleClaimsTransformation"/> (or by a session) holding the resolved <see cref="AppRole"/>.</summary>
    public const string AppRoleClaim = "dims_role";

    /// <summary>The name of the added role the person holds. Absent for a built-in role, whose name is <see cref="AppRoleClaim"/>.</summary>
    public const string AddedRoleClaim = "dims_added_role";

    /// <summary>Claims holding the names of the roles an Admin has made DR only, one each, read from the database on every request.</summary>
    public const string DrOnlyRoleClaim = "dims_dr_only_role";

    /// <summary>Adds every role claim for a person. Needs <see cref="AppUser.AddedRole"/> loaded.</summary>
    public static Task AddRoleClaimsAsync(ClaimsIdentity identity, AppUser user, IApplicationDbContext db, CancellationToken ct = default)
    {
        identity.AddClaim(new Claim(AppRoleClaim, user.Role.ToString()));
        if (user.AddedRole is not null) identity.AddClaim(new Claim(AddedRoleClaim, user.AddedRole.Name));
        return AddDrOnlyRolesAsync(identity, db, ct);
    }

    /// <summary>
    /// Adds <see cref="DrOnlyRoleClaim"/>s. All of them rather than only the person's own, because an Admin can act as another role.
    /// </summary>
    public static async Task AddDrOnlyRolesAsync(ClaimsIdentity identity, IApplicationDbContext db, CancellationToken ct = default)
    {
        foreach (var name in await db.RoleDefinitions.AsNoTracking().Where(r => r.DrOnly).Select(r => r.Name).ToListAsync(ct))
            identity.AddClaim(new Claim(DrOnlyRoleClaim, name));
    }

    /// <summary>The scheme name the Entra ID bearer tokens are read with (set up by Microsoft.Identity.Web).</summary>
    public const string EntraScheme = "Bearer";

    /// <summary>The scheme every endpoint authenticates with. It forwards each request to the session or the Entra ID scheme.</summary>
    public const string DimsScheme = "Dims";

    /// <summary>True when Entra ID sign-in is configured (AzureAd:ClientId is set). Email sign-in is always available.</summary>
    public static bool IsConfigured(IConfiguration configuration) =>
        !string.IsNullOrWhiteSpace(configuration["AzureAd:ClientId"]);

    public static void AddDimsAuth(this WebApplicationBuilder builder)
    {
        var services = builder.Services;
        var entra = IsConfigured(builder.Configuration);

        if (entra)
        {
            services.AddMicrosoftIdentityWebApiAuthentication(builder.Configuration, "AzureAd");
            services.AddScoped<IClaimsTransformation, AppRoleClaimsTransformation>();
        }

        // Two ways in, one rule: a request with a session token (issued by the emailed code) uses the session; anything else uses
        // Entra ID when it is configured. Both end in the same role claim, so the rest of the API does not care how the user signed in.
        services.AddAuthentication(DimsScheme)
            .AddPolicyScheme(DimsScheme, "Disaster Inventory Management System sign-in", options =>
                options.ForwardDefaultSelector = context => SchemeFor(context.Request.Headers.Authorization.ToString(), entra))
            .AddScheme<AuthenticationSchemeOptions, SessionAuthenticationHandler>(SessionAuthenticationHandler.SchemeName, _ => { });

        // Every endpoint needs a signed-in user who maps to a role (an active user on the Users page, or a DR user group member).
        // CanEdit and Admin are declared on controller actions with [Authorize(Policy = ...)]; see Policies.
        services.AddAuthorizationBuilder().SetFallbackPolicy(new AuthorizationPolicyBuilder(DimsScheme)
            .RequireAuthenticatedUser()
            .RequireClaim(AppRoleClaim)
            .Build())
            .AddDimsPolicies();

        services.AddScoped<ICurrentUserService, ClaimsCurrentUserService>();
    }

    /// <summary>The scheme that reads a request's credentials: a session token, or an Entra ID bearer token when Entra is configured.</summary>
    public static string SchemeFor(string authorizationHeader, bool entraConfigured)
    {
        const string bearer = "Bearer ";
        if (authorizationHeader.StartsWith(bearer, StringComparison.OrdinalIgnoreCase)
            && authorizationHeader[bearer.Length..].Trim().StartsWith(EmailSignInService.TokenPrefix, StringComparison.Ordinal))
            return SessionAuthenticationHandler.SchemeName;
        return entraConfigured ? EntraScheme : SessionAuthenticationHandler.SchemeName;
    }
}

/// <summary>
/// Maps a validated Entra token to an app role. A user on the Users page (matched by sign-in name / UPN) gets that user's role, or
/// no access when the user is deactivated. Everyone else gets no role claim and is rejected by the fallback policy.
/// </summary>
public class AppRoleClaimsTransformation(IApplicationDbContext db) : IClaimsTransformation
{
    public async Task<ClaimsPrincipal> TransformAsync(ClaimsPrincipal principal)
    {
        if (principal.Identity is not ClaimsIdentity { IsAuthenticated: true } identity
            || identity.HasClaim(c => c.Type == EntraAuth.AppRoleClaim))
            return principal;

        var emails = Identities(principal).ToList();
        var users = emails.Count == 0
            ? new List<AppUser>()
            : await db.AppUsers.AsNoTracking().Include(u => u.AddedRole).Where(u => emails.Contains(u.Email)).ToListAsync();

        if (Match(principal, users) is { } user) await EntraAuth.AddRoleClaimsAsync(identity, user, db);
        return principal;
    }

    /// <summary>
    /// Sign-in names the user may be known by. The "email" claim is deliberately not used: it is not verified and can be set on
    /// guest or external accounts, which would allow impersonating a user.
    /// </summary>
    private static IEnumerable<string> Identities(ClaimsPrincipal principal) =>
        principal.FindAll("preferred_username").Select(c => c.Value)
            .Concat(principal.FindAll(System.Security.Claims.ClaimTypes.Upn).Select(c => c.Value))
            .Concat(principal.FindAll("upn").Select(c => c.Value))
            .Where(v => !string.IsNullOrWhiteSpace(v))
            .Select(v => v.Trim().ToLowerInvariant())
            .Distinct();

    /// <summary>The role for an Entra ID principal, or null for no access. Pure, so it can be tested without a database.</summary>
    public static AppRole? Resolve(ClaimsPrincipal principal, IEnumerable<AppUser> users) => Match(principal, users)?.Role;

    private static AppUser? Match(ClaimsPrincipal principal, IEnumerable<AppUser> users)
    {
        var names = Identities(principal).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var match = users.FirstOrDefault(u => names.Contains(u.Email));
        // A deactivated user is refused outright.
        // A user set to sign in by email only cannot use Microsoft, even with a valid Entra token.
        return match is { IsActive: true, AllowsEntraSignIn: true } ? match : null;
    }
}

public class ClaimsCurrentUserService : ICurrentUserService
{
    public const string RoleOverrideHeader = "X-Role-Override";

    /// <summary>Who is recorded as the author of changes made with no web request, such as the mailbox import.</summary>
    public const string SystemUserName = "Mailbox Import";

    private readonly IHttpContextAccessor _accessor;
    private readonly IHostEnvironment _environment;

    // The claims are read on every access, not once in the constructor: this service can be created before the authentication
    // step has attached the signed-in user to the request, and a constructor snapshot would treat every user as an anonymous Viewer.
    public ClaimsCurrentUserService(IHttpContextAccessor accessor, IHostEnvironment environment)
    {
        _accessor = accessor;
        _environment = environment;
    }

    public string UserName
    {
        get
        {
            var user = _accessor.HttpContext?.User;
            return (user is null ? null : EmailOf(user)) ?? user?.FindFirstValue("name")
                ?? (_accessor.HttpContext is null ? SystemUserName : "unknown");
        }
    }

    /// <summary>The actual role from the sign-in, before any testing override.</summary>
    private AppRole ActualRole =>
        Enum.TryParse<AppRole>(_accessor.HttpContext?.User?.FindFirstValue(EntraAuth.AppRoleClaim), out var r) ? r : AppRole.Viewer;

    public AppRole Role
    {
        get
        {
            var role = ActualRole;
            // An Admin may act as another role (the Test role switcher), in every environment. The request names the role; only an
            // Admin can do this, and the audit trail still records the person by their own name.
            var requested = _accessor.HttpContext?.Request.Headers[RoleOverrideHeader].FirstOrDefault();
            if (role == AppRole.Admin && Enum.TryParse<AppRole>(requested, ignoreCase: true, out var overridden))
                role = overridden;
            return role;
        }
    }

    // An Admin acting as another role takes that role's name; only built-in roles can be acted as.
    public string RoleName => (ActualAdmin ? null : _accessor.HttpContext?.User?.FindFirstValue(EntraAuth.AddedRoleClaim)) ?? Role.ToString();

    public bool ActualAdmin => ActualRole == AppRole.Admin;

    public bool DrOnly
    {
        get
        {
            var role = Role;
            return role == AppRole.DrUser || (role != AppRole.Admin && _accessor.HttpContext?.User?.HasClaim(EntraAuth.DrOnlyRoleClaim, RoleName) == true);
        }
    }

    public static string? EmailOf(ClaimsPrincipal p) =>
        p.FindFirstValue("preferred_username") ?? p.FindFirstValue(ClaimTypes.Email) ?? p.FindFirstValue("email") ?? p.FindFirstValue(ClaimTypes.Upn);
}
