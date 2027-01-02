using Dims.Api.Auth;
using Microsoft.AspNetCore.Authorization;
using Dims.Application.Abstractions;
using Dims.Application.Dtos;
using Dims.Domain.Entities;
using Dims.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

/// <summary>
/// Admin-managed lookup lists. Everyone can read the active values (they drive the dropdowns); only admins can
/// see hidden values or add/edit/hide them. "Deleting" a value hides it from new selections but keeps the row so
/// existing records still resolve it. Values the application logic depends on cannot be hidden, only renamed.
/// </summary>
[ApiController]
[Route("api/lookups")]
public class LookupsController : ControllerBase
{
    /// <summary>Records store the code in 50-character columns (payment method, request status, ...).</summary>
    private const int MaxCodeLength = 50;

    private readonly IApplicationDbContext _db;
    private readonly ICurrentUserService _currentUser;

    public LookupsController(IApplicationDbContext db, ICurrentUserService currentUser)
    {
        _db = db;
        _currentUser = currentUser;
    }

    [HttpGet]
    public async Task<ActionResult<List<LookupValueDto>>> GetAll([FromQuery] bool includeInactive, CancellationToken ct)
    {
        if (includeInactive && !_currentUser.IsAdmin) return StatusCode(StatusCodes.Status403Forbidden);

        var items = await _db.LookupValues.AsNoTracking().Where(l => includeInactive || l.IsActive).ToListAsync(ct);

        return items.OrderBy(l => l.Category).ThenBy(l => l.SortOrder).ThenBy(l => l.Name).Select(ToDto).ToList();
    }

    [HttpPost]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<LookupValueDto>> Create(UpsertLookupValueDto dto, CancellationToken ct)
    {
        if (!Enum.TryParse<LookupCategory>(dto.Category, out var category)) return BadRequest("Unknown lookup category.");
        var name = dto.Name?.Trim() ?? string.Empty;
        if (name.Length == 0) return BadRequest("Name is required.");

        var code = string.IsNullOrWhiteSpace(dto.Code) ? name : dto.Code.Trim();
        if (code.Length > MaxCodeLength) return BadRequest($"A lookup value can be at most {MaxCodeLength} characters.");
        if (category == LookupCategory.State && code.Length != 2) return BadRequest("A state needs a 2-letter code (e.g. WA).");
        if (await _db.LookupValues.AnyAsync(l => l.Category == category && l.Code == code, ct)) return Conflict("That value already exists.");

        var entity = new LookupValue { Category = category, Code = code, Name = name, SortOrder = dto.SortOrder, IsActive = dto.IsActive };
        _db.LookupValues.Add(entity);
        await _db.SaveChangesAsync(ct);
        return CreatedAtAction(nameof(GetAll), ToDto(entity));
    }

    /// <summary>Puts a list in this order everywhere it is shown. Every value of the list is named once, or it has changed since it was read.</summary>
    [HttpPut("order")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> SetOrder(LookupOrderDto dto, CancellationToken ct)
    {
        if (!Enum.TryParse<LookupCategory>(dto.Category, out var category)) return BadRequest("Unknown lookup category.");
        var values = await _db.LookupValues.Where(l => l.Category == category).ToDictionaryAsync(l => l.Id, ct);
        var ids = dto.Ids ?? [];
        if (ids.Count != values.Count || !values.Keys.ToHashSet().SetEquals(ids)) return Conflict("The list has changed. Close this and try again.");
        for (var i = 0; i < ids.Count; i++) values[ids[i]].SortOrder = (i + 1) * 10;
        await _db.SaveChangesAsync(ct);
        return NoContent();
    }

    [HttpPut("{id:int}")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<LookupValueDto>> Update(int id, UpsertLookupValueDto dto, CancellationToken ct)
    {
        var entity = await _db.LookupValues.FindAsync([id], ct);
        if (entity is null) return NotFound();
        var name = dto.Name?.Trim() ?? string.Empty;
        if (name.Length == 0) return BadRequest("Name is required.");

        if (entity.IsActive && !dto.IsActive && IsRequired(entity)) return Conflict(CannotHide(entity));

        // Code is the stable key (enum name / reference) — it is never changed by an edit.
        entity.Name = name;
        entity.SortOrder = dto.SortOrder;
        entity.IsActive = dto.IsActive;
        await _db.SaveChangesAsync(ct);
        return ToDto(entity);
    }

    /// <summary>Soft delete: hides the value from new selections; existing records keep working.</summary>
    [HttpDelete("{id:int}")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> Hide(int id, CancellationToken ct)
    {
        var entity = await _db.LookupValues.FindAsync([id], ct);
        if (entity is null) return NotFound();

        if (IsRequired(entity)) return Conflict(CannotHide(entity));

        entity.IsActive = false;
        await _db.SaveChangesAsync(ct);
        return NoContent();
    }

    private static bool IsRequired(LookupValue l) => LookupDefaults.IsRequiredByApp(l.Category, l.Code);

    private static string CannotHide(LookupValue l) => $"The app depends on \"{l.Name}\", so it can be renamed but not deleted or hidden.";

    private static LookupValueDto ToDto(LookupValue l) =>
        new(l.Id, l.Category.ToString(), l.Code, l.Name, l.SortOrder, l.IsActive, IsRequired(l));
}
