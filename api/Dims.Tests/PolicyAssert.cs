using System.Reflection;
using System.Security.Claims;
using Dims.Api.Auth;
using Dims.Application.Abstractions;
using Dims.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.DependencyInjection;

namespace Dims.Tests;

/// <summary>
/// Evaluates the authorization policy declared on a controller action for a role, the way the request pipeline does before the
/// action runs. Calling an action directly skips that step, so permission tests go through here instead.
/// </summary>
internal static class PolicyAssert
{
    /// <summary>The policy name an action requires (on the action, else on its controller), or null when it needs only a signed-in user.</summary>
    public static string? PolicyOf(Type controller, string action)
    {
        var methods = controller.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
            .Where(m => m.Name == action).ToList();
        Assert.NotEmpty(methods);
        var method = methods[0];
        return PolicyOf(method);
    }

    public static string? PolicyOf(MethodInfo method) =>
        (method.GetCustomAttribute<AuthorizeAttribute>() ?? method.DeclaringType!.GetCustomAttribute<AuthorizeAttribute>())?.Policy;

    /// <summary>Whether <paramref name="role"/> passes the named policy (null policy: any signed-in role passes).</summary>
    public static async Task<bool> PassesAsync(AppRole role, string? policy)
    {
        if (policy is null) return true;

        var services = new ServiceCollection();
        services.AddLogging();
        services.AddAuthorizationBuilder().AddDimsPolicies();
        services.AddScoped<ICurrentUserService>(_ => new TestCurrentUser(role));
        await using var provider = services.BuildServiceProvider();
        await using var scope = provider.CreateAsyncScope();

        var principal = new ClaimsPrincipal(new ClaimsIdentity([new Claim(EntraAuth.AppRoleClaim, role.ToString())], "test"));
        var result = await scope.ServiceProvider.GetRequiredService<IAuthorizationService>().AuthorizeAsync(principal, null, policy);
        return result.Succeeded;
    }

    /// <summary>The action is refused to <paramref name="role"/> (the request would get a 403).</summary>
    public static async Task Forbids(AppRole role, Type controller, string action)
    {
        var policy = PolicyOf(controller, action);
        Assert.True(policy is not null && !await PassesAsync(role, policy), $"{controller.Name}.{action} should be forbidden to {role}.");
    }

    /// <summary>The action is allowed to <paramref name="role"/> by its policy.</summary>
    public static async Task Allows(AppRole role, Type controller, string action) =>
        Assert.True(await PassesAsync(role, PolicyOf(controller, action)), $"{controller.Name}.{action} should be allowed for {role}.");
}
