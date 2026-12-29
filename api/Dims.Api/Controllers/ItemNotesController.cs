using Dims.Api.Auth;
using Dims.Application.Abstractions;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

public record ItemNoteDto(int Id, string Text, bool IsMaintenance, DateTime CreatedAtUtc, string CreatedBy, DateTime? ResolvedAtUtc, string ResolvedBy, string DrNumber);

public record NewItemNoteDto(string? Text, bool IsMaintenance = false);

/// <summary>Notes kept with an item, which follow it from DR to DR. Seen by the same people as its history.</summary>
[ApiController]
[Route("api/disaster-responses/{drId:int}/inventory/{id:int}/notes")]
public class ItemNotesController(IApplicationDbContext db, IDrAccessScope scope, ICurrentUserService currentUser) : DrScopedController(db, scope)
{
    [HttpGet]
    public async Task<ActionResult<List<ItemNoteDto>>> Get(int drId, int id, CancellationToken ct)
    {
        if (await RefusedAsync(drId, id, ct) is { } refused) return refused;
        return await Db.ItemNotes.AsNoTracking().Where(n => n.ItemId == id).OrderByDescending(n => n.Id)
            .Select(n => new ItemNoteDto(n.Id, n.Text, n.IsMaintenance, n.CreatedAtUtc, n.CreatedBy, n.ResolvedAtUtc, n.ResolvedBy,
                Db.DisasterResponses.Where(d => d.Id == n.DisasterResponseId).Select(d => d.DrNumber).FirstOrDefault() ?? ""))
            .ToListAsync(ct);
    }

    [HttpPost]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<IActionResult> Add(int drId, int id, NewItemNoteDto dto, CancellationToken ct)
    {
        if (await RefusedAsync(drId, id, ct) is { } refused) return refused;
        if (await LackingAsync(drId, DrPermission.Inventory, ct) is { } lacking) return lacking;
        var text = Clean(dto.Text);
        if (text.Length == 0) return BadRequest("Write the note.");
        if (text.Length > 1000) return BadRequest("A note can be at most 1000 characters.");
        if (dto.IsMaintenance && text.Length > 500) return BadRequest("A maintenance issue can be at most 500 characters.");
        var item = await Db.InventoryItems.FirstAsync(i => i.Id == id, ct);
        Db.ItemNotes.Add(new ItemNote { ItemId = id, DisasterResponseId = drId, Text = text, IsMaintenance = dto.IsMaintenance });
        if (dto.IsMaintenance)
        {
            item.MaintenanceNote = text;
            Db.Notifications.Add(new Notification
            {
                DisasterResponseId = drId,
                Title = $"{item.ItemNumber} needs maintenance",
                Body = text,
                Link = "/inventory",
                CreatedAtUtc = DateTime.UtcNow,
                CreatedBy = currentUser.UserName,
            });
        }
        await Db.SaveChangesAsync(ct);
        return NoContent();
    }

    /// <summary>Marks a maintenance note fixed. The item then shows its newest open one, or none.</summary>
    [HttpPost("{noteId:int}/fixed")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<IActionResult> Fixed(int drId, int id, int noteId, CancellationToken ct)
    {
        if (await RefusedAsync(drId, id, ct) is { } refused) return refused;
        if (await LackingAsync(drId, DrPermission.Inventory, ct) is { } lacking) return lacking;
        var note = await Db.ItemNotes.FirstOrDefaultAsync(n => n.Id == noteId && n.ItemId == id && n.IsMaintenance, ct);
        if (note is null) return NotFound();
        if (note.ResolvedAtUtc is not null) return NoContent();
        (note.ResolvedAtUtc, note.ResolvedBy) = (DateTime.UtcNow, currentUser.UserName);
        var item = await Db.InventoryItems.FirstAsync(i => i.Id == id, ct);
        item.MaintenanceNote = await Db.ItemNotes.Where(n => n.ItemId == id && n.IsMaintenance && n.ResolvedAtUtc == null && n.Id != noteId)
            .OrderByDescending(n => n.Id).Select(n => n.Text).FirstOrDefaultAsync(ct) ?? string.Empty;
        await Db.SaveChangesAsync(ct);
        return NoContent();
    }

    /// <summary>
    /// Marks the item's current issue fixed when it was typed while packing or opening a case, so it has no note of its own. The item
    /// then shows its newest open note, or none.
    /// </summary>
    [HttpPost("fixed")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<IActionResult> CurrentFixed(int drId, int id, CancellationToken ct)
    {
        if (await RefusedAsync(drId, id, ct) is { } refused) return refused;
        if (await LackingAsync(drId, DrPermission.Inventory, ct) is { } lacking) return lacking;
        var item = await Db.InventoryItems.FirstAsync(i => i.Id == id, ct);
        var open = await Db.ItemNotes.Where(n => n.ItemId == id && n.IsMaintenance && n.ResolvedAtUtc == null)
            .OrderByDescending(n => n.Id).Select(n => n.Text).ToListAsync(ct);
        if (open.Contains(item.MaintenanceNote)) return Conflict("That issue has a note. Mark the note fixed.");
        item.MaintenanceNote = open.FirstOrDefault() ?? string.Empty;
        await Db.SaveChangesAsync(ct);
        return NoContent();
    }

    private async Task<ActionResult?> RefusedAsync(int drId, int id, CancellationToken ct)
    {
        if (currentUser.Role is not (AppRole.Admin or AppRole.Logistics or AppRole.DrUser)) return StatusCode(StatusCodes.Status403Forbidden);
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        return await Db.InventoryItems.AnyAsync(i => i.Id == id && i.DisasterResponseId == drId, ct) ? null : NotFound();
    }
}
