using Dims.Api.Auth;
using Dims.Infrastructure.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Dims.Api.Controllers;

/// <summary>
/// Sign-in by emailed code, the alternative to Entra ID. Anonymous by design: these are the only endpoints that issue a session.
/// The request step always answers the same way, so it cannot be used to find out which addresses can sign in.
/// </summary>
[ApiController]
[AllowAnonymous]
[AllowDrUser]
[Route("api/auth")]
public class AuthController(EmailSignInService signIn) : ControllerBase
{
    public record RequestCodeDto(string? Email);
    public record SignInWithCodeDto(string? Email, string? Code, bool RememberMe = false);

    /// <summary>The signed-in session. The token is shown only here; the browser keeps it and sends it as a Bearer token.</summary>
    public record SessionDto(string Token, DateTime ExpiresAtUtc, string DisplayName, string Email, string Role);

    public const string CodeRequestedMessage =
        "If that address can sign in to the Disaster Lodging Management System, a code has been emailed to it. The code expires in 10 minutes.";

    /// <summary>Emails a sign-in code to an active user. Answers 202 whether or not a code was sent.</summary>
    [HttpPost("email/code")]
    [EnableRateLimiting(RateLimiting.Heavy)]
    public async Task<IActionResult> RequestCode(RequestCodeDto dto, CancellationToken ct)
    {
        await signIn.RequestCodeAsync(dto.Email ?? string.Empty, ClientIp(), ct, HttpContext?.Request.Headers.Origin.ToString());
        return Accepted(new { message = CodeRequestedMessage });
    }

    /// <summary>Exchanges a correct, unexpired code for a session. A wrong code uses up one of the code's attempts. RememberMe keeps the session for 30 days.</summary>
    [HttpPost("email/sign-in")]
    [EnableRateLimiting(RateLimiting.Heavy)]
    public async Task<ActionResult<SessionDto>> SignInWithCode(SignInWithCodeDto dto, CancellationToken ct)
    {
        var result = await signIn.SignInWithCodeAsync(dto.Email ?? string.Empty, dto.Code ?? string.Empty, ClientIp(), ct, dto.RememberMe);
        if (result is null) return BadRequest("The code is incorrect or has expired. Request a new code and try again.");
        return ToSession(result);
    }

    /// <summary>Ends the session sent with this request. Always 204, even when there was no session to end.</summary>
    [HttpPost("sign-out")]
    public async Task<IActionResult> SignOut(CancellationToken ct)
    {
        const string bearer = "Bearer ";
        var header = Request.Headers.Authorization.ToString();
        if (header.StartsWith(bearer, StringComparison.OrdinalIgnoreCase))
        {
            var token = header[bearer.Length..].Trim();
            if (token.StartsWith(EmailSignInService.TokenPrefix, StringComparison.Ordinal))
                await signIn.SignOutAsync(token, ClientIp(), ct);
        }
        return NoContent();
    }

    private string? ClientIp() => HttpContext?.Connection.RemoteIpAddress?.ToString();

    internal static SessionDto ToSession(EmailSignInService.SignInResult result) =>
        new(result.Token, result.ExpiresAtUtc, result.User.DisplayName, result.User.Email, result.User.Role.ToString());
}
