using Dims.Api.Auth;
using Dims.Application.Abstractions;
using Dims.Domain.Enums;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

public record DrSummaryDto(int Id, string DrNumber, string Name, DisasterResponseStatus Status, int Items, int InStock, int Issued, int OnTheWay, int Missing, int StaffOnSite, List<TypeStockDto>? Types = null, List<StockTileDto>? Tiles = null);

/// <summary>One item type the dashboard watches, in one Disaster Response.</summary>
public record TypeStockDto(int ItemTypeId, string Name, string Color, int InStock, int? RestockBelow, bool Restock);

public record WarehouseSummaryDto(int Id, string Name, string City, string State, int InStock, int Cases, int Outbound, List<StockTileDto>? Tiles = null);

public record OverviewDto(List<DrSummaryDto> DisasterResponses, List<WarehouseSummaryDto> Warehouses);

/// <summary>
/// The home dashboard: the open Disaster Responses the caller may see, each with its figures, and for the center's staff
/// (Admin, Full Access and Logistics Fulfillment) the warehouses too.
/// </summary>
[ApiController]
[AllowDrUser] // Only assigned DRs are counted for a DR user.
[Route("api/overview")]
public class OverviewController(IApplicationDbContext db, IDrAccessScope scope, ICurrentUserService currentUser) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<OverviewDto>> Get(CancellationToken ct)
    {
        var assigned = await scope.AssignedDrIdsAsync(ct);
        var drs = await db.DisasterResponses.AsNoTracking().Where(d => d.Status == DisasterResponseStatus.Open && (scope.SeesAll || assigned.Contains(d.Id))).OrderBy(d => d.DrNumber).ToListAsync(ct);
        var ids = drs.Select(d => d.Id).ToList();

        // The same items a DR's inventory holds: not missing, not under national control, not sent outside.
        var items = (await db.InventoryItems.AsNoTracking()
                .Where(i => ids.Contains(i.DisasterResponseId) && i.IsActive)
                .GroupBy(i => new { i.DisasterResponseId, i.Status, i.NationalControl, Placed = i.LocationId != null })
                .Select(g => new { g.Key, Count = g.Count() })
                .ToListAsync(ct))
            .ToLookup(g => g.Key.DisasterResponseId);
        var staff = await db.Staff.AsNoTracking().Where(s => ids.Contains(s.DisasterResponseId) && s.IsActive)
            .GroupBy(s => s.DisasterResponseId).Select(g => new { g.Key, Count = g.Count() }).ToDictionaryAsync(g => g.Key, g => g.Count, ct);
        var coming = await db.Shipments.AsNoTracking().Where(s => ids.Contains(s.DisasterResponseId) && s.ShippedAtUtc != null && s.ReceivedAtUtc == null && s.ToLocation!.DisasterResponseId != null)
            .GroupBy(s => s.DisasterResponseId).Select(g => new { g.Key, Count = g.Count() }).ToDictionaryAsync(g => g.Key, g => g.Count, ct);

        // Only the types someone has given a colour or a restock level, and only where the DR has that type at all.
        var watched = await db.ItemTypes.AsNoTracking().Where(t => t.DashboardColor != "" || t.RestockBelow != null).OrderBy(t => t.Name)
            .Select(t => new { t.Id, t.Name, t.DashboardColor, t.RestockBelow }).ToListAsync(ct);
        var watchedIds = watched.Select(t => t.Id).ToList();
        var stock = (await db.InventoryItems.AsNoTracking()
                .Where(i => ids.Contains(i.DisasterResponseId) && i.IsActive && watchedIds.Contains(i.ItemTypeId))
                .GroupBy(i => new { i.DisasterResponseId, i.ItemTypeId, InStock = i.Status == ItemStatus.InStock && !i.NationalControl })
                .Select(g => new { g.Key, Count = g.Count() })
                .ToListAsync(ct))
            .ToLookup(g => (g.Key.DisasterResponseId, g.Key.ItemTypeId));
        var tiles = await StockTiles.ForAsync(db, drs, onSitrep: false, ct);
        var today = DateOnly.FromDateTime(DateTime.UtcNow);

        var rows = drs.Select(d =>
        {
            var held = items[d.Id].Where(g => !g.Key.NationalControl && g.Key.Status != ItemStatus.Missing
                && !(g.Key.Status == ItemStatus.ReturnedToVendor && g.Key.Placed)).ToList();
            var restocking = !d.NoRestock
                && (d.CloseDate is null || today < d.CloseDate.Value.AddDays(-d.RestockStopDays));
            var types = watched.Where(t => stock.Contains((d.Id, t.Id))).Select(t =>
            {
                var inStock = stock[(d.Id, t.Id)].Where(g => g.Key.InStock).Sum(g => g.Count);
                return new TypeStockDto(t.Id, t.Name, t.DashboardColor, inStock, t.RestockBelow, restocking && inStock < t.RestockBelow);
            }).ToList();
            return new DrSummaryDto(d.Id, d.DrNumber, d.Name, d.Status, held.Sum(g => g.Count),
                held.Where(g => g.Key.Status == ItemStatus.InStock).Sum(g => g.Count), held.Where(g => g.Key.Status == ItemStatus.Issued).Sum(g => g.Count),
                coming.GetValueOrDefault(d.Id), items[d.Id].Where(g => g.Key.Status == ItemStatus.Missing).Sum(g => g.Count), staff.GetValueOrDefault(d.Id), types, tiles[d.Id]);
        }).ToList();

        if (!ShippingRules.CanSendFromLogisticsCenter(currentUser.EquipmentRole)) return new OverviewDto(rows, []);
        var warehouses = await db.Locations.AsNoTracking().Where(l => l.IsLogisticsCenter && l.DisasterResponseId == null).OrderBy(l => l.Name)
            .Select(l => new WarehouseSummaryDto(l.Id, l.Name, l.City, l.State,
                db.InventoryItems.Count(i => i.LocationId == l.Id && i.IsActive && i.Status == ItemStatus.InStock),
                db.InventoryItems.Count(i => i.LocationId == l.Id && i.IsActive && i.Status == ItemStatus.InStock && i.ItemType!.IsCase),
                db.Shipments.Count(s => s.FromLocationId == l.Id && s.ShippedAtUtc != null && s.ReceivedAtUtc == null)))
            .ToListAsync(ct);
        var warehouseTiles = await StockTiles.ForWarehousesAsync(db, warehouses.Select(w => w.Id).ToList(), ct);
        return new OverviewDto(rows, warehouses.Select(w => w with { Tiles = warehouseTiles[w.Id] }).ToList());
    }
}
