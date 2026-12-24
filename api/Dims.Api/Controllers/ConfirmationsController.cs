using Dims.Api.Auth;
using Dims.Application.Abstractions;
using Dims.Application.Dtos;
using Dims.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

/// <summary>Items added to a DR that its people still have to confirm are really there.</summary>
[ApiController]
[Route("api/disaster-responses/{drId:int}/confirmations")]
public class ConfirmationsController(IApplicationDbContext db, IDrAccessScope scope, ICurrentUserService currentUser) : DrScopedController(db, scope)
{
    [HttpGet]
    public async Task<ActionResult<List<ConfirmationDto>>> GetPending(int drId, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        return await Db.ItemConfirmations.AsNoTracking().Where(c => c.DisasterResponseId == drId && c.ResolvedAtUtc == null)
            .OrderBy(c => c.CreatedAtUtc)
            .Select(c => new ConfirmationDto(c.Id, c.ItemId, c.Item!.ItemNumber, c.Item.Description, c.Item.ItemType!.Name, c.Location!.Name, c.CreatedAtUtc, c.CreatedBy))
            .ToListAsync(ct);
    }

    /// <summary>Yes, it is here; or no, and it goes back to missing (which tells the Logistics Fulfillment Center again).</summary>
    [HttpPost("{id:int}")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<IActionResult> Confirm(int drId, int id, ConfirmItemDto dto, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        if (await LackingAsync(drId, DrPermission.Inventory, ct) is { } lacking) return lacking;
        var confirmation = await Db.ItemConfirmations.Include(c => c.Item).FirstOrDefaultAsync(c => c.Id == id && c.DisasterResponseId == drId, ct);
        if (confirmation is null) return NotFound();
        if (confirmation.ResolvedAtUtc is not null) return NoContent();
        confirmation.ResolvedAtUtc = DateTime.UtcNow;
        confirmation.ResolvedBy = currentUser.UserName;
        confirmation.Present = dto.Present;
        // Only an item still sitting where it was recorded goes back to missing; one that has since moved on was evidently there.
        var item = confirmation.Item!;
        if (!dto.Present && item.Status == ItemStatus.InStock && item.LocationId == confirmation.LocationId && item.DisasterResponseId == drId)
        {
            item.Status = ItemStatus.Missing;
            item.LocationId = null;
        }
        await Db.SaveChangesAsync(ct);
        return NoContent();
    }
}
