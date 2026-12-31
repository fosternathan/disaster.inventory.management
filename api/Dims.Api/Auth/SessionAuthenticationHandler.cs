using Dims.Application.Abstractions;
using System.Security.Claims;
using System.Text.Encodings.Web;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.AspNetCore.Authentication;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Dims.Api.Auth;

/// <summary>
/// Reads the session token that the email sign-in issued (<c>Authorization: Bearer lo_...</c>) and turns it into a signed-in user.
/// The user's current role and active flag are read on every request, so a role change or deactivation applies at once.
/// Requests without such a token are left to the other scheme (Entra ID, when configured).
/// </summary>
public sealed class SessionAuthenticationHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options,
    ILoggerFactory loggerFactory,
    UrlEncoder encoder,
    IApplicationDbContext db,
    IConfiguration configuration)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, loggerFactory, encoder)
{
    public const string SchemeName = "DimsSession";

    private const string BearerPrefix = "Bearer ";

    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        var header = Request.Headers.Authorization.ToString();
        if (!header.StartsWith(BearerPrefix, StringComparison.OrdinalIgnoreCase)) return AuthenticateResult.NoResult();

        var token = header[BearerPrefix.Length..].Trim();
        if (!token.StartsWith(EmailSignInService.TokenPrefix, StringComparison.Ordinal)) return AuthenticateResult.NoResult();

        var hash = EmailSignInService.HashToken(token);
        var now = DateTime.UtcNow;
        // Age counts as well as the stored expiry: for a short time sign-ins were given 30 days, and those must end like any other.
        var oldest = now.AddHours(-EmailSignInService.SessionHours(configuration));
        var session = await db.UserSessions.AsNoTracking().Include(s => s.AppUser).ThenInclude(u => u.AddedRole)
            .FirstOrDefaultAsync(s => s.TokenHash == hash && s.RevokedAtUtc == null && s.ExpiresAtUtc > now && s.CreatedAtUtc > oldest, Context.RequestAborted);
        // A user switched to Microsoft-only loses their email sessions at once, like a deactivated user.
        if (session is null || !session.AppUser.IsActive || !session.AppUser.AllowsEmailSignIn) return AuthenticateResult.Fail("The session is no longer valid.");

        var user = session.AppUser;
        var identity = new ClaimsIdentity(
        [
            new Claim(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new Claim("name", user.DisplayName),
            new Claim("preferred_username", user.Email),
        ], SchemeName);
        await EntraAuth.AddRoleClaimsAsync(identity, user, db, Context.RequestAborted);
        return AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), SchemeName));
    }
}
