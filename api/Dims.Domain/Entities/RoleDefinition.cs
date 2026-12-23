using Dims.Domain.Common;

namespace Dims.Domain.Entities;

/// <summary>
/// A role people can be given, with what it may do on each screen. The four built-in roles (Admin, FullAccess, Viewer, DrUser) are
/// seeded here; administrators can add more. Administrator is protected: it cannot be changed or deleted.
/// </summary>
public class RoleDefinition : AuditableEntity
{
    /// <summary>Unique, human-readable name. The built-in roles keep their names, which the code refers to.</summary>
    public string Name { get; set; } = string.Empty;

    public string Description { get; set; } = string.Empty;

    /// <summary>True for the four roles the app ships with. Their names cannot change, and Administrator cannot be deleted.</summary>
    public bool IsBuiltIn { get; set; }

    /// <summary>
    /// Whether people in this role see and manage warehouse details on a location. An administrator switches it for the Logistics
    /// Fulfillment role; Administrators always have it and no other role can.
    /// </summary>
    public bool WarehouseAccess { get; set; }

    public List<RoleScreenAccess> ScreenAccess { get; set; } = [];
}

/// <summary>What one role may do on one screen: <see cref="AccessLevels"/>.</summary>
public class RoleScreenAccess : AuditableEntity
{
    public int RoleDefinitionId { get; set; }
    public RoleDefinition? RoleDefinition { get; set; }

    /// <summary>A key from <see cref="Screens"/>.</summary>
    public string ScreenKey { get; set; } = string.Empty;

    /// <summary>One of <see cref="AccessLevels"/>.</summary>
    public string Access { get; set; } = AccessLevels.None;
}

/// <summary>What a role may do on a screen: nothing, look only, or look and change.</summary>
public static class AccessLevels
{
    public const string None = "None";
    public const string View = "View";
    public const string Edit = "Edit";

    public static readonly IReadOnlyList<string> All = [None, View, Edit];

    public static bool IsValid(string? value) => value is not null && All.Contains(value);
}

/// <summary>The screens the app has, in menu order. A role's access is set for each of these.</summary>
public static class Screens
{
    public sealed record Screen(string Key, string Name);

    public static readonly IReadOnlyList<Screen> All =
    [
        new("home", "Home"),
        new("inventory", "Inventory"),
        new("shipping-receiving", "Shipping and Receiving"),
        new("issue-return", "Issue and Return"),
        new("vendor-returns", "Return to Vendor"),
        new("counts", "Inventory Counts"),
        new("locations", "Locations"),
        new("vendors", "Vendors"),
        new("staff", "Staff"),
        new("vehicles", "Vehicles"),
        new("hotels", "Hotels"),
        new("sitreps", "Situation Reports"),
        new("disaster-responses", "Disaster Responses"),
        new("reports", "Reports"),
        new("lookups", "Lookups"),
        new("logs", "Audit and Security Logs"),
        new("settings", "Settings"),
        new("users-and-roles", "Users and Roles"),
        new("test-data", "Test and Training Data"),
    ];

    public static bool IsKnown(string key) => All.Any(s => s.Key == key);
}

/// <summary>The names of the built-in roles. Administrator is the protected one.</summary>
public static class BuiltInRoles
{
    public const string Admin = "Admin";
    public const string FullAccess = "FullAccess";
    public const string Viewer = "Viewer";
    public const string DrUser = "DrUser";
    public const string Logistics = "Logistics";

    public static readonly IReadOnlyList<string> All = [Admin, FullAccess, Viewer, DrUser, Logistics];

    public static bool IsBuiltIn(string name) => All.Contains(name, StringComparer.OrdinalIgnoreCase);
}
