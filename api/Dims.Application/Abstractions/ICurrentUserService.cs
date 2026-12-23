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
    bool IsAdmin => Role == AppRole.Admin;
    bool CanEdit => Role is AppRole.Admin or AppRole.FullAccess;
    /// <summary>May change equipment records: the editors, a DR user within the DRs they are assigned to, and Logistics Fulfillment staff.</summary>
    bool CanEditEquipment => CanEdit || Role is AppRole.DrUser or AppRole.Logistics;
    /// <summary>The signed-in person really is an Admin, even when they are acting as another role (see the role override).</summary>
    bool ActualAdmin => Role == AppRole.Admin;
}
