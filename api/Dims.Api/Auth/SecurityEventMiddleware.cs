using Dims.Application.Abstractions;
using Dims.Domain.Entities;
using Dims.Infrastructure.Services;

namespace Dims.Api.Auth;

/// <summary>
/// Records every request the API refuses for lack of a valid session (401) or lack of access (403) in the security log, with who
/// asked and where it was going. Sign-in and user changes are recorded by their own services; this covers everything else.
/// </summary>
public sealed class SecurityEventMiddleware(RequestDelegate next, ILogger<SecurityEventMiddleware> logger)
{
    public async Task InvokeAsync(HttpContext context, SecurityEventLog securityLog)
    {
        await next(context);

        var status = context.Response.StatusCode;
        if (status is not (StatusCodes.Status401Unauthorized or StatusCodes.Status403Forbidden)) return;

        var signedIn = context.User.Identity?.IsAuthenticated == true;
        var actor = signedIn ? ClaimsCurrentUserService.EmailOf(context.User) ?? "unknown" : "not signed in";
        // An admin acting as another role is recorded under their own name, with the role they were acting as.
        var acting = context.Request.Headers[ClaimsCurrentUserService.RoleOverrideHeader].FirstOrDefault();
        var asRole = signedIn && !string.IsNullOrWhiteSpace(acting) ? $" as {acting}" : string.Empty;
        var eventType = status == StatusCodes.Status403Forbidden ? SecurityEvents.AccessDenied : SecurityEvents.Unauthorized;
        try
        {
            await securityLog.RecordAsync(eventType, SecurityEvents.OutcomeBlocked, null, actor,
                $"{context.Request.Method} {context.Request.Path} ({status}){asRole}", context.Connection.RemoteIpAddress?.ToString());
        }
        catch (Exception ex)
        {
            // The response has already gone out; a failed log write must not turn into an error for the caller.
            logger.LogError(ex, "Could not write a security log entry for a refused request.");
        }
    }
}
