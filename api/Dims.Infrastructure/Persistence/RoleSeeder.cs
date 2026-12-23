using Dims.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Dims.Infrastructure.Persistence;

/// <summary>
/// Creates the four built-in roles with the access they had before roles were editable. Idempotent: a role that already exists is
/// left exactly as it is, so anything an administrator changed is kept.
/// </summary>
public static class RoleSeeder
{
    private const string FullAccessDescription = "View everything, and create, edit and delete inventory, shipments, issues and returns, vendors, locations, staff, vehicles, hotels and situation reports.";

    /// <summary>The built-in roles: name, description and the access each screen gets (screens not listed get None).</summary>
    public static IReadOnlyList<(string Name, string Description, IReadOnlyDictionary<string, string> Access)> BuiltInDefinitions()
    {
        var admin = Screens.All.ToDictionary(s => s.Key, _ => AccessLevels.Edit);
        var operational = new[]
        {
            "inventory", "shipping-receiving", "issue-return", "vendor-returns", "counts", "locations", "vendors",
            "staff", "vehicles", "hotels", "sitreps", "disaster-responses",
        };
        var fullAccess = operational.ToDictionary(k => k, _ => AccessLevels.Edit);
        fullAccess["home"] = AccessLevels.View;
        fullAccess["reports"] = AccessLevels.View;
        fullAccess["lookups"] = AccessLevels.View;
        var viewer = operational.ToDictionary(k => k, _ => AccessLevels.View);
        viewer["home"] = AccessLevels.View;
        viewer["reports"] = AccessLevels.View;
        viewer["lookups"] = AccessLevels.View;
        // Scoped field user: works the equipment screens for their assigned DRs. Phase 2 tightens this per screen.
        var drUser = new Dictionary<string, string>
        {
            ["home"] = AccessLevels.View,
            ["inventory"] = AccessLevels.Edit,
            ["shipping-receiving"] = AccessLevels.Edit,
            ["issue-return"] = AccessLevels.Edit,
            ["counts"] = AccessLevels.Edit,
        };

        // Logistics Fulfillment Center staff: the same equipment screens as a DR user, across every DR. Receiving is limited to the center by ReceivingRules.
        var logistics = new Dictionary<string, string>(drUser) { ["vendor-returns"] = AccessLevels.Edit, ["locations"] = AccessLevels.View };

        return
        [
            (BuiltInRoles.Admin, "Everything, including managing Users and Roles, Settings and the Logs. Cannot be changed or deleted.", admin),
            (BuiltInRoles.FullAccess, FullAccessDescription, fullAccess),
            (BuiltInRoles.Viewer, "View operational data (inventory, shipments, issues and returns, staff, vehicles, hotels, reports and lookups). No create, edit or delete.", viewer),
            (BuiltInRoles.DrUser, "Work inventory, shipping and receiving, issue and return, and counts for the Disaster Responses they are assigned to. Nothing else.", drUser),
            (BuiltInRoles.Logistics, "Logistics Fulfillment Center staff: see every Disaster Response and work inventory, shipping, issue and return, and counts. Can receive only shipments going to the Logistics Fulfillment Center; a DR user cannot receive those. Nothing else.", logistics),
        ];
    }

    /// <summary>Adds any built-in role that is missing. Returns how many were added.</summary>
    public static async Task<int> EnsureBuiltInAsync(ApplicationDbContext db, CancellationToken ct = default)
    {
        var existing = await db.RoleDefinitions.Select(r => r.Name).ToListAsync(ct);
        var added = 0;
        foreach (var (name, description, access) in BuiltInDefinitions().Where(d => !existing.Contains(d.Name)))
        {
            var role = new RoleDefinition { Name = name, Description = description, IsBuiltIn = true, WarehouseAccess = name is BuiltInRoles.Admin or BuiltInRoles.Logistics };
            foreach (var screen in Screens.All)
                role.ScreenAccess.Add(new RoleScreenAccess
                {
                    ScreenKey = screen.Key,
                    Access = access.TryGetValue(screen.Key, out var level) ? level : AccessLevels.None,
                });
            db.RoleDefinitions.Add(role);
            added++;
        }

        if (added > 0) await db.SaveChangesAsync(ct);
        return added;
    }
}
