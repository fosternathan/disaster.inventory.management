using Microsoft.AspNetCore.RateLimiting;
using Dims.Application.Validation;
using Dims.Infrastructure.Services;
using Dims.Api.Auth;
using Dims.Application.Abstractions;
using Dims.Application.Dtos;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

/// <summary>
/// The staffing screens of a Disaster Response: staff, hotels, vehicles and situation reports. For Admin and Full Access (who
/// change them) and Viewer (who reads); not for DR users or Logistics Fulfillment staff, whose work is equipment.
/// </summary>
public abstract class StaffingController(IApplicationDbContext db, IDrAccessScope scope, ICurrentUserService currentUser) : DrScopedController(db, scope)
{
    protected ICurrentUserService CurrentUser { get; } = currentUser;

    /// <summary>A refusal for a DR that cannot be used or a role that has no staffing screens, or null.</summary>
    protected async Task<ActionResult?> RefusedAsync(int drId, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        return CurrentUser.Role is AppRole.DrUser or AppRole.Logistics
            ? StatusCode(StatusCodes.Status403Forbidden, "Staffing is for Admin, Full Access and Viewer.")
            : null;
    }

    /// <summary>The first text that is longer than its column, as a message.</summary>
    protected static string? TooLong(params (string Value, int Max, string Name)[] fields) =>
        fields.Where(f => f.Value.Length > f.Max).Select(f => $"{f.Name} can be at most {f.Max} characters.").FirstOrDefault();
}

public record PersonDto(
    int Id = 0, string? FirstName = null, string? LastName = null, string? MemberNumber = null, string? Email = null, string? Phone = null,
    string? GroupCode = null, string? ActivityCode = null, string? PositionCode = null, string? PersonnelClassCode = null,
    string? StaffingCategoryCode = null, DateOnly? ArrivedOn = null, DateOnly? DepartedOn = null, int? HotelId = null, int? VehicleId = null,
    int ItemsOut = 0,
    // Whether they can sign in to this DR as a DR user. Left out means unchanged; only an Admin can change it.
    bool? CanSignIn = null,
    // A hotel picked from Disaster Lodging Management, by its id there. It is copied onto this DR when the person is saved.
    int? LodgingHotelId = null);

public record NamedDto(string Code, string Name);

public record RosterOptionsDto(List<NamedDto> Groups, List<NamedDto> Activities, List<NamedDto> Positions, List<NamedDto> Classes, List<NamedDto> Categories, List<GapCombinationDto> Combinations);

