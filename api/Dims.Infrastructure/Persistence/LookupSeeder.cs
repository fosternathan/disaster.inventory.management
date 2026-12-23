using Dims.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Dims.Infrastructure.Persistence;

public static class LookupSeeder
{
    /// <summary>Idempotently creates any built-in lookup value that has no row yet (never touches existing rows).</summary>
    public static async Task EnsureDefaultsAsync(ApplicationDbContext db, CancellationToken ct = default)
    {
        var existing = (await db.LookupValues.Select(l => new { l.Category, l.Code }).ToListAsync(ct))
            .Select(l => (l.Category, l.Code)).ToHashSet();
        var sort = new Dictionary<LookupCategory, int>();
        var added = false;
        foreach (var (category, code, name) in LookupDefaults.All)
        {
            sort[category] = sort.GetValueOrDefault(category) + 10;
            if (existing.Contains((category, code))) continue;
            db.LookupValues.Add(new LookupValue
            {
                Category = category,
                Code = code,
                Name = name,
                SortOrder = sort[category],
                IsActive = true,
            });
            added = true;
        }
        if (added) await db.SaveChangesAsync(ct);
    }
}
