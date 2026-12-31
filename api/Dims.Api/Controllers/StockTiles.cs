using System.Linq.Expressions;
using Dims.Application.Abstractions;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

/// <summary>
/// One kind of equipment on one Disaster Response or in one warehouse. Below is the level its stock is under, or null when there is
/// enough and the color is green. Issued is null for a warehouse: issued equipment is with a person, not at a location.
/// </summary>
public record StockTileDto(int ItemGroupId, string Name, int InStock, int? Issued, string Color, int? Below);

/// <summary>
/// The tiles on the Home dashboard and the SitReps screen, one for each item group an Admin has put there. Follows the cloud
/// prototype's inventory tiles (usp_SelectInventoryCounts), except that the color levels are set by an Admin.
/// </summary>
public static class StockTiles
{
    /// <summary>The color of a tile whose stock is under none of its levels.</summary>
    public const string Ample = "#107c10";

    /// <summary>A kind with no levels is short only when a Disaster Response has none in stock.</summary>
    private static readonly List<ItemGroupStockLevel> DefaultLevels = [new() { Below = 1, Color = "#d13438" }];

    /// <summary>Not on the warehouse's shelf. What is there is on no Disaster Response, though it keeps the last one until it ships again.</summary>
    public static readonly Expression<Func<InventoryItem, bool>> NotAtWarehouse = i => i.Location == null || !i.Location.IsLogisticsCenter;

    /// <summary>
    /// Equipment that is on its Disaster Response: in stock at one of its locations, or issued. What was sent back keeps its old
    /// Disaster Response after the warehouse receives it, until it ships again, and is the warehouse's stock until then.
    /// </summary>
    public static readonly Expression<Func<InventoryItem, bool>> OnDr = i => i.IsActive && !i.NationalControl
        && (i.Status == ItemStatus.Issued || (i.Status == ItemStatus.InStock && (i.Location == null || !i.Location.IsLogisticsCenter)));

    /// <summary>
    /// The item types each of these Disaster Responses has, or once had: recorded there, issued there or sent from there. Something
    /// still on its way does not count.
    /// </summary>
    public static async Task<HashSet<(int DrId, int ItemTypeId)>> EverHeldAsync(IApplicationDbContext db, IReadOnlyCollection<int> drIds, CancellationToken ct)
    {
        var recorded = await db.InventoryItems.AsNoTracking().Where(i => drIds.Contains(i.DisasterResponseId) && i.Status != ItemStatus.InTransit)
            .Select(i => new { DrId = i.DisasterResponseId, i.ItemTypeId }).Distinct().ToListAsync(ct);
        // Equipment sent on, or taken back by the warehouse and sent to another Disaster Response, is recorded there now.
        var issued = await db.IssueRecords.AsNoTracking().Where(r => drIds.Contains(r.DisasterResponseId))
            .Select(r => new { DrId = r.DisasterResponseId, r.Item!.ItemTypeId }).Distinct().ToListAsync(ct);
        var sent = db.ShipmentCases.AsNoTracking().Where(c => c.IsShipped && c.Shipment!.FromLocation!.DisasterResponseId != null
            && drIds.Contains(c.Shipment.FromDisasterResponseId ?? c.Shipment.DisasterResponseId));
        var cases = await sent.Select(c => new { DrId = c.Shipment!.FromDisasterResponseId ?? c.Shipment.DisasterResponseId, c.CaseItem!.ItemTypeId }).Distinct().ToListAsync(ct);
        var packed = await sent.SelectMany(c => c.Items, (c, l) => new { DrId = c.Shipment!.FromDisasterResponseId ?? c.Shipment.DisasterResponseId, l.Item!.ItemTypeId }).Distinct().ToListAsync(ct);
        return recorded.Concat(issued).Concat(cases).Concat(packed).Select(x => (x.DrId, x.ItemTypeId)).ToHashSet();
    }

