using Dims.Application.Abstractions;
using Dims.Domain.Enums;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Controllers;
using Microsoft.AspNetCore.Mvc.Filters;

namespace Dims.Api.Auth;

/// <summary>Marks a controller or action that the DR-only role may call. Everything else is denied to them.</summary>
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method)]
public sealed class AllowDrUserAttribute : Attribute;

/// <summary>
/// Default-deny for <see cref="AppRole.DrUser"/> and <see cref="AppRole.Logistics"/> (the equipment-only roles): other roles can read
/// most endpoints, so they must not inherit that. Registered globally; only endpoints marked <see cref="AllowDrUserAttribute"/> pass.
/// </summary>
public sealed class DrUserAccessFilter(ICurrentUserService currentUser) : IActionFilter
{
    public void OnActionExecuting(ActionExecutingContext context)
    {
        if (currentUser.Role is not (AppRole.DrUser or AppRole.Logistics)) return;

        var allowed = context.ActionDescriptor is ControllerActionDescriptor d
            && (d.MethodInfo.IsDefined(typeof(AllowDrUserAttribute), true)
                || d.ControllerTypeInfo.IsDefined(typeof(AllowDrUserAttribute), true));
        if (!allowed) context.Result = new StatusCodeResult(StatusCodes.Status403Forbidden);
    }

    public void OnActionExecuted(ActionExecutedContext context) { }
}