/// <summary>The full staff record, including who has left. Legacy: `Personnel`.</summary>
[ApiController]
[Route("api/disaster-responses/{drId:int}/roster")]
public class RosterController(IApplicationDbContext db, IDrAccessScope scope, ICurrentUserService currentUser, SecurityEventLog? securityLog = null, ILodgingHotels? lodging = null)
    : StaffingController(db, scope, currentUser)
{
    [HttpGet]
    public async Task<ActionResult<List<PersonDto>>> GetAll(int drId, CancellationToken ct)
    {
        if (await RefusedAsync(drId, ct) is { } refused) return refused;
        var out_ = (await Db.IssueRecords.AsNoTracking().Where(r => r.DisasterResponseId == drId && r.ReturnedAtUtc == null && r.StaffId != null)
            .GroupBy(r => r.StaffId!.Value).Select(g => new { g.Key, Count = g.Count() }).ToListAsync(ct)).ToDictionary(x => x.Key, x => x.Count);
        var people = await Db.Staff.AsNoTracking().Where(s => s.DisasterResponseId == drId).OrderBy(s => s.LastName).ThenBy(s => s.FirstName).ToListAsync(ct);
        var signIns = (await Db.DisasterResponseUsers.AsNoTracking().Where(u => u.DisasterResponseId == drId).Select(u => u.UserEmail).ToListAsync(ct))
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        return people.Select(p => ToDto(p, out_.GetValueOrDefault(p.Id), signIns.Contains(p.Email))).ToList();
    }

    [HttpGet("options")]
    public async Task<ActionResult<RosterOptionsDto>> Options(int drId, CancellationToken ct)
    {
        if (await RefusedAsync(drId, ct) is { } refused) return refused;
        var values = await Db.LookupValues.AsNoTracking().Where(v => v.IsActive).OrderBy(v => v.SortOrder).ThenBy(v => v.Name).ToListAsync(ct);
        List<NamedDto> Of(LookupCategory category) => values.Where(v => v.Category == category).Select(v => new NamedDto(v.Code, v.Name)).ToList();
        return new RosterOptionsDto(Of(LookupCategory.FunctionalGroup), Of(LookupCategory.Activity), Of(LookupCategory.StaffPosition),
            Of(LookupCategory.PersonnelClass), Of(LookupCategory.StaffingCategory),
            GapDefaults.Combinations.Select(c => new GapCombinationDto(c.Group, c.Activity, c.Position)).ToList());
    }

    [HttpPost]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public Task<IActionResult> Create(int drId, PersonDto dto, CancellationToken ct) => SaveAsync(drId, null, dto, ct);

    [HttpPut("{id:int}")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public Task<IActionResult> Update(int drId, int id, PersonDto dto, CancellationToken ct) => SaveAsync(drId, id, dto, ct);

    private async Task<IActionResult> SaveAsync(int drId, int? id, PersonDto dto, CancellationToken ct)
    {
        if (await RefusedAsync(drId, ct) is { } refused) return refused;
        var first = Clean(dto.FirstName);
        var last = Clean(dto.LastName);
        var number = Clean(dto.MemberNumber);
        var email = Clean(dto.Email);
        var phone = Clean(dto.Phone);
        var group = Clean(dto.GroupCode);
        var activity = Clean(dto.ActivityCode);
        var position = Clean(dto.PositionCode);
        var personnelClass = Clean(dto.PersonnelClassCode);
        var category = Clean(dto.StaffingCategoryCode);
        if (first.Length == 0 || last.Length == 0) return BadRequest("Enter a first and last name.");
        if (TooLong((first, 100, "First name"), (last, 100, "Last name"), (number, 20, "Member number"), (email, 256, "Email"), (phone, 30, "Phone"),
            (group, 50, "Group"), (activity, 50, "Activity"), (position, 50, "Position"), (personnelClass, 50, "Personnel class"), (category, 50, "Staffing category")) is { } tooLong)
            return BadRequest(tooLong);
        if (dto.DepartedOn < dto.ArrivedOn) return BadRequest("The departure date cannot be before the arrival date.");
        if (group.Length > 0 && GapDefaults.Problem(group, activity, position) is { } mismatch) return BadRequest(mismatch);
        if (dto.HotelId is { } hotel && !await Db.Hotels.AnyAsync(h => h.Id == hotel && h.DisasterResponseId == drId, ct)) return BadRequest("Choose a hotel on this Disaster Response.");
        if (dto.VehicleId is { } vehicle && !await Db.Vehicles.AnyAsync(v => v.Id == vehicle && v.DisasterResponseId == drId, ct)) return BadRequest("Choose a vehicle on this Disaster Response.");

        Hotel? picked = null;
        if (dto.LodgingHotelId is { } lodgingId)
        {
            (picked, var problem) = await PickedHotelAsync(drId, lodgingId, ct);
            if (picked is null) return Conflict(problem);
        }

        Staff? person;
        if (id is null) Db.Staff.Add(person = new Staff { DisasterResponseId = drId });
        else if ((person = await Db.Staff.FirstOrDefaultAsync(s => s.Id == id && s.DisasterResponseId == drId, ct)) is null) return NotFound();
        // Sign-in access goes by email, so changing either is an access change.
        var before = person.Email.ToLowerInvariant();
        var membership = before.Length == 0 ? null : await Db.DisasterResponseUsers.FirstOrDefaultAsync(u => u.DisasterResponseId == drId && u.UserEmail == before, ct);
        var canSignIn = dto.CanSignIn ?? membership is not null;
        var login = email.ToLowerInvariant();
        var moved = membership is not null && login != before;
        if ((canSignIn != membership is not null || moved) && !CurrentUser.IsAdmin)
            return StatusCode(StatusCodes.Status403Forbidden, "Only an Admin can change who can sign in to a Disaster Response, including their email address.");
        if (canSignIn && !System.Text.RegularExpressions.Regex.IsMatch(login, @"^[^\s@]+@[^\s@]+\.[^\s@]+$"))
            return BadRequest("Enter the email address they sign in with.");

        var active = dto.DepartedOn is null || dto.DepartedOn > DateOnly.FromDateTime(DateTime.UtcNow);
        if (active && number.Length > 0 && await Db.Staff.AnyAsync(s => s.DisasterResponseId == drId && s.MemberNumber == number && s.IsActive && s.Id != person.Id, ct))
            return Conflict($"Member number {number} is already on this Disaster Response.");

        person.FirstName = first;
        person.LastName = last;
        person.MemberNumber = number;
        person.Email = email;
        person.Phone = phone;
        person.FunctionalGroupCode = group;
        person.ActivityCode = activity;
        person.PositionCode = position;
        person.PersonnelClassCode = personnelClass;
        person.StaffingCategoryCode = category;
        person.ArrivedOn = dto.ArrivedOn;
        person.DepartedOn = dto.DepartedOn;
        person.IsActive = active;
        // Someone who has left gives up their room and their vehicle.
        person.HotelId = active ? dto.HotelId : null;
        person.VehicleId = active ? dto.VehicleId : null;
        AppUser? account = null;
        if (membership is not null && (!canSignIn || moved)) Db.DisasterResponseUsers.Remove(membership);
        if (canSignIn && (membership is null || moved))
        {
            if (!await Db.DisasterResponseUsers.AnyAsync(u => u.DisasterResponseId == drId && u.UserEmail == login, ct))
                Db.DisasterResponseUsers.Add(new DisasterResponseUser { DisasterResponseId = drId, UserEmail = login, CanInventory = true, CanShip = true, CanReceive = true, CanIssue = true });
            if (!await Db.AppUsers.AnyAsync(u => u.Email == login, ct))
            {
                var name = $"{first} {last}";
                Db.AppUsers.Add(account = new AppUser { Email = login, DisplayName = name.Length > 200 ? name[..200] : name, Role = AppRole.DrUser, IsActive = true, SignInMethod = SignInMethod.Email });
            }
        }
        if (active && picked is not null)
        {
            // A new copy needs its id before the person can point to it. If someone else copied it a moment ago, nothing is saved.
            if (picked.Id == 0) Db.Hotels.Add(picked);
            try { await Db.SaveChangesAsync(ct); }
            catch (DbUpdateException) { return Conflict("That hotel was just added by someone else. Save again."); }
            person.HotelId = picked.Id;
        }
        await Db.SaveChangesAsync(ct);
        if (account is not null && securityLog is not null)
            await securityLog.RecordAsync(SecurityEvents.UserAdded, SecurityEvents.OutcomeSuccess, account.Email, CurrentUser.UserName,
                $"Added as DrUser from the staff of Disaster Response {drId}", HttpContext?.Connection.RemoteIpAddress?.ToString(), ct);
        return Ok(ToDto(person, 0, canSignIn));
    }

    /// <summary>
    /// The hotel on this DR for one picked from Lodging: the copy already here, the same hotel typed in by hand, or a new copy (not
    /// yet saved). What it says comes from Lodging, not from the browser. Null, with the reason, when it cannot be had.
    /// </summary>
    private async Task<(Hotel? Hotel, string? Problem)> PickedHotelAsync(int drId, int lodgingId, CancellationToken ct)
    {
        if (await Db.Hotels.FirstOrDefaultAsync(h => h.DisasterResponseId == drId && h.LodgingHotelId == lodgingId, ct) is { } copy) return (copy, null);
        if (lodging is null) return (null, "Hotels from Disaster Lodging Management are turned off.");
        var number = await Db.DisasterResponses.Where(d => d.Id == drId).Select(d => d.DrNumber).FirstAsync(ct);
        var found = await lodging.ForDrAsync(number, ct);
        if (!found.Enabled) return (null, "Hotels from Disaster Lodging Management are turned off.");
        if (found.Problem is not null) return (null, $"The hotel could not be read. {found.Problem}");
        if (found.Hotels.FirstOrDefault(h => h.Id == lodgingId) is not { } source) return (null, "That hotel is no longer on this Disaster Response in Disaster Lodging Management.");

        var hotel = (await Db.Hotels.Where(h => h.DisasterResponseId == drId && h.LodgingHotelId == null).ToListAsync(ct)).FirstOrDefault(h => HotelsController.Same(h, source))
            ?? new Hotel
            {
                DisasterResponseId = drId,
                Name = Cut(source.Name, 100),
                AddressLine1 = Cut(source.AddressLine1, 100),
                City = Cut(source.City, 100),
                State = Cut(source.StateCode, 2).ToUpperInvariant(),
                Phone = Cut(source.Phone, 30),
            };
        hotel.LodgingHotelId = source.Id;
        return (hotel, null);
    }

    private static string Cut(string? text, int max) => Clean(text) is var t && t.Length > max ? t[..max] : t;

    private static PersonDto ToDto(Staff p, int itemsOut, bool canSignIn) => new(p.Id, p.FirstName, p.LastName, p.MemberNumber, p.Email, p.Phone,
        p.FunctionalGroupCode, p.ActivityCode, p.PositionCode, p.PersonnelClassCode, p.StaffingCategoryCode, p.ArrivedOn, p.DepartedOn,
        p.HotelId, p.VehicleId, itemsOut, canSignIn);
}

public record HotelDto(int Id = 0, string? Name = null, string? AddressLine1 = null, string? City = null, string? State = null, string? Phone = null, int Guests = 0, bool FromLodging = false);

/// <summary>Whether the caller may add and change hotels here, and if not, why.</summary>
public record HotelRulesDto(bool CanAddAndChange, string? Reason);

/// <summary>A hotel that can be picked from Disaster Lodging Management.</summary>
public record LodgingChoiceDto(int LodgingHotelId, string Name, string City);

/// <summary>The hotels Lodging has for the DR that are not on it here yet, or why they cannot be shown.</summary>
public record LodgingChoicesDto(bool Enabled, List<LodgingChoiceDto> Hotels, string? Problem);

[ApiController]
[Route("api/disaster-responses/{drId:int}/hotels")]
public class HotelsController(IApplicationDbContext db, IDrAccessScope scope, ICurrentUserService currentUser, ILodgingHotels? lodging = null) : StaffingController(db, scope, currentUser)
{
    [HttpGet]
    public async Task<ActionResult<List<HotelDto>>> GetAll(int drId, CancellationToken ct)
    {
        if (await RefusedAsync(drId, ct) is { } refused) return refused;
        return await Db.Hotels.AsNoTracking().Where(h => h.DisasterResponseId == drId).OrderBy(h => h.Name)
            .Select(h => new HotelDto(h.Id, h.Name, h.AddressLine1, h.City, h.State, h.Phone, Db.Staff.Count(s => s.HotelId == h.Id), h.LodgingHotelId != null)).ToListAsync(ct);
    }

    /// <summary>What the Hotels screen offers the caller. It asks only this app, never Lodging.</summary>
    [HttpGet("rules")]
    public async Task<ActionResult<HotelRulesDto>> Rules(int drId, CancellationToken ct)
    {
        if (await RefusedAsync(drId, ct) is { } refused) return refused;
        var locked = await LockedAsync(ct);
        return new HotelRulesDto(!locked, locked ? LockedMessage : null);
    }

    private const string LockedMessage = "Hotels come from Disaster Lodging Management, so only an Admin can add or change one here.";

    /// <summary>While hotels come from Lodging, only an Admin types one in or changes one. Picking a Lodging hotel for a person is still open.</summary>
    private async Task<bool> LockedAsync(CancellationToken ct) =>
        !CurrentUser.IsAdmin && (await LodgingHotelsClient.ReadAsync(Db, ct)).Enabled;

    /// <summary>Hotels to pick from Disaster Lodging Management for this DR, without the ones already here. A failed call is a message, not an error.</summary>
    [HttpGet("lodging")]
    public async Task<ActionResult<LodgingChoicesDto>> Lodging(int drId, CancellationToken ct)
    {
        if (await RefusedAsync(drId, ct) is { } refused) return refused;
        if (lodging is null) return new LodgingChoicesDto(false, [], null);
        var number = await Db.DisasterResponses.Where(d => d.Id == drId).Select(d => d.DrNumber).FirstAsync(ct);
        var found = await lodging.ForDrAsync(number, ct);
        var here = await Db.Hotels.AsNoTracking().Where(h => h.DisasterResponseId == drId).ToListAsync(ct);
        return new LodgingChoicesDto(found.Enabled,
            found.Hotels.Where(l => !here.Any(h => h.LodgingHotelId == l.Id || Same(h, l))).Select(l => new LodgingChoiceDto(l.Id, l.Name, l.City ?? string.Empty)).ToList(),
            found.Problem);
    }

    /// <summary>A hotel typed in here that is plainly the one from Lodging: the same name in the same city.</summary>
    internal static bool Same(Hotel here, LodgingHotel theirs) =>
        here.LodgingHotelId is null && string.Equals(here.Name, Clean(theirs.Name), StringComparison.OrdinalIgnoreCase)
        && string.Equals(here.City, Clean(theirs.City), StringComparison.OrdinalIgnoreCase);

    [HttpPost]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public Task<IActionResult> Create(int drId, HotelDto dto, CancellationToken ct) => SaveAsync(drId, null, dto, ct);

    [HttpPut("{id:int}")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public Task<IActionResult> Update(int drId, int id, HotelDto dto, CancellationToken ct) => SaveAsync(drId, id, dto, ct);

    private async Task<IActionResult> SaveAsync(int drId, int? id, HotelDto dto, CancellationToken ct)
    {
        if (await RefusedAsync(drId, ct) is { } refused) return refused;
        if (await LockedAsync(ct)) return StatusCode(StatusCodes.Status403Forbidden, LockedMessage);
        var (name, street, city, state, phone) = (Clean(dto.Name), Clean(dto.AddressLine1), Clean(dto.City), Clean(dto.State).ToUpperInvariant(), Clean(dto.Phone));
        if (name.Length == 0) return BadRequest("Enter the hotel's name.");
        if (TooLong((name, 100, "Name"), (street, 100, "Street"), (city, 100, "City"), (state, 2, "State"), (phone, 30, "Phone")) is { } tooLong) return BadRequest(tooLong);
        Hotel? hotel;
        if (id is null) Db.Hotels.Add(hotel = new Hotel { DisasterResponseId = drId });
        else if ((hotel = await Db.Hotels.FirstOrDefaultAsync(h => h.Id == id && h.DisasterResponseId == drId, ct)) is null) return NotFound();
        (hotel.Name, hotel.AddressLine1, hotel.City, hotel.State, hotel.Phone) = (name, street, city, state, phone);
        await Db.SaveChangesAsync(ct);
        return Ok(new HotelDto(hotel.Id, name, street, city, state, phone, FromLodging: hotel.LodgingHotelId is not null));
    }

    [HttpDelete("{id:int}")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<IActionResult> Delete(int drId, int id, CancellationToken ct)
    {
        if (await RefusedAsync(drId, ct) is { } refused) return refused;
        var hotel = await Db.Hotels.FirstOrDefaultAsync(h => h.Id == id && h.DisasterResponseId == drId, ct);
        if (hotel is null) return NotFound();
        foreach (var guest in await Db.Staff.Where(s => s.HotelId == id).ToListAsync(ct)) guest.HotelId = null;
        Db.Hotels.Remove(hotel);
        await Db.SaveChangesAsync(ct);
        return NoContent();
    }
}

public record VehicleDto(
    int Id = 0, string? Make = null, string? Model = null, string? ColorCode = null, string? PlateNumber = null, string? PlateState = null,
    string? KeyNumber = null, bool HasGasCard = false, bool IsRedCross = false, string? RentalLocation = null, string Drivers = "");

[ApiController]
[Route("api/disaster-responses/{drId:int}/vehicles")]
public class VehiclesController(IApplicationDbContext db, IDrAccessScope scope, ICurrentUserService currentUser) : StaffingController(db, scope, currentUser)
{
    [HttpGet]
    public async Task<ActionResult<List<VehicleDto>>> GetAll(int drId, CancellationToken ct)
    {
        if (await RefusedAsync(drId, ct) is { } refused) return refused;
        var drivers = (await Db.Staff.AsNoTracking().Where(s => s.DisasterResponseId == drId && s.VehicleId != null)
            .OrderBy(s => s.LastName).ToListAsync(ct)).ToLookup(s => s.VehicleId!.Value, s => $"{s.FirstName} {s.LastName}");
        var vehicles = await Db.Vehicles.AsNoTracking().Where(v => v.DisasterResponseId == drId).OrderBy(v => v.Make).ThenBy(v => v.PlateNumber).ToListAsync(ct);
        return vehicles.Select(v => ToDto(v, string.Join(", ", drivers[v.Id]))).ToList();
    }

    [HttpPost]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public Task<IActionResult> Create(int drId, VehicleDto dto, CancellationToken ct) => SaveAsync(drId, null, dto, ct);

    [HttpPut("{id:int}")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public Task<IActionResult> Update(int drId, int id, VehicleDto dto, CancellationToken ct) => SaveAsync(drId, id, dto, ct);

    private async Task<IActionResult> SaveAsync(int drId, int? id, VehicleDto dto, CancellationToken ct)
    {
        if (await RefusedAsync(drId, ct) is { } refused) return refused;
        var (make, model, color, plate) = (Clean(dto.Make), Clean(dto.Model), Clean(dto.ColorCode), Clean(dto.PlateNumber).ToUpperInvariant());
        var (plateState, key, rental) = (Clean(dto.PlateState).ToUpperInvariant(), Clean(dto.KeyNumber), Clean(dto.RentalLocation));
        if (make.Length == 0 || plate.Length == 0) return BadRequest("Enter the make and plate number.");
        if (TooLong((make, 50, "Make"), (model, 50, "Model"), (color, 50, "Color"), (plate, 20, "Plate number"), (plateState, 2, "Plate state"), (key, 20, "Key number"), (rental, 100, "Rental location")) is { } tooLong)
            return BadRequest(tooLong);
        Vehicle? vehicle;
        if (id is null) Db.Vehicles.Add(vehicle = new Vehicle { DisasterResponseId = drId });
        else if ((vehicle = await Db.Vehicles.FirstOrDefaultAsync(v => v.Id == id && v.DisasterResponseId == drId, ct)) is null) return NotFound();
        (vehicle.Make, vehicle.Model, vehicle.ColorCode, vehicle.PlateNumber) = (make, model, color, plate);
        (vehicle.PlateState, vehicle.KeyNumber, vehicle.RentalLocation, vehicle.HasGasCard, vehicle.IsRedCross) = (plateState, key, rental, dto.HasGasCard, dto.IsRedCross);
        await Db.SaveChangesAsync(ct);
        return Ok(ToDto(vehicle, ""));
    }

    [HttpDelete("{id:int}")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<IActionResult> Delete(int drId, int id, CancellationToken ct)
    {
        if (await RefusedAsync(drId, ct) is { } refused) return refused;
        var vehicle = await Db.Vehicles.FirstOrDefaultAsync(v => v.Id == id && v.DisasterResponseId == drId, ct);
        if (vehicle is null) return NotFound();
        foreach (var driver in await Db.Staff.Where(s => s.VehicleId == id).ToListAsync(ct)) driver.VehicleId = null;
        Db.Vehicles.Remove(vehicle);
        await Db.SaveChangesAsync(ct);
        return NoContent();
    }

    private static VehicleDto ToDto(Vehicle v, string drivers) => new(v.Id, v.Make, v.Model, v.ColorCode, v.PlateNumber, v.PlateState, v.KeyNumber,
        v.HasGasCard, v.IsRedCross, v.RentalLocation, drivers);
}

public record SitRepSentDto(List<string> To);

public record SitRepDto(int Id = 0, DateOnly ReportDate = default, string? Summary = null, string CreatedBy = "");

[ApiController]
[Route("api/disaster-responses/{drId:int}/sitreps")]
public class SitRepsController(IApplicationDbContext db, IDrAccessScope scope, ICurrentUserService currentUser,
    IEmailSender? emailSender = null, IConfiguration? configuration = null, ILogger<SitRepsController>? logger = null)
    : StaffingController(db, scope, currentUser)
{
    /// <summary>Sends the report to the Disaster Response's SitRep addresses.</summary>
    [HttpPost("{id:int}/email")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    [EnableRateLimiting(RateLimiting.Heavy)]
    public async Task<IActionResult> Email(int drId, int id, CancellationToken ct)
    {
        if (await RefusedAsync(drId, ct) is { } refused) return refused;
        var report = await Db.SitReps.AsNoTracking().FirstOrDefaultAsync(s => s.Id == id && s.DisasterResponseId == drId, ct);
        if (report is null) return NotFound();
        var dr = await Db.DisasterResponses.AsNoTracking().FirstAsync(d => d.Id == drId, ct);
        var to = UpsertDisasterResponseValidator.SitRepAddresses(dr.SitRepEmails);
        if (to.Count == 0) return BadRequest("No SitRep email address is set. An Admin can add one in the Disaster Response's details.");

        var subject = $"SitRep for DR {dr.DrNumber} {dr.Name}, {report.ReportDate:MM/dd/yyyy}";
        var body = $"{subject}\n\n{report.Summary}\n";
        try
        {
            var from = await EmailFrom.AddressAsync(Db.AppSettings, configuration!, ct);
            await emailSender!.SendAsync(from, to, subject, body, $"sitrep-{dr.DrNumber}-{report.ReportDate:yyyyMMdd}.txt", "text/plain", System.Text.Encoding.UTF8.GetBytes(body), ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger?.LogError(ex, "Could not email SitRep {SitRepId} of DR {DisasterResponseId}.", id, drId);
            return StatusCode(StatusCodes.Status502BadGateway, "The email could not be sent. Try again later.");
        }
        logger?.LogInformation("SitRep {SitRepId} of DR {DisasterResponseId} emailed by {User}.", id, drId, CurrentUser.UserName);
        return Ok(new SitRepSentDto(to));
    }

    /// <summary>What the Disaster Response has now of each kind of equipment an Admin has put on the SitRep.</summary>
    [HttpGet("tiles")]
    public async Task<ActionResult<List<StockTileDto>>> Tiles(int drId, CancellationToken ct)
    {
        if (await RefusedAsync(drId, ct) is { } refused) return refused;
        var dr = await Db.DisasterResponses.AsNoTracking().FirstAsync(d => d.Id == drId, ct);
        return (await StockTiles.ForAsync(Db, [dr], onSitrep: true, ct))[drId];
    }

    [HttpGet]
    public async Task<ActionResult<List<SitRepDto>>> GetAll(int drId, CancellationToken ct)
    {
        if (await RefusedAsync(drId, ct) is { } refused) return refused;
        return await Db.SitReps.AsNoTracking().Where(s => s.DisasterResponseId == drId).OrderByDescending(s => s.ReportDate).ThenByDescending(s => s.Id)
            .Select(s => new SitRepDto(s.Id, s.ReportDate, s.Summary, s.CreatedBy)).ToListAsync(ct);
    }

    [HttpPost]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public Task<IActionResult> Create(int drId, SitRepDto dto, CancellationToken ct) => SaveAsync(drId, null, dto, ct);

    [HttpPut("{id:int}")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public Task<IActionResult> Update(int drId, int id, SitRepDto dto, CancellationToken ct) => SaveAsync(drId, id, dto, ct);

    private async Task<IActionResult> SaveAsync(int drId, int? id, SitRepDto dto, CancellationToken ct)
    {
        if (await RefusedAsync(drId, ct) is { } refused) return refused;
        var summary = Clean(dto.Summary);
        if (summary.Length == 0) return BadRequest("Write the report.");
        if (summary.Length > 4000) return BadRequest("A report can be at most 4000 characters.");
        if (dto.ReportDate == default || dto.ReportDate > DateOnly.FromDateTime(DateTime.UtcNow).AddDays(1)) return BadRequest("Enter the report's date, not in the future.");
        SitRep? report;
        if (id is null) Db.SitReps.Add(report = new SitRep { DisasterResponseId = drId });
        else if ((report = await Db.SitReps.FirstOrDefaultAsync(s => s.Id == id && s.DisasterResponseId == drId, ct)) is null) return NotFound();
        if (await Db.SitReps.AnyAsync(s => s.DisasterResponseId == drId && s.ReportDate == dto.ReportDate && s.Id != report.Id, ct))
            return Conflict("There is already a report for that date. Edit that one.");
        (report.ReportDate, report.Summary) = (dto.ReportDate, summary);
        await Db.SaveChangesAsync(ct);
        return Ok(new SitRepDto(report.Id, report.ReportDate, report.Summary, report.CreatedBy));
    }

    [HttpDelete("{id:int}")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<IActionResult> Delete(int drId, int id, CancellationToken ct)
    {
        if (await RefusedAsync(drId, ct) is { } refused) return refused;
        var report = await Db.SitReps.FirstOrDefaultAsync(s => s.Id == id && s.DisasterResponseId == drId, ct);
        if (report is null) return NotFound();
        Db.SitReps.Remove(report);
        await Db.SaveChangesAsync(ct);
        return NoContent();
    }
}
