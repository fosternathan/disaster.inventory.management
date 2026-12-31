using Dims.Api.Auth;
using Dims.Application.Abstractions;
using Dims.Application.Dtos;
using Dims.Application.Validation;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

/// <summary>
/// Vendors equipment is bought from and sent back to. An internal vendor is on no DR and every DR uses it; Logistics Fulfillment staff, Full
/// Access and Admins manage those. An external vendor belongs to one DR and no other DR sees it. Vendors are deactivated, not deleted.
/// </summary>
[ApiController]
[Route("api/disaster-responses/{drId:int}/vendors")]
public class VendorsController(IApplicationDbContext db, IDrAccessScope scope, ICurrentUserService currentUser, ILogger<VendorsController> logger)
    : DrScopedController(db, scope)
{
    private static readonly UpsertVendorValidator Validator = new();

    private bool ManagesInternal => ShippingRules.CanSendFromLogisticsCenter(currentUser.EquipmentRole);

    private static VendorDto ToDto(Vendor v) => new(v.Id, v.DisasterResponseId, v.DisasterResponse?.DrNumber, v.DisasterResponseId is null, v.Code, v.CompanyName,
        v.AddressLine1, v.City, v.State, v.ZipCode, v.ContactName, v.Phone, v.ContactEmail, v.IsActive, v.CanShipTo);

    /// <summary>The vendors a DR uses: the internal ones and its own external ones.</summary>
    [HttpGet]
    public async Task<ActionResult<List<VendorDto>>> GetAll(int drId, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        return await ListAsync(Db.Vendors.Where(v => v.DisasterResponseId == null || v.DisasterResponseId == drId), ct);
    }

    /// <summary>The internal vendors and the external ones of every Disaster Response the user can reach, for the header's All DRs view.</summary>
    [HttpGet("~/api/vendors")]
    public async Task<ActionResult<List<VendorDto>>> GetAcrossDrs(CancellationToken ct)
    {
        var query = Db.Vendors.AsQueryable();
        if (await ReachableDrIdsAsync(ct) is { } reachable) query = query.Where(v => v.DisasterResponseId == null || reachable.Contains(v.DisasterResponseId.Value));
        return await ListAsync(query, ct);
    }

    private static async Task<List<VendorDto>> ListAsync(IQueryable<Vendor> vendors, CancellationToken ct) =>
        (await vendors.AsNoTracking().Include(v => v.DisasterResponse).OrderBy(v => v.CompanyName).ToListAsync(ct)).Select(ToDto).ToList();

    [HttpPost]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<ActionResult<VendorDto>> Create(int drId, UpsertVendorDto dto, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        if (FirstError(Validator, dto) is { } error) return BadRequest(error);
        var entity = new Vendor { DisasterResponseId = drId };
        if (await ApplyAsync(entity, drId, dto, ct) is { } refused) return refused;

        Db.Vendors.Add(entity);
        await Db.SaveChangesAsync(ct);
        logger.LogInformation("Vendor {VendorId} ({Code}) created for DR {DisasterResponseId} by {User}.", entity.Id, entity.Code, entity.DisasterResponseId, currentUser.UserName);
        return CreatedAtAction(nameof(GetAll), new { drId }, await LoadAsync(entity.Id, ct));
    }

    [HttpPut("{id:int}")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<ActionResult<VendorDto>> Update(int drId, int id, UpsertVendorDto dto, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        if (FirstError(Validator, dto) is { } error) return BadRequest(error);
        var managesInternal = ManagesInternal;
        var entity = await Db.Vendors.Include(v => v.Location)
            .FirstOrDefaultAsync(v => v.Id == id && (v.DisasterResponseId == drId || (managesInternal && v.DisasterResponseId == null)), ct);
        if (entity is null) return NotFound();
        if (await ApplyAsync(entity, drId, dto, ct) is { } refused) return refused;

        await Db.SaveChangesAsync(ct);
        logger.LogInformation("Vendor {VendorId} updated by {User}.", id, currentUser.UserName);
        return await LoadAsync(id, ct);
    }

    private async Task<VendorDto> LoadAsync(int id, CancellationToken ct) => ToDto(await Db.Vendors.AsNoTracking().Include(v => v.DisasterResponse).FirstAsync(v => v.Id == id, ct));

    /// <summary>Checks the change and makes it, or says why not. Nothing is saved here.</summary>
    private async Task<ActionResult?> ApplyAsync(Vendor entity, int drId, UpsertVendorDto dto, CancellationToken ct)
    {
        var wasInternal = entity.DisasterResponseId is null;
        var isInternal = dto.IsInternal ?? wasInternal;
        var canShipTo = dto.CanShipTo ?? entity.CanShipTo;
        if (!ManagesInternal && (isInternal != wasInternal || canShipTo != entity.CanShipTo))
            return StatusCode(StatusCodes.Status403Forbidden, "Only Logistics Fulfillment staff, Full Access or an Admin can make a vendor internal or say equipment can be sent to it.");
        if (wasInternal && !isInternal && await IsUsedElsewhereAsync(entity, drId, ct))
            return Conflict("Another Disaster Response has equipment or shipments with this vendor, so it stays internal.");

        // A DR's list holds the internal vendors and its own, so an internal code must be free on every DR.
        var code = Clean(dto.Code).ToUpperInvariant();
        if (await Db.Vendors.AnyAsync(v => v.Id != entity.Id && v.Code == code && (isInternal || v.DisasterResponseId == null || v.DisasterResponseId == drId), ct))
            return Conflict($"A vendor with code {code} already exists.");

        entity.DisasterResponseId = isInternal ? null : drId;
        entity.Code = code;
        entity.CompanyName = Clean(dto.CompanyName);
        entity.AddressLine1 = Clean(dto.AddressLine1);
        entity.City = Clean(dto.City);
        entity.State = Clean(dto.State).ToUpperInvariant();
        entity.ZipCode = Clean(dto.ZipCode);
        // A caller that does not send who to reach leaves it as it was.
        entity.ContactName = dto.ContactName is null ? entity.ContactName : Clean(dto.ContactName);
        entity.Phone = dto.Phone is null ? entity.Phone : Clean(dto.Phone);
        entity.ContactEmail = dto.Email is null ? entity.ContactEmail : Clean(dto.Email);
        entity.IsActive = dto.IsActive;
        entity.CanShipTo = canShipTo;
        if (canShipTo) entity.Location ??= new Location { Code = await FreePlaceCodeAsync(code, ct), IsSite = true };
        if (entity.Location is { } place)
        {
            place.Name = entity.CompanyName;
            place.AddressLine1 = entity.AddressLine1;
            place.City = entity.City;
            place.State = entity.State;
            place.ZipCode = entity.ZipCode;
            place.ContactName = entity.ContactName;
            place.Phone = entity.Phone;
            place.ContactEmail = entity.ContactEmail;
        }
        return null;
    }

    private async Task<bool> IsUsedElsewhereAsync(Vendor vendor, int drId, CancellationToken ct) =>
        await Db.InventoryItems.AnyAsync(i => i.DisasterResponseId != drId && (i.VendorId == vendor.Id || (vendor.LocationId != null && i.LocationId == vendor.LocationId)), ct)
        || await Db.VendorReturns.AnyAsync(r => r.DisasterResponseId != drId && r.VendorId == vendor.Id, ct)
        || (vendor.LocationId is { } place && await Db.Shipments.AnyAsync(s => s.DisasterResponseId != drId && s.ToLocationId == place, ct));

    /// <summary>A location code is at most 8 characters, shorter than a vendor's, so it is cut and numbered when it is taken.</summary>
    private async Task<string> FreePlaceCodeAsync(string vendorCode, CancellationToken ct)
    {
        var taken = (await Db.Locations.AsNoTracking().Where(l => l.DisasterResponseId == null).Select(l => l.Code).ToListAsync(ct)).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var code = vendorCode.Length > 8 ? vendorCode[..8] : vendorCode;
        for (var n = 2; taken.Contains(code); n++)
        {
            var suffix = n.ToString(System.Globalization.CultureInfo.InvariantCulture);
            code = vendorCode[..Math.Min(vendorCode.Length, 8 - suffix.Length)] + suffix;
        }
        return code;
    }
}
