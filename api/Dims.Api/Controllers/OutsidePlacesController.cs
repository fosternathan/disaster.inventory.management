using Dims.Api.Auth;
using Dims.Application.Abstractions;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

/// <summary>
/// Outside places (a chapter, or a vendor such as Microsoft): locations on no DR that equipment is shipped to and leaves the
/// inventory at. A DR can send only to the ones added to it, and equipment comes back only when the center adds it to a DR again.
/// Logistics Fulfillment staff, Full Access and Admins only.
/// </summary>
[ApiController]
[AllowDrUser] // Logistics is filtered like a DR user; the role check is in each action.
[Route("api/outside-places")]
public class OutsidePlacesController(IApplicationDbContext db, ICurrentUserService currentUser, ILogger<OutsidePlacesController> logger) : ControllerBase
{
    public record PlaceItemDto(int Id, string ItemNumber, string Description, string DrNumber);

    public record PlaceDto(int Id, string Code, string Name, string AddressLine1, string City, string State, string ZipCode, List<int> DisasterResponseIds, List<PlaceItemDto> Items,
        string ContactName = "", string Phone = "", string Email = "");

    public record CreatePlaceDto(string? Code, string? Name, string? AddressLine1 = null, string? City = null, string? State = null, string? ZipCode = null,
        string? ContactName = null, string? Phone = null, string? Email = null);

    public record ReturnToDrDto(List<int>? ItemIds, int DisasterResponseId, int LocationId);

    private ObjectResult? Refused() => ShippingRules.CanSendFromLogisticsCenter(currentUser.EquipmentRole)
        ? null
        : StatusCode(StatusCodes.Status403Forbidden, "Outside places are managed by Logistics Fulfillment staff, Full Access or an Admin.");

    private IQueryable<Location> Places => db.Locations.Where(l => l.DisasterResponseId == null && !l.IsLogisticsCenter);

    [HttpGet]
    public async Task<ActionResult<List<PlaceDto>>> GetAll(CancellationToken ct)
    {
        if (Refused() is { } refused) return refused;
        var places = await Places.AsNoTracking().OrderBy(l => l.Name).ToListAsync(ct);
        var ids = places.Select(p => p.Id).ToList();
        var listed = (await db.DrOutsidePlaces.AsNoTracking().Where(p => ids.Contains(p.LocationId)).ToListAsync(ct)).ToLookup(p => p.LocationId, p => p.DisasterResponseId);
        var items = (await db.InventoryItems.AsNoTracking()
            .Where(i => i.LocationId != null && ids.Contains(i.LocationId.Value) && i.Status == ItemStatus.ReturnedToVendor)
            .OrderBy(i => i.ItemNumber)
            .Select(i => new { PlaceId = i.LocationId!.Value, Item = new PlaceItemDto(i.Id, i.ItemNumber, i.Description, i.DisasterResponse!.DrNumber) })
            .ToListAsync(ct)).ToLookup(i => i.PlaceId, i => i.Item);
        return places.Select(p => new PlaceDto(p.Id, p.Code, p.Name, p.AddressLine1, p.City, p.State, p.ZipCode, listed[p.Id].ToList(), items[p.Id].ToList(), p.ContactName, p.Phone, p.ContactEmail)).ToList();
    }

    [HttpPost]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<IActionResult> Create(CreatePlaceDto dto, CancellationToken ct)
    {
        if (Refused() is { } refused) return refused;
        if (Check(dto, out var place) is { } problem) return BadRequest(problem);
        var code = place.Code;
        if (await db.Locations.AnyAsync(l => l.DisasterResponseId == null && l.Code == code, ct)) return Conflict($"{code} is already used by another location.");
        db.Locations.Add(place);
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Outside place {Code} added by {User}.", code, currentUser.UserName);
        return StatusCode(StatusCodes.Status201Created, new PlaceDto(place.Id, place.Code, place.Name, place.AddressLine1, place.City, place.State, place.ZipCode, [], [],
            place.ContactName, place.Phone, place.ContactEmail));
    }

