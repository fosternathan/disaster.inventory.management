using Dims.Application.Abstractions;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

/// <summary>A place a count sheet can be printed for. <c>DrNumber</c> is null for a place that is not on a Disaster Response.</summary>
public record CountSheetPlaceDto(int Id, string Code, string Name, string? DrNumber, int ItemCount);

/// <summary>
/// Count sheets for any place, for those who work across every DR (Admin, Full Access and Logistics Fulfillment): a DR's locations,
/// the warehouses and the outside places. Everyone else prints their own DR's sheets through <see cref="CountsController"/>.
/// </summary>
[ApiController]
[Route("api/count-sheets")]
public class CountSheetsController(IApplicationDbContext db, ICurrentUserService currentUser) : ControllerBase
{
    private bool Allowed => ShippingRules.CanSendFromLogisticsCenter(currentUser.EquipmentRole);

    private ObjectResult Refused() =>
        new("Only an Admin, Full Access or Logistics Fulfillment can print count sheets for any location.") { StatusCode = StatusCodes.Status403Forbidden };

    // What is on the shelf: stock in every place, and for an outside place also what was sent out to it.
    private IQueryable<InventoryItem> Held() => db.InventoryItems.Where(i => i.IsActive && i.LocationId != null
        && (i.Status == ItemStatus.InStock
            || (i.Status == ItemStatus.ReturnedToVendor && i.Location!.DisasterResponseId == null && !i.Location.IsLogisticsCenter)));

    [HttpGet("places")]
    public async Task<ActionResult<List<CountSheetPlaceDto>>> Places(CancellationToken ct)
    {
        if (!Allowed) return Refused();
        var held = Held();
        return await db.Locations.AsNoTracking().Where(l => l.DateClosed == null)
            // Places on no DR first, then each DR's.
            .OrderBy(l => l.DisasterResponseId != null).ThenBy(l => l.DisasterResponse!.DrNumber).ThenBy(l => l.Code)
            .Select(l => new CountSheetPlaceDto(l.Id, l.Code, l.Name, l.DisasterResponse != null ? l.DisasterResponse.DrNumber : null,
                held.Count(i => i.LocationId == l.Id)))
            .ToListAsync(ct);
    }

    [HttpGet]
    public async Task<IActionResult> Sheet([FromQuery] int locationId, CancellationToken ct)
    {
        if (!Allowed) return Refused();
        var location = await db.Locations.AsNoTracking().Where(l => l.Id == locationId)
            .Select(l => new { l.Code, l.Name, DrNumber = l.DisasterResponse != null ? l.DisasterResponse.DrNumber : null, DrName = l.DisasterResponse != null ? l.DisasterResponse.Name : null })
            .FirstOrDefaultAsync(ct);
        if (location is null) return NotFound();
        var about = location.DrNumber is null ? $"Not on a DR. Location {location.Code}." : $"DR {location.DrNumber} {location.DrName}. Location {location.Code}.";
        var pdf = await CountSheet.CreateAsync(Held().Where(i => i.LocationId == locationId), location.Name, about, currentUser.UserName,
            showDr: location.DrNumber is null, (await Dims.Application.Cases.CaseOptions.ReadAsync(db, ct)).UseSeals, ct);
        return File(pdf, "application/pdf", $"count-sheet-{location.DrNumber ?? "no-dr"}-{location.Code}.pdf");
    }
}
