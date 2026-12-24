using Dims.Domain.Common;

namespace Dims.Domain.Entities;

/// <summary>The lookup lists admins can manage. Stored as the enum name.</summary>
public enum LookupCategory
{
    State,
    ShippingCarrier,
    SimCarrier,
    ReturnMethod,
    // From the cloud prototype Lookups table: the pick lists staff, issue and vehicle records use.
    Activity,
    FunctionalGroup,
    PersonnelClass,
    StaffPosition,
    StaffingCategory,
    VehicleColor,
    DocumentType,
    // What can go with an item (mouse, charger...), offered as ticks on an inventory item.
    Accessory,
}

/// <summary>
/// One selectable value in an admin-managed lookup list. Rows are never hard-deleted: "deleting" sets
/// <see cref="IsActive"/> to false, which hides the value from new selections while existing records that
/// reference it keep working. <see cref="Code"/> is the stable key records store (for the built-in values, the name the
/// application logic refers to); it is fixed at creation, while admins manage the display name, order and visibility.
/// Admins can add values to every list. Records store the Code.
/// </summary>
public class LookupValue : AuditableEntity
{
    public LookupCategory Category { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;
}
