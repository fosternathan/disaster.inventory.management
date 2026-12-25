using Dims.Api.Auth;
using Dims.Application.Abstractions;
using Dims.Domain.Enums;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

public record DrSummaryDto(int Id, string DrNumber, string Name, DisasterResponseStatus Status, int Items, int InStock, int Issued, int OnTheWay, int Missing, int StaffOnSite);

public record WarehouseSummaryDto(int Id, string Name, string City, string State, int InStock, int Cases, int Outbound);

public record OverviewDto(List<DrSummaryDto> DisasterResponses, List<WarehouseSummaryDto> Warehouses);

/// <summary>
/// The home dashboard: the Disaster Responses the caller may see, each with its figures, and for the center's staff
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
        var drs = await db.DisasterResponses.AsNoTracking().Where(d => scope.SeesAll || assigned.Contains(d.Id)).OrderBy(d => d.DrNumber).ToListAsync(ct);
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

        var rows = drs.Select(d =>
        {
            var held = items[d.Id].Where(g => !g.Key.NationalControl && g.Key.Status != ItemStatus.Missing
                && !(g.Key.Status == ItemStatus.ReturnedToVendor && g.Key.Placed)).ToList();
            return new DrSummaryDto(d.Id, d.DrNumber, d.Name, d.Status, held.Sum(g => g.Count),
                held.Where(g => g.Key.Status == ItemStatus.InStock).Sum(g => g.Count), held.Where(g => g.Key.Status == ItemStatus.Issued).Sum(g => g.Count),
                coming.GetValueOrDefault(d.Id), items[d.Id].Where(g => g.Key.Status == ItemStatus.Missing).Sum(g => g.Count), staff.GetValueOrDefault(d.Id));
        }).ToList();

        if (!ShippingRules.CanSendFromLogisticsCenter(currentUser.Role)) return new OverviewDto(rows, []);
        var warehouses = await db.Locations.AsNoTracking().Where(l => l.IsLogisticsCenter && l.DisasterResponseId == null).OrderBy(l => l.Name)
            .Select(l => new WarehouseSummaryDto(l.Id, l.Name, l.City, l.State,
                db.InventoryItems.Count(i => i.LocationId == l.Id && i.IsActive && i.Status == ItemStatus.InStock),
                db.InventoryItems.Count(i => i.LocationId == l.Id && i.IsActive && i.Status == ItemStatus.InStock && i.ItemType!.IsCase),
                db.Shipments.Count(s => s.FromLocationId == l.Id && s.ShippedAtUtc != null && s.ReceivedAtUtc == null)))
            .ToListAsync(ct);
        return new OverviewDto(rows, warehouses);
    }
}
