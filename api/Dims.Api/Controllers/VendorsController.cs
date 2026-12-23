using Dims.Api.Auth;
using Dims.Application.Abstractions;
using Dims.Application.Dtos;
using Dims.Application.Validation;
using Dims.Domain.Entities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

/// <summary>Vendors equipment is bought from and returned to: the national ones (no DR) plus the Disaster Response's own. Vendors are deactivated, not deleted.</summary>
[ApiController]
[Route("api/disaster-responses/{drId:int}/vendors")]
public class VendorsController(IApplicationDbContext db, IDrAccessScope scope, ICurrentUserService currentUser, ILogger<VendorsController> logger)
    : DrScopedController(db, scope)
{
    private static readonly UpsertVendorValidator Validator = new();

    private static VendorDto ToDto(Vendor v) => new(v.Id, v.DisasterResponseId, v.Code, v.CompanyName, v.AddressLine1, v.City, v.State, v.ZipCode, v.IsActive);

    [HttpGet]
    public async Task<ActionResult<List<VendorDto>>> GetAll(int drId, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        var vendors = await Db.Vendors.AsNoTracking().Where(v => v.DisasterResponseId == drId || v.DisasterResponseId == null)
            .OrderBy(v => v.CompanyName).ToListAsync(ct);
        return vendors.Select(ToDto).ToList();
    }

    [HttpPost]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<ActionResult<VendorDto>> Create(int drId, UpsertVendorDto dto, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        if (FirstError(Validator, dto) is { } error) return BadRequest(error);
        if (await IsDuplicateAsync(drId, dto.Code, null, ct)) return Conflict($"A vendor with code {dto.Code.Trim()} already exists.");

        var entity = new Vendor { DisasterResponseId = drId };
        Apply(entity, dto);
        Db.Vendors.Add(entity);
        await Db.SaveChangesAsync(ct);
        logger.LogInformation("Vendor {VendorId} ({Code}) created in DR {DisasterResponseId} by {User}.", entity.Id, entity.Code, drId, currentUser.UserName);
        return CreatedAtAction(nameof(GetAll), new { drId }, ToDto(entity));
    }

    [HttpPut("{id:int}")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<ActionResult<VendorDto>> Update(int drId, int id, UpsertVendorDto dto, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        if (FirstError(Validator, dto) is { } error) return BadRequest(error);
        // National vendors are shared by every DR, so only this DR's own can be edited here.
        var entity = await Db.Vendors.FirstOrDefaultAsync(v => v.Id == id && v.DisasterResponseId == drId, ct);
        if (entity is null) return NotFound();
        if (await IsDuplicateAsync(drId, dto.Code, id, ct)) return Conflict($"A vendor with code {dto.Code.Trim()} already exists.");

        Apply(entity, dto);
        await Db.SaveChangesAsync(ct);
        logger.LogInformation("Vendor {VendorId} updated by {User}.", id, currentUser.UserName);
        return ToDto(entity);
    }

    private Task<bool> IsDuplicateAsync(int drId, string code, int? excludeId, CancellationToken ct)
    {
        var c = code.Trim().ToUpperInvariant();
        return Db.Vendors.AnyAsync(v => (v.DisasterResponseId == drId || v.DisasterResponseId == null) && v.Code == c && (excludeId == null || v.Id != excludeId), ct);
    }

    private static void Apply(Vendor entity, UpsertVendorDto dto)
    {
        entity.Code = Clean(dto.Code).ToUpperInvariant();
        entity.CompanyName = Clean(dto.CompanyName);
        entity.AddressLine1 = Clean(dto.AddressLine1);
        entity.City = Clean(dto.City);
        entity.State = Clean(dto.State).ToUpperInvariant();
        entity.ZipCode = Clean(dto.ZipCode);
        entity.IsActive = dto.IsActive;
    }
}
