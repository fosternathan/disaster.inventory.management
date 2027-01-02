using Dims.Api.Auth;
using Dims.Application.Abstractions;
using Dims.Application.Dtos;
using Dims.Application.Mapping;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

/// <summary>The item catalog (types, groups, containers) shared by every Disaster Response. An Admin sets which cases each item type ships in.</summary>
[ApiController]
[Route("api/item-types")]
[AllowDrUser]
public class ItemTypesController(IApplicationDbContext db) : ControllerBase
{
    [HttpGet]
    [ETag]
    public async Task<ActionResult<List<ItemTypeDto>>> GetAll(CancellationToken ct)
    {
        var types = await db.ItemTypes.AsNoTracking()
            .OrderBy(t => t.ItemGroup!.SortOrder).ThenBy(t => t.ItemGroup!.Name).ThenBy(t => t.Name)
            .Select(t => new
            {
                t.Id,
                t.Name,
                t.Description,
                t.IsCase,
                t.ItemGroupId,
                Group = t.ItemGroup!.Name,
                Container = t.Container != null ? t.Container.Name : null,
                t.Prefix,
                t.NameRequiredForIssue,
                t.IsActive,
                t.LengthInches,
                t.WidthInches,
                t.HeightInches,
                t.Capacity,
                t.DashboardColor,
                t.RestockBelow,
                t.DefaultAccessories,
                Valid = t.ValidCases.Select(v => v.CaseItemTypeId).ToList(),
            }).ToListAsync(ct);
        return types.Select(t => new ItemTypeDto(t.Id, t.Name, t.Description, t.IsCase, t.ItemGroupId, t.Group, t.Container, t.Prefix, t.NameRequiredForIssue, t.IsActive, t.Valid, t.LengthInches, t.WidthInches, t.HeightInches, t.Capacity, t.DashboardColor, t.RestockBelow, t.DefaultAccessories)).ToList();
    }

    /// <summary>Sets which case types an item type may be packed in; an empty list means any case. What is already packed stays.</summary>
    [HttpPut("{id:int}/cases")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> SetCases(int id, ItemTypeCasesDto dto, CancellationToken ct)
    {
        var type = await db.ItemTypes.Include(t => t.ValidCases).FirstOrDefaultAsync(t => t.Id == id, ct);
        if (type is null) return NotFound();
        var wanted = (dto.CaseTypeIds ?? []).Distinct().ToList();
        if (await db.ItemTypes.CountAsync(t => wanted.Contains(t.Id) && t.IsCase, ct) != wanted.Count) return BadRequest("Choose case types.");

        db.ItemTypeValidCases.RemoveRange(type.ValidCases.Where(v => !wanted.Contains(v.CaseItemTypeId)));
        foreach (var caseTypeId in wanted.Where(w => type.ValidCases.All(v => v.CaseItemTypeId != w)))
            db.ItemTypeValidCases.Add(new ItemTypeValidCase { ItemTypeId = id, CaseItemTypeId = caseTypeId });
        type.ValidCasesCustomized = true;
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    /// <summary>
    /// The size of an item type in inches (the inside of a case type): it suggests what fits, and each new case of the type starts
    /// with it. All three, or none to clear it. Cases that already have a size keep it.
    /// </summary>
    [HttpPut("{id:int}/size")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> SetSize(int id, ItemTypeSizeDto dto, CancellationToken ct)
    {
        var type = await db.ItemTypes.FirstOrDefaultAsync(t => t.Id == id, ct);
        if (type is null) return NotFound();
        if (CaseFit.SizeProblem(dto.LengthInches, dto.WidthInches, dto.HeightInches) is { } problem) return BadRequest(problem);
        if (dto.Capacity is < 1 or > 500) return BadRequest("A case holds at least 1 and at most 500 items.");
        if (dto.Capacity is not null && !type.IsCase) return BadRequest("Only a case type holds items.");
        type.Capacity = dto.Capacity;
        type.LengthInches = dto.LengthInches;
        type.WidthInches = dto.WidthInches;
        type.HeightInches = dto.HeightInches;
        // A case keeps the size it has; only one that never had any takes this one.
        if (type.IsCase && type.LengthInches is not null)
            foreach (var unsized in await db.InventoryItems.Where(i => i.ItemTypeId == id && i.LengthInches == null).ToListAsync(ct)) unsized.TakeSizeFrom(type);
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    /// <summary>The accessories a new item of this type starts with. Items that already exist keep what they have.</summary>
    [HttpPut("{id:int}/accessories")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> SetAccessories(int id, ItemTypeAccessoriesDto dto, CancellationToken ct)
    {
        var type = await db.ItemTypes.FirstOrDefaultAsync(t => t.Id == id, ct);
        if (type is null) return NotFound();
        var accessories = Accessories.Join(dto.Accessories ?? []);
        if (accessories.Length > 500) return BadRequest("Accessories can be at most 500 characters.");
        type.DefaultAccessories = accessories;
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    /// <summary>How an item type shows on the Home dashboard: its color, and the number in stock below which a DR is told to restock.</summary>
    [HttpPut("{id:int}/dashboard")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> SetDashboard(int id, ItemTypeDashboardDto dto, CancellationToken ct)
    {
        var type = await db.ItemTypes.FirstOrDefaultAsync(t => t.Id == id, ct);
        if (type is null) return NotFound();
        var color = (dto.Color ?? string.Empty).Trim().ToLowerInvariant();
        if (color.Length > 0 && !System.Text.RegularExpressions.Regex.IsMatch(color, "^#[0-9a-f]{6}$")) return BadRequest("A color looks like #0f6cbd.");
        if (dto.RestockBelow is < 1 or > 10000) return BadRequest("The restock level is at least 1 and at most 10000.");
        (type.DashboardColor, type.RestockBelow) = (color, dto.RestockBelow);
        await db.SaveChangesAsync(ct);
        return NoContent();
    }
}
