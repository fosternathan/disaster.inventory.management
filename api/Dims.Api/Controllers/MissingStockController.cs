using Dims.Api.Auth;
using Dims.Application.Abstractions;
using Dims.Application.Dtos;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

/// <summary>
/// Missing equipment from every DR, for the Logistics Fulfillment Center to track down. Recording where one actually is puts it back in
/// stock there, which can move it to another DR; that DR's Lead is told and the site has to confirm it.
/// </summary>
[ApiController]
[Route("api/missing-stock")]
[AllowDrUser] // Logistics staff are limited to endpoints marked like this; the role check inside keeps DR users out.
[Authorize(Policy = Policies.CanEditEquipment)]
public class MissingStockController(IApplicationDbContext db, ICurrentUserService currentUser, ILogger<MissingStockController> logger) : ControllerBase
{
    private bool IsCenterStaff => ShippingRules.CanSendFromLogisticsCenter(currentUser.EquipmentRole);

    [HttpGet]
    public async Task<ActionResult<List<MissingItemDto>>> GetAll(CancellationToken ct)
    {
        if (!IsCenterStaff) return StatusCode(StatusCodes.Status403Forbidden);
        return await db.InventoryItems.AsNoTracking().Where(i => i.Status == ItemStatus.Missing && i.IsActive)
            .OrderBy(i => i.DisasterResponse!.DrNumber).ThenBy(i => i.ItemNumber)
            .Select(i => new MissingItemDto(i.Id, i.ItemNumber, i.Description, i.SerialNumber, i.ItemType!.Name, i.DisasterResponseId,
                i.DisasterResponse!.DrNumber, i.ModifiedAtUtc))
            .ToListAsync(ct);
    }

    [HttpGet("places")]
    public async Task<ActionResult<List<FoundPlaceDto>>> Places(CancellationToken ct)
    {
        if (!IsCenterStaff) return StatusCode(StatusCodes.Status403Forbidden);
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        return await db.Locations.AsNoTracking()
            .Where(l => (l.DateClosed == null || l.DateClosed > today) && (l.DisasterResponseId == null || l.DisasterResponse!.Status == DisasterResponseStatus.Open))
            .OrderBy(l => l.DisasterResponse!.DrNumber).ThenBy(l => l.Code)
            .Select(l => new FoundPlaceDto(l.Id, l.Code, l.Name, l.DisasterResponse != null ? l.DisasterResponse.DrNumber : ""))
            .ToListAsync(ct);
    }

    [HttpPost("{id:int}/found")]
    public async Task<IActionResult> Found(int id, FoundItemDto dto, CancellationToken ct)
    {
        if (!IsCenterStaff) return StatusCode(StatusCodes.Status403Forbidden);
        var item = await db.InventoryItems.Include(i => i.Vendor).FirstOrDefaultAsync(i => i.Id == id && i.IsActive, ct);
        if (item is null) return NotFound();
        if (item.Status != ItemStatus.Missing) return Conflict($"{item.ItemNumber} is no longer missing.");
        var place = await db.Locations.Include(l => l.DisasterResponse).Include(l => l.AlsoOn).FirstOrDefaultAsync(l => l.Id == dto.LocationId, ct);
        if (place is null || place.DateClosed <= DateOnly.FromDateTime(DateTime.UtcNow)) return BadRequest("Choose an open location.");

        // A location shared with the item's own DR keeps the item there.
        var drId = place.DisasterResponseId is null || place.AlsoOn.Any(a => a.DisasterResponseId == item.DisasterResponseId)
            ? item.DisasterResponseId : place.DisasterResponseId.Value;
        if (drId != item.DisasterResponseId)
        {
            if (await db.InventoryItems.AnyAsync(i => i.DisasterResponseId == drId && i.ItemNumber == item.ItemNumber, ct))
                return Conflict($"Item number {item.ItemNumber} is already used in that Disaster Response. Renumber the missing item first.");
            if (item.Vendor?.DisasterResponseId is { } owner && owner != drId && !await db.DrVendors.AnyAsync(v => v.VendorId == item.VendorId && v.DisasterResponseId == drId, ct)) item.VendorId = null;
            item.DisasterResponseId = drId;
        }
        // It turned up on its own: not in a case, and whatever was recorded inside it is still to be found.
        item.ParentCaseId = null;
        foreach (var inside in await db.InventoryItems.Where(i => i.ParentCaseId == id).ToListAsync(ct)) inside.ParentCaseId = null;
        item.Status = ItemStatus.InStock;
        item.LocationId = place.Id;
        item.IsSealed = false;

        if (place.DisasterResponseId is not null)
        {
            db.ItemConfirmations.Add(new ItemConfirmation { DisasterResponseId = drId, ItemId = item.Id, LocationId = place.Id });
            var leads = await db.DisasterResponseUsers.AsNoTracking().Where(u => u.DisasterResponseId == drId && u.IsLead).Select(u => u.UserEmail).ToListAsync(ct);
            foreach (var to in leads)
                db.Outbox.Add(new OutboundEmail
                {
                    To = to,
                    Subject = $"Confirm an item on DR {place.DisasterResponse!.DrNumber}: {item.ItemNumber}",
                    Body = $"{item.ItemNumber} {item.Description} was recorded as being at {place.Name}.\n\nPlease check that it is there and confirm it in DIMS.",
                    CreatedAtUtc = DateTime.UtcNow,
                });
        }
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Conflict("The item was changed by someone else. Reload and try again.");
        }
        logger.LogInformation("Missing item {ItemId} recorded at location {LocationId} by {User}.", item.Id, place.Id, currentUser.UserName);
        return NoContent();
    }
}
