namespace Dims.Application.Abstractions;

/// <summary>
/// Which Disaster Responses the signed-in user may work with. Administrators, Full Access and Viewer users see every DR; a DR user sees only the DRs they are
/// assigned to (see DisasterResponseUser). Every query over DR-scoped equipment data goes through this, so another DR's records
/// cannot be reached by guessing an id.
/// </summary>
public interface IDrAccessScope
{
    /// <summary>True when the user is not limited to assigned DRs (every role except the DR user).</summary>
    bool SeesAll { get; }

    /// <summary>The ids of the DRs the user is assigned to. Empty for a user who is not limited; check <see cref="SeesAll"/> first.</summary>
    Task<IReadOnlyList<int>> AssignedDrIdsAsync(CancellationToken ct);

    /// <summary>True when the user may work with this DR.</summary>
    Task<bool> CanAccessAsync(int disasterResponseId, CancellationToken ct);

    /// <summary>
    /// True when the user holds this permission on the DR. Only a DR user is limited per DR (by the flags set on their assignment; a DR Lead
    /// has all of them); every other role is decided by the role alone.
    /// </summary>
    Task<bool> HasAsync(int disasterResponseId, Dims.Domain.Enums.DrPermission permission, CancellationToken ct);

    /// <summary>True when the user may see and manage warehouse details: an Administrator, or Logistics Fulfillment while its role has that switched on.</summary>
    Task<bool> HasWarehouseAccessAsync(CancellationToken ct);

    /// <summary>True when the user is the DR Lead of this DR.</summary>
    Task<bool> IsLeadAsync(int disasterResponseId, CancellationToken ct);
}