    /// <summary>The place's name, address and who to reach there. Its code does not change.</summary>
    [HttpPut("{id:int}")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<IActionResult> Update(int id, CreatePlaceDto dto, CancellationToken ct)
    {
        if (Refused() is { } refused) return refused;
        var place = await Places.FirstOrDefaultAsync(l => l.Id == id, ct);
        if (place is null) return NotFound();
        if (Check(dto with { Code = place.Code }, out var wanted) is { } problem) return BadRequest(problem);
        place.Name = wanted.Name;
        place.AddressLine1 = wanted.AddressLine1;
        place.City = wanted.City;
        place.State = wanted.State;
        place.ZipCode = wanted.ZipCode;
        place.ContactName = wanted.ContactName;
        place.Phone = wanted.Phone;
        place.ContactEmail = wanted.ContactEmail;
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Outside place {PlaceId} changed by {User}.", id, currentUser.UserName);
        return NoContent();
    }

    private static string? Check(CreatePlaceDto dto, out Location place)
    {
        string Text(string? value) => value?.Trim() ?? string.Empty;
        place = new Location
        {
            Code = Text(dto.Code).ToUpperInvariant(),
            Name = Text(dto.Name),
            AddressLine1 = Text(dto.AddressLine1),
            City = Text(dto.City),
            State = Text(dto.State).ToUpperInvariant(),
            ZipCode = Text(dto.ZipCode),
            ContactName = Text(dto.ContactName),
            Phone = Text(dto.Phone),
            ContactEmail = Text(dto.Email),
            IsSite = true,
        };
        if (place.Code.Length is 0 or > 8 || place.Name.Length is 0 or > 100) return "Enter a code (up to 8 characters) and a name (up to 100).";
        if (place.AddressLine1.Length > 100 || place.City.Length > 100 || place.State.Length > 2 || place.ZipCode.Length > 10)
            return "Check the length of the address: two letters for the state, up to 10 for the ZIP code.";
        if (place.ContactName.Length > 100 || place.Phone.Length > 30) return "The contact name can be 100 characters and the phone number 30.";
        if (place.ContactEmail.Length > 0 && (place.ContactEmail.Length > 320 || !System.Text.RegularExpressions.Regex.IsMatch(place.ContactEmail, @"^[^\s@]+@[^\s@]+\.[^\s@]+$")))
            return "Enter a valid email address.";
        return null;
    }

    /// <summary>Adds the place to a DR's list (PUT) so that DR can ship to it, or takes it off again (DELETE).</summary>
    [HttpPut("{id:int}/disaster-responses/{drId:int}")]
    [HttpDelete("{id:int}/disaster-responses/{drId:int}")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<IActionResult> SetListed(int id, int drId, CancellationToken ct)
    {
        if (Refused() is { } refused) return refused;
        if (!await Places.AnyAsync(l => l.Id == id, ct) || !await db.DisasterResponses.AnyAsync(d => d.Id == drId, ct)) return NotFound();
        var listed = await db.DrOutsidePlaces.FirstOrDefaultAsync(p => p.LocationId == id && p.DisasterResponseId == drId, ct);
        var adding = !HttpMethods.IsDelete(HttpContext?.Request.Method ?? HttpMethods.Put);
        if (adding && listed is null) db.DrOutsidePlaces.Add(new DrOutsidePlace { LocationId = id, DisasterResponseId = drId });
        if (!adding && listed is not null) db.DrOutsidePlaces.Remove(listed);
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    /// <summary>Brings equipment back from an outside place: it is in stock again, in the DR and location chosen.</summary>
    [HttpPost("{id:int}/return-to-dr")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<IActionResult> ReturnToDr(int id, ReturnToDrDto dto, CancellationToken ct)
    {
        if (Refused() is { } refused) return refused;
        var ids = (dto.ItemIds ?? []).Distinct().ToList();
        if (ids.Count == 0) return BadRequest("Choose what is coming back.");
        var location = await db.Locations.AsNoTracking()
            .FirstOrDefaultAsync(l => l.Id == dto.LocationId && ((l.DisasterResponseId == dto.DisasterResponseId || (l.DisasterResponseId != null && l.AlsoOn.Any(a => a.DisasterResponseId == dto.DisasterResponseId))) || l.IsLogisticsCenter), ct);
        if (location is null || !await db.DisasterResponses.AnyAsync(d => d.Id == dto.DisasterResponseId, ct)) return BadRequest("Choose a location in that Disaster Response.");
        var items = await db.InventoryItems.Where(i => ids.Contains(i.Id) && i.LocationId == id && i.Status == ItemStatus.ReturnedToVendor).ToListAsync(ct);
        if (items.Count != ids.Count || !await Places.AnyAsync(l => l.Id == id, ct)) return NotFound();
        var numbers = items.Where(i => i.DisasterResponseId != dto.DisasterResponseId).Select(i => i.ItemNumber).ToList();
        var taken = await db.InventoryItems.AsNoTracking().Where(i => i.DisasterResponseId == dto.DisasterResponseId && numbers.Contains(i.ItemNumber))
            .Select(i => i.ItemNumber).FirstOrDefaultAsync(ct);
        if (taken is not null) return Conflict($"Item number {taken} is already used in that Disaster Response.");
        foreach (var item in items)
        {
            item.DisasterResponseId = dto.DisasterResponseId;
            item.Status = ItemStatus.InStock;
            item.LocationId = location.Id;
            item.NationalControl = false;
            // It stays in its case only if the case is coming back with it.
            if (item.ParentCaseId is { } parent && !ids.Contains(parent)) item.ParentCaseId = null;
        }
        await db.SaveChangesAsync(ct);
        logger.LogInformation("{Count} item(s) brought back from outside place {PlaceId} by {User}.", items.Count, id, currentUser.UserName);
        return NoContent();
    }
}
