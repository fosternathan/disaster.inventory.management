using Dims.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using static Dims.Domain.Entities.AppSettingKeys;

namespace Dims.Infrastructure.Persistence;

/// <summary>
/// Fills in the EmailFrom setting from configuration (Email:FromAddress) when it is blank.
/// Only a blank setting is written, so an address an admin has entered on the Settings page is never overwritten. The SMTP and
/// settings for sending are not seeded here: they come from Key Vault (see AppSecrets).
/// </summary>
public static class EmailSettingsSeeder
{
    /// <param name="fromAddress">Sender address to seed; blank to leave EmailFrom alone.</param>
    /// <returns>True if anything changed.</returns>
    public static async Task<bool> EnsureAsync(ApplicationDbContext db, string? fromAddress, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(fromAddress)) return false;

        var existing = await db.AppSettings.FirstOrDefaultAsync(s => s.Key == EmailFrom, ct);
        if (existing is not null)
        {
            if (!string.IsNullOrWhiteSpace(existing.Value)) return false;
            existing.Value = fromAddress.Trim();
        }
        else
        {
            var description = Known.FirstOrDefault(k => k.Key == EmailFrom).Description ?? string.Empty;
            db.AppSettings.Add(new AppSetting { Key = EmailFrom, Value = fromAddress.Trim(), Description = description });
        }

        await db.SaveChangesAsync(ct);
        return true;
    }
}