    /// <summary>The dashboard tiles of each of these Disaster Responses: only the kinds it has or once had, so one it never had is not shown as out.</summary>
    public static async Task<Dictionary<int, List<StockTileDto>>> ForDashboardAsync(
        IApplicationDbContext db, IReadOnlyCollection<DisasterResponse> drs, IReadOnlySet<(int DrId, int ItemTypeId)> everHeld, CancellationToken ct)
    {
        var typeIds = everHeld.Select(h => h.ItemTypeId).Distinct().ToList();
        var groupOf = await db.ItemTypes.AsNoTracking().Where(t => typeIds.Contains(t.Id)).ToDictionaryAsync(t => t.Id, t => t.ItemGroupId, ct);
        var held = everHeld.Select(h => (h.DrId, GroupId: groupOf[h.ItemTypeId])).ToHashSet();
        return (await ForAsync(db, drs, onSitrep: false, ct)).ToDictionary(d => d.Key, d => d.Value.Where(t => held.Contains((d.Key, t.ItemGroupId))).ToList());
    }

    /// <summary>The tiles of each of these Disaster Responses. The caller has already checked that the user may see them.</summary>
    public static async Task<Dictionary<int, List<StockTileDto>>> ForAsync(IApplicationDbContext db, IReadOnlyCollection<DisasterResponse> drs, bool onSitrep, CancellationToken ct)
    {
        var groups = await GroupsAsync(db, onSitrep, ct);
        var drIds = drs.Select(d => d.Id).ToList();
        var groupIds = groups.Select(g => g.Id).ToList();
        var counts = await db.InventoryItems.AsNoTracking()
            .Where(OnDr).Where(i => drIds.Contains(i.DisasterResponseId) && groupIds.Contains(i.ItemType!.ItemGroupId))
            .GroupBy(i => new { i.DisasterResponseId, i.ItemType!.ItemGroupId, i.Status })
            .Select(g => new { g.Key, Count = g.Count() })
            .ToDictionaryAsync(g => (g.Key.DisasterResponseId, g.Key.ItemGroupId, g.Key.Status), g => g.Count, ct);

        return drs.ToDictionary(d => d.Id, d => groups
            .Select(g => Tile(g, counts.GetValueOrDefault((d.Id, g.Id, ItemStatus.InStock)), counts.GetValueOrDefault((d.Id, g.Id, ItemStatus.Issued))))
            // A closed Disaster Response is not short of what it no longer needs, so it shows only what it still has.
            .Where(t => d.Status == DisasterResponseStatus.Open || t.InStock + t.Issued > 0)
            .ToList());
    }

    /// <summary>The dashboard tiles of each of these warehouses: what is in stock there, whichever Disaster Response it last belonged to.</summary>
    public static async Task<Dictionary<int, List<StockTileDto>>> ForWarehousesAsync(IApplicationDbContext db, IReadOnlyCollection<int> locationIds, CancellationToken ct)
    {
        var groups = await GroupsAsync(db, onSitrep: false, ct);
        var groupIds = groups.Select(g => g.Id).ToList();
        var counts = await db.InventoryItems.AsNoTracking()
            .Where(i => i.LocationId != null && locationIds.Contains(i.LocationId.Value) && groupIds.Contains(i.ItemType!.ItemGroupId) && i.IsActive && i.Status == ItemStatus.InStock)
            .GroupBy(i => new { LocationId = i.LocationId!.Value, i.ItemType!.ItemGroupId })
            .Select(g => new { g.Key, Count = g.Count() })
            .ToDictionaryAsync(g => (g.Key.LocationId, g.Key.ItemGroupId), g => g.Count, ct);
        return locationIds.ToDictionary(id => id, id => groups.Select(g => Tile(g, counts.GetValueOrDefault((id, g.Id)), null)).ToList());
    }

    private static Task<List<ItemGroup>> GroupsAsync(IApplicationDbContext db, bool onSitrep, CancellationToken ct) =>
        db.ItemGroups.AsNoTracking().Include(g => g.StockLevels)
            .Where(g => g.IsActive && (onSitrep ? g.ShowOnSitrep : g.ShowOnDashboard)).OrderBy(g => g.SortOrder).ThenBy(g => g.Name).ToListAsync(ct);

    private static StockTileDto Tile(ItemGroup group, int inStock, int? issued)
    {
        var level = (group.StockLevels.Count > 0 ? group.StockLevels : DefaultLevels).Where(l => inStock < l.Below).MinBy(l => l.Below);
        return new StockTileDto(group.Id, group.Name, inStock, issued, level?.Color ?? Ample, level?.Below);
    }
}
