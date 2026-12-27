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

    private VendorDto ToDto(Vendor v) => new(v.Id, v.DisasterResponseId, v.Code, v.CompanyName, v.AddressLine1, v.City, v.State, v.ZipCode, v.IsActive,
        // Which other DRs share it is not a DR user's business.
        scope.SeesAll ? v.AlsoOn.Select(a => a.DisasterResponseId).Order().ToList() : null);

    [HttpGet]
    public async Task<ActionResult<List<VendorDto>>> GetAll(int drId, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        var vendors = await Db.Vendors.AsNoTracking().Include(v => v.AlsoOn)
            .Where(v => v.DisasterResponseId == drId || v.DisasterResponseId == null || v.AlsoOn.Any(a => a.DisasterResponseId == drId))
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
        if (await ShareAsync(entity, dto.AlsoOnDrIds, ct) is { } refused) return refused;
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
        var entity = await Db.Vendors.Include(v => v.AlsoOn).FirstOrDefaultAsync(v => v.Id == id && v.DisasterResponseId == drId, ct);
        if (entity is null) return NotFound();
        if (await IsDuplicateAsync(drId, dto.Code, id, ct)) return Conflict($"A vendor with code {dto.Code.Trim()} already exists.");

        if (await ShareAsync(entity, dto.AlsoOnDrIds, ct) is { } refused) return refused;
        Apply(entity, dto);
        await Db.SaveChangesAsync(ct);
        logger.LogInformation("Vendor {VendorId} updated by {User}.", id, currentUser.UserName);
        return ToDto(entity);
    }

    /// <summary>Sets which other DRs use this vendor; null leaves them as they are.</summary>
    private async Task<ActionResult?> ShareAsync(Vendor entity, List<int>? drIds, CancellationToken ct)
    {
        if (drIds is null) return null;
        if (!scope.SeesAll) return StatusCode(StatusCodes.Status403Forbidden, "Your role cannot share a vendor with other Disaster Responses.");
        var wanted = drIds.Where(d => d != entity.DisasterResponseId).Distinct().ToList();
        if (await Db.DisasterResponses.CountAsync(d => wanted.Contains(d.Id), ct) != wanted.Count) return BadRequest("Choose Disaster Responses that exist.");
        foreach (var gone in entity.AlsoOn.Where(a => !wanted.Contains(a.DisasterResponseId)).ToList()) Db.DrVendors.Remove(gone);
        foreach (var added in wanted.Where(d => entity.AlsoOn.All(a => a.DisasterResponseId != d))) entity.AlsoOn.Add(new DrVendor { DisasterResponseId = added });
        return null;
    }

    private Task<bool> IsDuplicateAsync(int drId, string code, int? excludeId, CancellationToken ct)
    {
        var c = code.Trim().ToUpperInvariant();
        return Db.Vendors.AnyAsync(v => (v.DisasterResponseId == drId || v.DisasterResponseId == null || v.AlsoOn.Any(a => a.DisasterResponseId == drId)) && v.Code == c && (excludeId == null || v.Id != excludeId), ct);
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
