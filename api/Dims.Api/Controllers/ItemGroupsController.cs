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

public record ItemGroupDto(int Id, string Name, bool ShowOnDashboard, bool ShowOnSitrep, List<StockLevelDto> Levels);

/// <summary>Which kinds of equipment have a tile on the dashboard and the SitReps screen, and its colours. One setting for every Disaster Response.</summary>
[ApiController]
[Route("api/item-groups")]
public partial class ItemGroupsController(IApplicationDbContext db) : ControllerBase
{
    // With green, a tile has at most three colours, as in the cloud prototype (good, warning, critical).
    private const int MaxLevels = 2;

    [HttpGet]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<List<ItemGroupDto>>> GetAll(CancellationToken ct) =>
        await db.ItemGroups.AsNoTracking().Where(g => g.IsActive).OrderBy(g => g.Name)
            .Select(g => new ItemGroupDto(g.Id, g.Name, g.ShowOnDashboard, g.ShowOnSitrep,
                g.StockLevels.OrderByDescending(l => l.Below).Select(l => new StockLevelDto(l.Below, l.Color)).ToList()))
            .ToListAsync(ct);

    [HttpPut("{id:int}/tile")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> SetTile(int id, ItemGroupTileDto dto, CancellationToken ct)
    {
        var group = await db.ItemGroups.Include(g => g.StockLevels).FirstOrDefaultAsync(g => g.Id == id, ct);
        if (group is null) return NotFound();
        var levels = (dto.Levels ?? []).Select(l => (l.Below, Color: (l.Color ?? string.Empty).Trim().ToLowerInvariant())).ToList();
        if (levels.Count > MaxLevels) return BadRequest($"Set at most {MaxLevels} levels.");
        if (levels.Any(l => l.Below is < 1 or > 10000)) return BadRequest("A level is at least 1 and at most 10000.");
        if (levels.Select(l => l.Below).Distinct().Count() != levels.Count) return BadRequest("Two levels have the same number.");
        if (levels.Any(l => !Color().IsMatch(l.Color))) return BadRequest("A colour looks like #ffb900.");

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
