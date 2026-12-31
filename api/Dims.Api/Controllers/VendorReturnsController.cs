using Dims.Api.Auth;
using Dims.Application.Abstractions;
using Dims.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

/// <summary>
/// The equipment that was shipped to a vendor and left the inventory. It comes back only when the center adds it to a DR again.
/// Logistics Fulfillment staff, Full Access and Admins only.
/// </summary>
[ApiController]
[AllowDrUser] // Logistics is filtered like a DR user; the role check is in each action.
[Route("api/vendor-returns")]
public class VendorReturnsController(IApplicationDbContext db, ICurrentUserService currentUser, ILogger<VendorReturnsController> logger) : ControllerBase
{
    public record SentItemDto(int VendorId, int Id, string ItemNumber, string Description, string DrNumber);

    public record ReturnToDrDto(List<int>? ItemIds, int DisasterResponseId, int LocationId);

    private ObjectResult? Refused() => ShippingRules.CanSendFromLogisticsCenter(currentUser.EquipmentRole)
        ? null
        : StatusCode(StatusCodes.Status403Forbidden, "Equipment sent to vendors is managed by Logistics Fulfillment staff, Full Access or an Admin.");

    [HttpGet]
    public async Task<ActionResult<List<SentItemDto>>> GetAll(CancellationToken ct)
    {
        if (Refused() is { } refused) return refused;
        return await db.Vendors.AsNoTracking().Where(v => v.LocationId != null)
            .Join(db.InventoryItems.Where(i => i.Status == ItemStatus.ReturnedToVendor), v => v.LocationId, i => i.LocationId, (v, i) => new { VendorId = v.Id, Item = i })
            .OrderBy(x => x.Item.ItemNumber)
            .Select(x => new SentItemDto(x.VendorId, x.Item.Id, x.Item.ItemNumber, x.Item.Description, x.Item.DisasterResponse!.DrNumber))
            .ToListAsync(ct);
    }

    /// <summary>Brings equipment back from a vendor: it is in stock again, in the DR and location chosen.</summary>
    [HttpPost("{vendorId:int}/return-to-dr")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<IActionResult> ReturnToDr(int vendorId, ReturnToDrDto dto, CancellationToken ct)
    {
        if (Refused() is { } refused) return refused;
        var ids = (dto.ItemIds ?? []).Distinct().ToList();
        if (ids.Count == 0) return BadRequest("Choose what is coming back.");
        var place = await db.Vendors.AsNoTracking().Where(v => v.Id == vendorId).Select(v => v.LocationId).FirstOrDefaultAsync(ct);
        if (place is null) return NotFound();
        var location = await db.Locations.AsNoTracking()
            .FirstOrDefaultAsync(l => l.Id == dto.LocationId && ((l.DisasterResponseId == dto.DisasterResponseId || (l.DisasterResponseId != null && l.AlsoOn.Any(a => a.DisasterResponseId == dto.DisasterResponseId))) || l.IsLogisticsCenter), ct);
        if (location is null || !await db.DisasterResponses.AnyAsync(d => d.Id == dto.DisasterResponseId, ct)) return BadRequest("Choose a location in that Disaster Response.");
        var items = await db.InventoryItems.Where(i => ids.Contains(i.Id) && i.LocationId == place && i.Status == ItemStatus.ReturnedToVendor).ToListAsync(ct);
        if (items.Count != ids.Count) return NotFound();
        var numbers = items.Where(i => i.DisasterResponseId != dto.DisasterResponseId).Select(i => i.ItemNumber).ToList();
        var taken = await db.InventoryItems.AsNoTracking().Where(i => i.DisasterResponseId == dto.DisasterResponseId && numbers.Contains(i.ItemNumber))
            .Select(i => i.ItemNumber).FirstOrDefaultAsync(ct);
        if (taken is not null) return Conflict($"Item number {taken} is already used in that Disaster Response.");
        // Another DR's external vendor does not follow an item to a different DR.
        var foreignVendors = await db.Vendors.AsNoTracking().Where(v => v.DisasterResponseId != null && v.DisasterResponseId != dto.DisasterResponseId).Select(v => v.Id).ToListAsync(ct);
        foreach (var item in items)
        {
            if (item.VendorId is { } bought && foreignVendors.Contains(bought)) item.VendorId = null;
            item.DisasterResponseId = dto.DisasterResponseId;
            item.Status = ItemStatus.InStock;
            item.LocationId = location.Id;
            item.NationalControl = false;
            // It stays in its case only if the case is coming back with it.
            if (item.ParentCaseId is { } parent && !ids.Contains(parent)) item.ParentCaseId = null;
        }
        await db.SaveChangesAsync(ct);
        logger.LogInformation("{Count} item(s) brought back from vendor {VendorId} by {User}.", items.Count, vendorId, currentUser.UserName);
        return NoContent();
    }
}
