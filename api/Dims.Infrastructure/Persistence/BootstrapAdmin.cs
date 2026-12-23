using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Dims.Infrastructure.Persistence;

/// <summary>
/// Guarantees the bootstrap administrator is an active Admin user in every environment, so a fresh database is never locked
/// out of the Users page that manages access. Runs on every API start, so it also restores the Admin role and active status if
/// they were changed for this address.
/// </summary>
public static class BootstrapAdmin
{
    /// <summary>The built-in bootstrap address, used when no other one is configured (Auth:BootstrapAdminEmail).</summary>
    public const string Email = "nathan.foster@bluegrassdevgroup.com";

    /// <summary>
    /// Creates or updates the bootstrap user (<paramref name="email"/>, or the built-in address when blank) so it is an active
    /// Admin. Returns true if it changed anything.
    /// </summary>
    public static async Task<bool> EnsureAsync(ApplicationDbContext db, string? email = null, CancellationToken ct = default)
    {
        var bootstrap = (string.IsNullOrWhiteSpace(email) ? Email : email.Trim()).ToLowerInvariant();
        var user = await db.AppUsers.FirstOrDefaultAsync(u => u.Email == bootstrap, ct);
        if (user is null)
        {
            db.AppUsers.Add(new AppUser { Email = bootstrap, DisplayName = bootstrap, Role = AppRole.Admin, IsActive = true, SignInMethod = SignInMethod.Either });
        }
        else if (user.Role != AppRole.Admin || !user.IsActive)
        {
            user.Role = AppRole.Admin;
            user.IsActive = true;
        }
        else
        {
            return false;
        }

        await db.SaveChangesAsync(ct);
        return true;
    }
}
