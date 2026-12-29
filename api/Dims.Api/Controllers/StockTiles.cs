using Dims.Application.Abstractions;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

/// <summary>
/// One kind of equipment on one Disaster Response. Below is the level its stock is under, or null when there is
/// enough and the colour is green.
/// </summary>
public record StockTileDto(int ItemGroupId, string Name, int InStock, int Issued, string Color, int? Below);

/// <summary>
/// The tiles on the Home dashboard and the SitReps screen, one for each item group an Admin has put there. Follows the cloud
/// prototype's inventory tiles (usp_SelectInventoryCounts), except that the colour levels are set by an Admin.
/// </summary>
public static class StockTiles
{
    /// <summary>The colour of a tile whose stock is under none of its levels.</summary>
    public const string Ample = "#107c10";

    /// <summary>A kind with no levels is short only when a Disaster Response has none in stock.</summary>
    private static readonly List<ItemGroupStockLevel> DefaultLevels = [new() { Below = 1, Color = "#d13438" }];

    /// <summary>The tiles of each of these Disaster Responses. The caller has already checked that the user may see them.</summary>
    public static async Task<Dictionary<int, List<StockTileDto>>> ForAsync(IApplicationDbContext db, IReadOnlyCollection<DisasterResponse> drs, bool onSitrep, CancellationToken ct)
    {
        var groups = await db.ItemGroups.AsNoTracking().Include(g => g.StockLevels)
            .Where(g => g.IsActive && (onSitrep ? g.ShowOnSitrep : g.ShowOnDashboard)).OrderBy(g => g.Name).ToListAsync(ct);
        var drIds = drs.Select(d => d.Id).ToList();
        var groupIds = groups.Select(g => g.Id).ToList();
        var counts = await db.InventoryItems.AsNoTracking()
            .Where(i => drIds.Contains(i.DisasterResponseId) && groupIds.Contains(i.ItemType!.ItemGroupId) && i.IsActive && !i.NationalControl
                && (i.Status == ItemStatus.InStock || i.Status == ItemStatus.Issued))
            .GroupBy(i => new { i.DisasterResponseId, i.ItemType!.ItemGroupId, i.Status })
            .Select(g => new { g.Key, Count = g.Count() })
            .ToDictionaryAsync(g => (g.Key.DisasterResponseId, g.Key.ItemGroupId, g.Key.Status), g => g.Count, ct);

        return drs.ToDictionary(d => d.Id, d => groups
            .Select(g => Tile(g, counts.GetValueOrDefault((d.Id, g.Id, ItemStatus.InStock)), counts.GetValueOrDefault((d.Id, g.Id, ItemStatus.Issued))))
            // A closed Disaster Response is not short of what it no longer needs, so it shows only what it still has.
            .Where(t => d.Status == DisasterResponseStatus.Open || t.InStock + t.Issued > 0)
            .ToList());
    }

    private static StockTileDto Tile(ItemGroup group, int inStock, int issued)
    {
        var level = (group.StockLevels.Count > 0 ? group.StockLevels : DefaultLevels).Where(l => inStock < l.Below).MinBy(l => l.Below);
        return new StockTileDto(group.Id, group.Name, inStock, issued, level?.Color ?? Ample, level?.Below);
    }
}
