using Dims.Domain.Enums;

namespace Dims.Application.Abstractions;

/// <summary>
/// Who is making the current request. Backed by dev-stub headers for now;
/// swap the implementation for real Entra ID claims later without touching callers.
/// </summary>
public interface ICurrentUserService
{
    string UserName { get; }
    AppRole Role { get; }
    /// <summary>The name of the role: an added role's own name, where <see cref="Role"/> is the built-in one it works like.</summary>
    string RoleName => Role.ToString();
    bool IsAdmin => Role == AppRole.Admin;
    bool CanEdit => Role is AppRole.Admin or AppRole.FullAccess;
    /// <summary>May change equipment records: the editors, a DR user within the DRs they are assigned to, and Logistics Fulfillment staff.</summary>
    bool CanEditEquipment => CanEdit || Role is AppRole.DrUser or AppRole.Logistics;
    /// <summary>The role reaches only the Disaster Responses the person is on: always the DR user, and any role an Admin has made DR only.</summary>
    bool DrOnly => Role == AppRole.DrUser;
    /// <summary>
    /// The role to use for what belongs to the Logistics Fulfillment Center and the other Disaster Responses. Full Access that is DR only has no
    /// more of that than a DR user: it does not work the warehouses, outside places or other DRs' missing stock.
    /// </summary>
    AppRole EquipmentRole => DrOnly && Role == AppRole.FullAccess ? AppRole.DrUser : Role;
    /// <summary>The signed-in person really is an Admin, even when they are acting as another role (see the role override).</summary>
    bool ActualAdmin => Role == AppRole.Admin;
}
