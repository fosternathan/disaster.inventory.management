using Dims.Application.Abstractions;
using Microsoft.EntityFrameworkCore;

namespace Dims.Infrastructure.Services;

/// <inheritdoc />
public sealed class DrAccessScope(IApplicationDbContext db, ICurrentUserService currentUser) : IDrAccessScope
{
    private IReadOnlyList<int>? _assigned;

    // Only the DR-only role is limited to assigned DRs; Admin, FullAccess, Viewer and Logistics Fulfillment work across every DR.
    // An Admin acting as a DR user (the role switcher) can still reach every DR without being assigned to it, so they can see what a
    // DR user sees in any DR. Everything else about the role (what they may edit or receive) is the DR user's.
    public bool SeesAll => currentUser.ActualAdmin || currentUser.Role != Dims.Domain.Enums.AppRole.DrUser;

    public async Task<IReadOnlyList<int>> AssignedDrIdsAsync(CancellationToken ct)
    {
        if (SeesAll) return [];
        // Assignments are keyed by lower-case sign-in email, which is the user name the session and Entra sign-ins both resolve to.
        var email = currentUser.UserName.Trim().ToLowerInvariant();
        return _assigned ??= await db.DisasterResponseUsers.AsNoTracking()
            .Where(u => u.UserEmail == email)
            .Select(u => u.DisasterResponseId)
            .ToListAsync(ct);
    }

    public async Task<bool> HasWarehouseAccessAsync(CancellationToken ct) =>
        currentUser.IsAdmin || (currentUser.Role == Dims.Domain.Enums.AppRole.Logistics
            && await db.RoleDefinitions.AsNoTracking().AnyAsync(r => r.Name == Dims.Domain.Entities.BuiltInRoles.Logistics && r.WarehouseAccess, ct));

    public async Task<bool> IsLeadAsync(int disasterResponseId, CancellationToken ct)
    {
        var email = currentUser.UserName.Trim().ToLowerInvariant();
        return await db.DisasterResponseUsers.AsNoTracking().AnyAsync(u => u.DisasterResponseId == disasterResponseId && u.UserEmail == email && u.IsLead, ct);
    }

    public async Task<bool> HasAsync(int disasterResponseId, Dims.Domain.Enums.DrPermission permission, CancellationToken ct)
    {
        if (currentUser.Role != Dims.Domain.Enums.AppRole.DrUser) return true;
        var email = currentUser.UserName.Trim().ToLowerInvariant();
        var member = await db.DisasterResponseUsers.AsNoTracking().FirstOrDefaultAsync(u => u.DisasterResponseId == disasterResponseId && u.UserEmail == email, ct);
        // An Admin acting as a DR user without being on the DR keeps full access; anyone else not on the DR has none.
        if (member is null) return currentUser.ActualAdmin;
        if (member.IsLead) return true;
        return permission switch
        {
            Dims.Domain.Enums.DrPermission.Inventory => member.CanInventory,
            Dims.Domain.Enums.DrPermission.Shipping => member.CanShip,
            Dims.Domain.Enums.DrPermission.Receiving => member.CanReceive,
            Dims.Domain.Enums.DrPermission.Issuing => member.CanIssue,
            _ => false,
        };
    }

    public async Task<bool> CanAccessAsync(int disasterResponseId, CancellationToken ct) =>
        SeesAll || (await AssignedDrIdsAsync(ct)).Contains(disasterResponseId);
}
