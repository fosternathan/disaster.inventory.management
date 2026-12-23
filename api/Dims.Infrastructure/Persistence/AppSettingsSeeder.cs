using Dims.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Dims.Infrastructure.Persistence;

/// <summary>Creates a row for every setting the app knows about, so a new key appears on the Settings page without a data migration.</summary>
public static class AppSettingsSeeder
{
    /// <summary>Idempotent: existing rows (and their values) are never touched. Returns how many rows were added.</summary>
    public static async Task<int> EnsureKnownAsync(ApplicationDbContext db, CancellationToken ct = default)
    {
        var existing = (await db.AppSettings.Select(s => s.Key).ToListAsync(ct)).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var missing = AppSettingKeys.Known.Where(k => !existing.Contains(k.Key)).ToList();
        if (missing.Count == 0) return 0;

        db.AppSettings.AddRange(missing.Select(k => new AppSetting { Key = k.Key, Value = string.Empty, Description = k.Description }));
        await db.SaveChangesAsync(ct);
        return missing.Count;
    }
}
