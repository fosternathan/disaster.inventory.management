using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;

namespace Dims.Api.Auth;

public static class RateLimiting
{
    /// <summary>Name of the stricter policy for uploads, emailing and submissions (apply with <c>[EnableRateLimiting]</c>).</summary>
    public const string Heavy = "heavy";

    public const int DefaultRequestsPerMinute = 600;
    public const int DefaultHeavyRequestsPerMinute = 30;

    /// <summary>
    /// Who a request counts against: the signed-in user, otherwise the caller's address. Behind the Container Apps proxy that
    /// address is the proxy's, so anonymous requests share one bucket; they are rejected with 401 anyway and never take a
    /// signed-in user's allowance.
    /// </summary>
    public static string KeyFor(HttpContext context)
    {
        var user = context.User;
        if (user.Identity?.IsAuthenticated == true)
        {
            var name = user.FindFirst("preferred_username")?.Value ?? user.FindFirst("name")?.Value
                ?? user.FindFirst("http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier")?.Value ?? user.Identity.Name;
            if (!string.IsNullOrWhiteSpace(name)) return "user:" + name.Trim().ToLowerInvariant();
        }

        return "ip:" + (context.Connection.RemoteIpAddress?.ToString() ?? "unknown");
    }

    /// <summary>
    /// Limits every request per user per minute, with a stricter <see cref="Heavy"/> policy for expensive endpoints. Over the
    /// limit the API answers 429. Tune with RateLimiting:RequestsPerMinute and RateLimiting:HeavyRequestsPerMinute.
    /// </summary>
    public static IServiceCollection AddDimsRateLimiting(this IServiceCollection services, IConfiguration configuration)
    {
        var perMinute = Math.Max(1, configuration.GetValue("RateLimiting:RequestsPerMinute", DefaultRequestsPerMinute));
        var heavyPerMinute = Math.Max(1, configuration.GetValue("RateLimiting:HeavyRequestsPerMinute", DefaultHeavyRequestsPerMinute));

        FixedWindowRateLimiterOptions Window(int permits) => new() { PermitLimit = permits, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 };

        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(context =>
                RateLimitPartition.GetFixedWindowLimiter(KeyFor(context), _ => Window(perMinute)));
            options.AddPolicy(Heavy, context =>
                RateLimitPartition.GetFixedWindowLimiter(KeyFor(context), _ => Window(heavyPerMinute)));
        });
        return services;
    }
}
