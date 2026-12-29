using Dims.Application.Abstractions;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Controllers;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Auth;

/// <summary>
/// Holds a role to what an Admin ticked for it on each screen: View, Add, Edit and Delete. It only refuses; the policies and each
/// controller's own checks still apply. Administrators are never restricted. Registered globally.
/// </summary>
public sealed class ScreenAccessFilter(ICurrentUserService currentUser, IApplicationDbContext db) : IAsyncActionFilter
{
    private static readonly Dictionary<string, string> ScreenOf = new()
    {
        ["Inventory"] = "inventory",
        ["Cases"] = "inventory",
        ["Confirmations"] = "inventory",
        ["ItemNotes"] = "inventory",
        ["Accessories"] = "inventory",
        ["Shipments"] = "shipping-receiving",
        ["ShipperImport"] = "shipping-receiving",
        ["Issues"] = "issue-return",
        ["IssueDocuments"] = "issue-return",
        ["OutsidePlaces"] = "vendor-returns",
        ["Counts"] = "counts",
        ["CountSheets"] = "counts",
        ["Locations"] = "locations",
        ["Vendors"] = "vendors",
        ["Roster"] = "staff",
        ["Staff"] = "staff",
        ["Hotels"] = "hotels",
        ["Vehicles"] = "vehicles",
        ["SitReps"] = "sitreps",
        ["Reports"] = "reports",
        ["DisasterResponses"] = "disaster-responses",
    };

    // Screens whose data no other screen reads, so taking View away also closes reading it. The rest are read while working
    // elsewhere (a shipment needs locations, an issue needs staff), where View only takes the screen off the menu.
    private static readonly HashSet<string> ReadClosed = ["shipping-receiving", "vendor-returns", "counts", "sitreps", "reports"];

    public async Task OnActionExecutionAsync(ActionExecutingContext context, ActionExecutionDelegate next)
    {
        var role = currentUser.Role;
        if (role != AppRole.Admin
            && context.ActionDescriptor is ControllerActionDescriptor action && ScreenOf.TryGetValue(action.ControllerName, out var screen)
            && Needed(action, context.HttpContext.Request.Method, screen) is { } permission)
        {
            var name = currentUser.RoleName;
            var access = await db.RoleScreenAccess.AsNoTracking().Where(a => a.RoleDefinition!.Name == name && a.ScreenKey == screen)
                .Select(a => a.Access).FirstOrDefaultAsync(context.HttpContext.RequestAborted);
            // No row means nothing has been set for this role, so its built-in limits are all there are.
            if (access is not null && !AccessLevels.Allows(access, permission))
            {
                var what = Screens.All.First(s => s.Key == screen).Name;
                context.Result = new ObjectResult($"Your role cannot {permission.ToLowerInvariant()} on {what}. Ask an Administrator.") { StatusCode = StatusCodes.Status403Forbidden };
                return;
            }
        }
        await next();
    }

    /// <summary>Which permission a request needs, or null when it needs none. A POST about something that exists changes it.</summary>
    internal static string? Needed(ControllerActionDescriptor action, string method, string screen) => method switch
    {
        "GET" or "HEAD" => ReadClosed.Contains(screen) ? AccessLevels.View : null,
        "DELETE" => AccessLevels.Delete,
        "PUT" or "PATCH" => AccessLevels.Edit,
        _ => ChangesExisting(action.AttributeRouteInfo?.Template ?? string.Empty) ? AccessLevels.Edit : AccessLevels.Add,
    };

    private static bool ChangesExisting(string template) =>
        template.Replace("{drId:int}", string.Empty).Contains("id", StringComparison.OrdinalIgnoreCase) && template.Replace("{drId:int}", string.Empty).Contains('{')
        || template.EndsWith("/return", StringComparison.Ordinal);
}
