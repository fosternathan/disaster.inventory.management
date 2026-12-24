using Dims.Api.Auth;
using Dims.Application.Abstractions;
using Dims.Application.Dtos;
using Dims.Domain.Entities;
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
            .OrderBy(t => t.ItemGroup!.Name).ThenBy(t => t.Name)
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
                Valid = t.ValidCases.Select(v => v.CaseItemTypeId).ToList(),
            }).ToListAsync(ct);
        return types.Select(t => new ItemTypeDto(t.Id, t.Name, t.Description, t.IsCase, t.ItemGroupId, t.Group, t.Container, t.Prefix, t.NameRequiredForIssue, t.IsActive, t.Valid)).ToList();
    }

    /// <summary>Sets which case types an item type may be packed in; an empty list means any case. What is already packed stays.</summary>
    [HttpPut("{id:int}/cases")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> SetCases(int id, ItemTypeCasesDto dto, CancellationToken ct)
    {
        var type = await db.ItemTypes.Include(t => t.ValidCases).FirstOrDefaultAsync(t => t.Id == id, ct);
        if (type is null) return NotFound();
        if (type.IsCase) return BadRequest("A case does not go inside another case.");
        var wanted = (dto.CaseTypeIds ?? []).Distinct().ToList();
        if (await db.ItemTypes.CountAsync(t => wanted.Contains(t.Id) && t.IsCase, ct) != wanted.Count) return BadRequest("Choose case types.");

        db.ItemTypeValidCases.RemoveRange(type.ValidCases.Where(v => !wanted.Contains(v.CaseItemTypeId)));
        foreach (var caseTypeId in wanted.Where(w => type.ValidCases.All(v => v.CaseItemTypeId != w)))
            db.ItemTypeValidCases.Add(new ItemTypeValidCase { ItemTypeId = id, CaseItemTypeId = caseTypeId });
        type.ValidCasesCustomized = true;
        await db.SaveChangesAsync(ct);
        return NoContent();
    }
}
