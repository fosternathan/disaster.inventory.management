using Dims.Api.Auth;
using Dims.Application.Abstractions;
using Dims.Application.Dtos;
using Dims.Application.Validation;
using Dims.Domain.Entities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

/// <summary>
/// Locations of a Disaster Response: its headquarters, shelters, kitchens and the storage spots inside them. The national Logistics
/// Fulfillment Center is listed with every DR so shipments can name it, but it is not edited here.
/// </summary>
[ApiController]
[Route("api/disaster-responses/{drId:int}/locations")]
public class LocationsController(IApplicationDbContext db, IDrAccessScope scope, ICurrentUserService currentUser, ILogger<LocationsController> logger)
    : DrScopedController(db, scope)
{
    private static readonly UpsertLocationValidator Validator = new();

    /// <summary>
    /// This DR's locations and the warehouse. <c>includeOutside=true</c> adds the vendors this DR can ship to, for shipping;
    /// <c>includeNational=true</c> adds the other national locations, for someone with warehouse access. An Admin can pass
    /// <c>all=true</c> to list every Disaster Response's locations, each with its DR number. Vendors are kept on the Vendors screen.
    /// </summary>
    [HttpGet]
    public async Task<ActionResult<List<LocationDto>>> GetAll(int drId, [FromQuery] bool all = false, CancellationToken ct = default, [FromQuery] bool includeOutside = false, [FromQuery] bool includeNational = false)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        if (all && !currentUser.IsAdmin) return StatusCode(StatusCodes.Status403Forbidden, "Only an Admin can list every Disaster Response's locations.");
        var national = includeNational && await scope.HasWarehouseAccessAsync(ct);
        var sendable = Db.PlacesOfVendorsFor(drId);
        var query = Db.Locations.AsNoTracking().Where(l => ((all || national) && l.DisasterResponseId == null && !Db.Vendors.Any(v => v.LocationId == l.Id))
            || (all && l.DisasterResponseId != null) || (l.DisasterResponseId == drId || (l.DisasterResponseId != null && l.AlsoOn.Any(a => a.DisasterResponseId == drId)))
            || (l.DisasterResponseId == null && (l.IsLogisticsCenter || (includeOutside && sendable.Contains(l.Id)))));
        // Item counts are for this DR, except in the all-DRs view where each location counts everything stored there.
        var found = await query
            .OrderByDescending(l => l.IsLogisticsCenter).ThenBy(l => l.DisasterResponse!.DrNumber).ThenBy(l => l.Code)
            .Select(l => new LocationDto(l.Id, l.DisasterResponseId, l.Code, l.Name, l.AddressLine1, l.AddressLine2, l.City, l.State, l.ZipCode,
                l.ParentLocationId, l.ParentLocation!.Name, l.IsSite, l.IsLogisticsCenter, l.DateOpened, l.DateClosed, l.Notes,
                Db.InventoryItems.Count(i => i.LocationId == l.Id && (all || i.DisasterResponseId == drId)),
                l.DisasterResponse != null ? l.DisasterResponse.DrNumber : null, l.ContactEmail,
                l.AlsoOn.Select(a => a.DisasterResponseId).ToList()))
            .ToListAsync(ct);
        // Which other DRs share it is not a DR user's business.
        return scope.SeesAll ? found : found.Select(l => l with { AlsoOnDrIds = null }).ToList();
    }

    [HttpPost]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<ActionResult<LocationDto>> Create(int drId, UpsertLocationDto dto, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        if (FirstError(Validator, dto) is { } error) return BadRequest(error);
        if (await Db.Locations.AnyAsync(l => l.DisasterResponseId == drId && l.Code == dto.Code.Trim().ToUpperInvariant(), ct))
            return Conflict($"A location with code {dto.Code.Trim()} already exists in this Disaster Response.");
        // A national location (not on any DR) and the warehouse mark need warehouse access; a warehouse is never tied to a DR.
        if (dto.IsNational && !await scope.HasWarehouseAccessAsync(ct))
            return StatusCode(StatusCodes.Status403Forbidden, "Your role cannot create a location that is not on a DR.");
        if (dto.IsWarehouse && !dto.IsNational) return BadRequest(WarehouseNeedsNational);
        int? owner = dto.IsNational ? null : drId;
        if (dto.IsNational && await Db.Locations.AnyAsync(l => l.DisasterResponseId == null && l.Code == dto.Code.Trim().ToUpperInvariant(), ct))
            return Conflict($"A national location with code {dto.Code.Trim()} already exists.");
        if (await ParentError(owner, null, dto.ParentLocationId, ct) is { } parentError) return BadRequest(parentError);

        var entity = new Location { DisasterResponseId = owner, IsLogisticsCenter = dto.IsWarehouse };
        if (await ShareAsync(entity, dto.AlsoOnDrIds, ct) is { } refused) return refused;
        Apply(entity, dto);
        Db.Locations.Add(entity);
        await Db.SaveChangesAsync(ct);
        logger.LogInformation("Location {LocationId} ({Code}) created in DR {DisasterResponseId} by {User}.", entity.Id, entity.Code, drId, currentUser.UserName);
        return CreatedAtAction(nameof(GetAll), new { drId }, await ToDtoAsync(entity.Id, drId, ct));
    }

    [HttpPut("{id:int}")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<ActionResult<LocationDto>> Update(int drId, int id, UpsertLocationDto dto, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        if (FirstError(Validator, dto) is { } error) return BadRequest(error);
        var entity = await FindEditableAsync(id, drId, ct);
        if (entity is null) return NotFound();
        // Codes and parents are checked against the DR the location is really on (none, for the national warehouse).
        var owner = entity.DisasterResponseId;
        // Only a national location can be a warehouse. A national location is only found here with warehouse access.
        if (dto.IsWarehouse && owner is not null) return BadRequest(WarehouseNeedsNational);
        if (owner is null) entity.IsLogisticsCenter = dto.IsWarehouse;
        if (await Db.Locations.AnyAsync(l => l.DisasterResponseId == owner && l.Code == dto.Code.Trim().ToUpperInvariant() && l.Id != id, ct))
            return Conflict($"A location with code {dto.Code.Trim()} already exists{(owner is null ? "" : " in this Disaster Response")}.");
        if (await ParentError(owner, id, dto.ParentLocationId, ct) is { } parentError) return BadRequest(parentError);
        // A location with items on its shelves cannot be closed: move them first.
        if (dto.DateClosed is not null && await Db.InventoryItems.AnyAsync(i => i.LocationId == id, ct))
            return Conflict("This location still holds equipment. Move it before closing the location.");

        if (await ShareAsync(entity, dto.AlsoOnDrIds, ct) is { } refused) return refused;
        Apply(entity, dto);
        await Db.SaveChangesAsync(ct);
        logger.LogInformation("Location {LocationId} updated by {User}.", id, currentUser.UserName);
        return await ToDtoAsync(id, drId, ct);
    }

    [HttpDelete("{id:int}")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<IActionResult> Delete(int drId, int id, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        var entity = await FindEditableAsync(id, drId, ct);
        // Warehouse access changes a national location; only an Admin deletes one.
        if (entity is null || (entity.DisasterResponseId is null && !currentUser.IsAdmin)) return NotFound();
        var inUse = await Db.InventoryItems.AnyAsync(i => i.LocationId == id, ct)
            || await Db.Shipments.AnyAsync(s => s.FromLocationId == id || s.ToLocationId == id, ct)
            || await Db.IssueRecords.AnyAsync(r => r.LocationId == id, ct)
            || await Db.CountSessions.AnyAsync(c => c.LocationId == id, ct)
            || await Db.Locations.AnyAsync(l => l.ParentLocationId == id, ct);
        if (inUse) return Conflict("This location is used by equipment, shipments, issues, counts or other locations. Close it instead of deleting it.");

        Db.Locations.Remove(entity);
        await Db.SaveChangesAsync(ct);
        logger.LogInformation("Location {LocationId} deleted by {User}.", id, currentUser.UserName);
        return NoContent();
    }

    /// <summary>
    /// The location to change. A DR's own users and editors reach the locations of that DR; warehouse access adds the national locations; an
    /// Admin reaches every location, whichever DR it is on. Where a vendor is, is changed on the vendor.
    /// </summary>
    private async Task<Location?> FindEditableAsync(int id, int drId, CancellationToken ct)
    {
        var national = await scope.HasWarehouseAccessAsync(ct);
        return await Db.Locations.Include(l => l.AlsoOn).FirstOrDefaultAsync(
            l => l.Id == id && !Db.Vendors.Any(v => v.LocationId == l.Id) && (l.DisasterResponseId == drId || currentUser.IsAdmin || (national && l.DisasterResponseId == null)), ct);
    }

    /// <summary>Sets which other DRs use a DR's location; null leaves them as they are. A national one is not on a DR.</summary>
    private async Task<ActionResult?> ShareAsync(Location entity, List<int>? drIds, CancellationToken ct)
    {
        if (drIds is null || entity.DisasterResponseId is null) return null;
        if (!scope.SeesAll) return StatusCode(StatusCodes.Status403Forbidden, "Your role cannot share a location with other Disaster Responses.");
        var wanted = drIds.Where(d => d != entity.DisasterResponseId).Distinct().ToList();
        if (await Db.DisasterResponses.CountAsync(d => wanted.Contains(d.Id), ct) != wanted.Count) return BadRequest("Choose Disaster Responses that exist.");
        var gone = entity.AlsoOn.Where(a => !wanted.Contains(a.DisasterResponseId)).ToList();
        var leaving = gone.Select(a => a.DisasterResponseId).ToList();
        if (await Db.InventoryItems.AnyAsync(i => i.LocationId == entity.Id && leaving.Contains(i.DisasterResponseId), ct))
            return Conflict("A Disaster Response you are removing still has equipment here. Move it first.");
        foreach (var link in gone) Db.DrOutsidePlaces.Remove(link);
        foreach (var added in wanted.Where(d => entity.AlsoOn.All(a => a.DisasterResponseId != d))) entity.AlsoOn.Add(new DrOutsidePlace { DisasterResponseId = added });
        return null;
    }

    private async Task<string?> ParentError(int? drId, int? selfId, int? parentId, CancellationToken ct)
    {
        if (parentId is null) return null;
        if (parentId == selfId) return "A location cannot be its own parent.";
        var parent = await Db.Locations.AsNoTracking().FirstOrDefaultAsync(l => l.Id == parentId && l.DisasterResponseId == drId, ct);
        if (parent is null) return drId is null ? "The parent location must also be a national location." : "The parent location must be in this Disaster Response.";
        // Walk up so a location is never placed under one of its own descendants.
        for (var up = parent.ParentLocationId; up is not null && selfId is not null;)
        {
            if (up == selfId) return "A location cannot be placed under one of its own sub-locations.";
            up = await Db.Locations.AsNoTracking().Where(l => l.Id == up).Select(l => l.ParentLocationId).FirstOrDefaultAsync(ct);
        }
        return null;
    }

    private const string WarehouseNeedsNational = "A warehouse is a location that is not on any DR. It is not needed for a DR's own location.";

    private static void Apply(Location entity, UpsertLocationDto dto)
    {
        entity.Code = Clean(dto.Code).ToUpperInvariant();
        entity.Name = Clean(dto.Name);
        entity.AddressLine1 = Clean(dto.AddressLine1);
        entity.AddressLine2 = Clean(dto.AddressLine2);
        entity.City = Clean(dto.City);
        entity.State = Clean(dto.State).ToUpperInvariant();
        entity.ZipCode = Clean(dto.ZipCode);
        entity.ParentLocationId = dto.ParentLocationId;
        entity.IsSite = dto.IsSite;
        entity.DateOpened = dto.DateOpened;
        entity.DateClosed = dto.DateClosed;
        entity.Notes = Clean(dto.Notes);
        // Only the warehouse is emailed, and a caller that does not send the field leaves the address as it was.
        if (!entity.IsLogisticsCenter) entity.ContactEmail = string.Empty;
        else if (dto.ContactEmail is not null) entity.ContactEmail = Clean(dto.ContactEmail);
    }

    private async Task<LocationDto> ToDtoAsync(int id, int drId, CancellationToken ct) =>
        await Db.Locations.AsNoTracking().Where(l => l.Id == id)
            .Select(l => new LocationDto(l.Id, l.DisasterResponseId, l.Code, l.Name, l.AddressLine1, l.AddressLine2, l.City, l.State, l.ZipCode,
                l.ParentLocationId, l.ParentLocation!.Name, l.IsSite, l.IsLogisticsCenter, l.DateOpened, l.DateClosed, l.Notes,
                Db.InventoryItems.Count(i => i.LocationId == l.Id && i.DisasterResponseId == drId),
                l.DisasterResponse != null ? l.DisasterResponse.DrNumber : null, l.ContactEmail,
                l.AlsoOn.Select(a => a.DisasterResponseId).ToList()))
            .FirstAsync(ct);
}
