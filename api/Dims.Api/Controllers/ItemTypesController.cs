using Dims.Api.Auth;
using Dims.Application.Abstractions;
using Dims.Application.Dtos;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

/// <summary>The item catalog (types, groups, containers) shared by every Disaster Response. Read only here; it comes from the cloud prototype reference data.</summary>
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
}
