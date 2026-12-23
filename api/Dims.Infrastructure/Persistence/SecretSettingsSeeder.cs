using Dims.Application.Abstractions;
using Dims.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Dims.Infrastructure.Persistence;

/// <summary>Encrypts secret settings that were saved as plain text before secrets were protected. Idempotent.</summary>
public static class SecretSettingsSeeder
{
    /// <summary>Returns how many settings were encrypted.</summary>
    public static async Task<int> EncryptPlaintextAsync(ApplicationDbContext db, ISecretProtector protector, CancellationToken ct = default)
    {
        var rows = (await db.AppSettings.ToListAsync(ct))
            .Where(s => AppSettingKeys.IsSecret(s.Key) && s.Value.Length > 0 && !SecretValue.IsProtected(s.Value))
            .ToList();
        foreach (var row in rows) row.Value = protector.Protect(row.Value);
        if (rows.Count > 0) await db.SaveChangesAsync(ct);
        return rows.Count;
    }
}
