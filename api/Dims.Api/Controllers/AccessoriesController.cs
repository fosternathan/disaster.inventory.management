using Dims.Api.Auth;
using Dims.Application.Abstractions;
using Dims.Application.Dtos;
using Dims.Domain.Entities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

/// <summary>
/// The shared list of accessories an inventory item can come with. Anyone who edits equipment may add to it; an Admin renames,
/// orders and hides them on the Lookups screen.
/// </summary>
[ApiController]
[Route("api/accessories")]
[AllowDrUser]
public class AccessoriesController(IApplicationDbContext db) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<List<string>>> GetAll(CancellationToken ct) =>
        await db.LookupValues.AsNoTracking().Where(l => l.Category == LookupCategory.Accessory && l.IsActive)
            .OrderBy(l => l.SortOrder).ThenBy(l => l.Id).Select(l => l.Name).ToListAsync(ct);

    [HttpPost]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<ActionResult<string>> Add(NewAccessoryDto dto, CancellationToken ct)
    {
        var name = dto.Name?.Trim() ?? string.Empty;
        if (name.Length == 0) return BadRequest("Name the accessory.");
        // An item keeps its accessories as one comma-separated text.
        if (name.Length > 50 || name.Contains(',')) return BadRequest("An accessory name is at most 50 characters, with no commas.");
        var existing = (await db.LookupValues.AsNoTracking().Where(l => l.Category == LookupCategory.Accessory).ToListAsync(ct))
            .FirstOrDefault(l => string.Equals(l.Name, name, StringComparison.OrdinalIgnoreCase) || string.Equals(l.Code, name, StringComparison.OrdinalIgnoreCase));
        if (existing is not null)
            return existing.IsActive ? existing.Name : Conflict($"{existing.Name} was removed from the list. An Admin can bring it back under Lookups.");

        var last = await db.LookupValues.Where(l => l.Category == LookupCategory.Accessory).MaxAsync(l => (int?)l.SortOrder, ct) ?? 0;
        db.LookupValues.Add(new LookupValue { Category = LookupCategory.Accessory, Code = name, Name = name, SortOrder = last + 10, IsActive = true });
        await db.SaveChangesAsync(ct);
        return name;
    }
}
