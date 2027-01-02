using System.Text.RegularExpressions;
using Dims.Api.Auth;
using Dims.Application.Abstractions;
using Dims.Domain.Entities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

public record StockLevelDto(int Below, string? Color);

public record ItemGroupTileDto(bool ShowOnDashboard, bool ShowOnSitrep, List<StockLevelDto>? Levels);

public record ItemGroupDto(int Id, string Name, bool ShowOnDashboard, bool ShowOnSitrep, List<StockLevelDto> Levels, int SortOrder = 0);

public record NewItemGroupDto(string? Name);

public record ItemGroupOrderDto(List<int>? Ids);

public record ItemGroupItemTypesDto(List<int>? ItemTypeIds);

/// <summary>
/// The equipment categories (item groups) that item types belong to, and which have a tile on the dashboard and the SitReps screen, with its
/// colors. One list for every Disaster Response.
/// </summary>
[ApiController]
[Route("api/item-groups")]
public partial class ItemGroupsController(IApplicationDbContext db) : ControllerBase
{
    // With green, a tile has at most three colors, as in the cloud prototype (good, warning, critical).
    private const int MaxLevels = 2;

    [HttpGet]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<List<ItemGroupDto>>> GetAll(CancellationToken ct) =>
        await db.ItemGroups.AsNoTracking().Where(g => g.IsActive).OrderBy(g => g.SortOrder).ThenBy(g => g.Name)
            .Select(g => new ItemGroupDto(g.Id, g.Name, g.ShowOnDashboard, g.ShowOnSitrep,
                g.StockLevels.OrderByDescending(l => l.Below).Select(l => new StockLevelDto(l.Below, l.Color)).ToList(), g.SortOrder))
            .ToListAsync(ct);

    /// <summary>Adds a category, at the end of the list, with no item types and no tile yet. The name of a removed one brings that one back, just as empty.</summary>
    [HttpPost]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<ItemGroupDto>> Create(NewItemGroupDto dto, CancellationToken ct)
    {
        var name = (dto.Name ?? string.Empty).Trim();
        if (name.Length is 0 or > 100) return BadRequest("Give the category a name of at most 100 characters.");
        var group = await db.ItemGroups.FirstOrDefaultAsync(g => g.Name.ToLower() == name.ToLower(), ct);
        if (group is { IsActive: true }) return Conflict($"There is already a category called {group.Name}.");
        if (group is null) db.ItemGroups.Add(group = new ItemGroup());
        var last = await db.ItemGroups.Where(g => g.IsActive).MaxAsync(g => (int?)g.SortOrder, ct) ?? 0;
        (group.Name, group.IsActive, group.SortOrder) = (name, true, last + 10);
        await db.SaveChangesAsync(ct);
        return new ItemGroupDto(group.Id, group.Name, group.ShowOnDashboard, group.ShowOnSitrep, [], group.SortOrder);
    }

    /// <summary>Puts the categories in this order everywhere they are shown. Every category is named once, or the list has changed since it was read.</summary>
    [HttpPut("order")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> SetOrder(ItemGroupOrderDto dto, CancellationToken ct)
    {
        var groups = await db.ItemGroups.Where(g => g.IsActive).ToDictionaryAsync(g => g.Id, ct);
        var ids = dto.Ids ?? [];
        if (ids.Count != groups.Count || !groups.Keys.ToHashSet().SetEquals(ids)) return Conflict("The categories have changed. Close this and try again.");
        for (var i = 0; i < ids.Count; i++) groups[ids[i]].SortOrder = (i + 1) * 10;
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    /// <summary>Puts item types in a category. Each is in one category, so it leaves the one it was in; its items go with it.</summary>
    [HttpPost("{id:int}/item-types")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> AddItemTypes(int id, ItemGroupItemTypesDto dto, CancellationToken ct)
    {
        if (!await db.ItemGroups.AnyAsync(g => g.Id == id && g.IsActive, ct)) return NotFound();
        var wanted = (dto.ItemTypeIds ?? []).Distinct().ToList();
        if (wanted.Count == 0) return BadRequest("Choose at least one item type.");
        var types = await db.ItemTypes.Where(t => wanted.Contains(t.Id)).ToListAsync(ct);
        if (types.Count != wanted.Count) return BadRequest("An item type was not found.");
        foreach (var type in types) type.ItemGroupId = id;
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    /// <summary>
    /// Removes a category. One that still has item types is refused unless <paramref name="moveTo"/> names the category they go to, so no
    /// equipment is ever lost. The row is kept, switched off, or the catalog's own categories would come back at the next start.
    /// </summary>
    [HttpDelete("{id:int}")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> Remove(int id, [FromQuery] int? moveTo, CancellationToken ct)
    {
        var group = await db.ItemGroups.Include(g => g.StockLevels).FirstOrDefaultAsync(g => g.Id == id && g.IsActive, ct);
        if (group is null) return NotFound();
        var types = await db.ItemTypes.Where(t => t.ItemGroupId == id).ToListAsync(ct);
        if (types.Count > 0)
        {
            if (moveTo is null) return Conflict($"{group.Name} has {types.Count} item type(s). Choose the category to move them to.");
            if (moveTo == id || !await db.ItemGroups.AnyAsync(g => g.Id == moveTo && g.IsActive, ct)) return BadRequest("Choose another category to move the item types to.");
            foreach (var type in types) type.ItemGroupId = moveTo.Value;
        }
        (group.IsActive, group.ShowOnDashboard, group.ShowOnSitrep) = (false, false, false);
        db.ItemGroupStockLevels.RemoveRange(group.StockLevels);
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    [HttpPut("{id:int}/tile")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> SetTile(int id, ItemGroupTileDto dto, CancellationToken ct)
    {
        var group = await db.ItemGroups.Include(g => g.StockLevels).FirstOrDefaultAsync(g => g.Id == id && g.IsActive, ct);
        if (group is null) return NotFound();
        var levels = (dto.Levels ?? []).Select(l => (l.Below, Color: (l.Color ?? string.Empty).Trim().ToLowerInvariant())).ToList();
        if (levels.Count > MaxLevels) return BadRequest($"Set at most {MaxLevels} levels.");
        if (levels.Any(l => l.Below is < 1 or > 10000)) return BadRequest("A level is at least 1 and at most 10000.");
        if (levels.Select(l => l.Below).Distinct().Count() != levels.Count) return BadRequest("Two levels have the same number.");
        if (levels.Any(l => !Color().IsMatch(l.Color))) return BadRequest("A color looks like #ffb900.");

        (group.ShowOnDashboard, group.ShowOnSitrep) = (dto.ShowOnDashboard, dto.ShowOnSitrep);
        db.ItemGroupStockLevels.RemoveRange(group.StockLevels.Where(old => levels.All(l => l.Below != old.Below)));
        foreach (var (below, color) in levels)
        {
            if (group.StockLevels.FirstOrDefault(l => l.Below == below) is { } same) same.Color = color;
            else db.ItemGroupStockLevels.Add(new ItemGroupStockLevel { ItemGroupId = id, Below = below, Color = color });
        }
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    [GeneratedRegex("^#[0-9a-f]{6}$")]
    private static partial Regex Color();
}
