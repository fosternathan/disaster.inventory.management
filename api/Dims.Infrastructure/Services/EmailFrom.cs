using Dims.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;

namespace Dims.Infrastructure.Services;

/// <summary>The address the app sends mail from: the EmailFrom setting, else the Email:FromAddress configuration value.</summary>
public static class EmailFrom
{
    public static async Task<string> AddressAsync(IQueryable<AppSetting> settings, IConfiguration configuration, CancellationToken ct)
    {
        var configured = await settings.AsNoTracking().Where(s => s.Key == AppSettingKeys.EmailFrom)
            .Select(s => s.Value).FirstOrDefaultAsync(ct);
        if (!string.IsNullOrWhiteSpace(configured)) return configured.Trim();
        return configuration["Email:FromAddress"]?.Trim() ?? throw new InvalidOperationException("The EmailFrom setting has not been set.");
    }
}
