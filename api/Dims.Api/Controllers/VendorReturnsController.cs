using Dims.Api.Auth;
using Dims.Application.Abstractions;
using Dims.Application.Dtos;
using Dims.Application.Validation;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

/// <summary>
/// Sending equipment back to its vendor. Legacy: the `Return To Vendor` forms, `mdlReturnToVendor` and the `Returned To Vendor`
/// table. A case goes back whole, so it cannot while any of its contents is out. The DR user role has no vendor returns
/// (see RoleSeeder), so every action refuses it.
/// </summary>
[ApiController]
[Route("api/disaster-responses/{drId:int}/vendor-returns")]
public class VendorReturnsController(IApplicationDbContext db, IDrAccessScope scope, ICurrentUserService currentUser, ILogger<VendorReturnsController> logger)
    : DrScopedController(db, scope)
{
    /// <summary>Legacy: a return can be dated at most this many days before or after today.</summary>
    public const int DateWindowDays = 10;

    private static readonly CreateVendorReturnValidator CreateValidator = new();

    /// <summary>Carriers that print a label from the vendor's address.</summary>
    private static readonly string[] NeedsVendorAddress = ["FedExShipManager", "FedExOnline"];

    private static IQueryable<VendorReturnDto> Project(IQueryable<VendorReturn> returns) => returns.Select(r => new VendorReturnDto(
        r.Id, r.ItemId, r.Item!.ItemNumber, r.Item.Description, r.Item.ItemType!.Name, r.Item.SerialNumber, r.VendorId, r.Vendor!.CompanyName,
        r.ReturnedAtUtc, r.MethodCode, r.TrackingNumber, r.Reason, r.Item.ParentCase != null ? r.Item.ParentCase.ItemNumber : ""));

    [HttpGet]
    public async Task<ActionResult<List<VendorReturnDto>>> GetAll(int drId, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        if (NotForDrUsers() is { } refused) return refused;
        return await Project(Db.VendorReturns.AsNoTracking().Where(r => r.DisasterResponseId == drId)
            .OrderByDescending(r => r.ReturnedAtUtc).ThenBy(r => r.Item!.ItemNumber)).ToListAsync(ct);
    }

    [HttpGet("options")]
    public async Task<ActionResult<VendorReturnOptionsDto>> Options(int drId, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        if (NotForDrUsers() is { } refused) return refused;
        var methods = await Db.LookupValues.AsNoTracking().Where(v => v.Category == LookupCategory.ReturnMethod && v.IsActive)
            .OrderBy(v => v.SortOrder).ThenBy(v => v.Name).Select(v => new ReturnMethodDto(v.Code, v.Name)).ToListAsync(ct);
        var onShelf = await Db.InventoryItems.AsNoTracking()
            .Where(i => i.DisasterResponseId == drId && i.ParentCaseId == null && i.IsActive && i.Status == ItemStatus.InStock)
            .OrderBy(i => i.ItemNumber)
            .Select(i => new { i.Id, i.ItemNumber, i.Description, i.SerialNumber, i.VendorId, i.ItemType!.IsCase })
            .ToListAsync(ct);
        var ids = onShelf.Select(i => i.Id).ToList();
        var contents = await Db.InventoryItems.AsNoTracking()
            .Where(i => i.ParentCaseId != null && ids.Contains(i.ParentCaseId.Value) && i.IsActive && i.Status != ItemStatus.ReturnedToVendor)
            .Select(i => new { Case = i.ParentCaseId!.Value, i.Status }).ToListAsync(ct);
        var shipping = (await Db.ShipmentCases.AsNoTracking().Where(c => ids.Contains(c.CaseItemId) && !c.IsReceived).Select(c => c.CaseItemId).ToListAsync(ct)).ToHashSet();
        var byCase = contents.ToLookup(c => c.Case, c => c.Status);
        return new VendorReturnOptionsDto(methods, onShelf.Select(i => new ReturnableDto(i.Id, i.ItemNumber, i.Description, i.SerialNumber, i.VendorId, i.IsCase,
            byCase[i.Id].Count(), Blocker(shipping.Contains(i.Id), byCase[i.Id].Count(s => s != ItemStatus.InStock)))).ToList());
    }

    private static string Blocker(bool onShipment, int notInStock) =>
        onShipment ? "It is on a shipment."
        : notInStock > 0 ? $"{notInStock} of its items {(notInStock == 1 ? "is" : "are")} issued, in transit or missing."
        : "";

    [HttpPost]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<ActionResult<List<VendorReturnDto>>> Create(int drId, CreateVendorReturnDto dto, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        if (NotForDrUsers() is { } refused) return refused;
        if (FirstError(CreateValidator, dto) is { } error) return BadRequest(error);

        var method = Clean(dto.MethodCode);
        if (!await Db.LookupValues.AnyAsync(v => v.Category == LookupCategory.ReturnMethod && v.Code == method && v.IsActive, ct))
            return BadRequest("Choose how it is being returned from the list.");
        var vendor = await Db.Vendors.AsNoTracking().FirstOrDefaultAsync(v => v.Id == dto.VendorId && (v.DisasterResponseId == drId || v.DisasterResponseId == null), ct);
        if (vendor is null) return BadRequest("Choose a vendor from this Disaster Response or a national vendor.");
        if (NeedsVendorAddress.Contains(method) && new[] { vendor.AddressLine1, vendor.City, vendor.State, vendor.ZipCode }.Any(string.IsNullOrWhiteSpace))
            return BadRequest($"{vendor.CompanyName} needs a street, city, state and ZIP code before it can be shipped to. Edit the vendor first.");

        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var date = dto.ShipDate ?? today;
        if (Math.Abs(date.DayNumber - today.DayNumber) > DateWindowDays) return BadRequest($"The ship date must be within {DateWindowDays} days of today.");

        var lines = dto.Lines.DistinctBy(l => l.ItemId).ToDictionary(l => l.ItemId, l => Clean(l.TrackingNumber));
        if (method == "FedExOnline" && lines.Values.Any(t => t.Length == 0)) return BadRequest("Enter the FedEx tracking number for each one.");

        var ids = lines.Keys.ToList();
        var chosen = await Db.InventoryItems.Include(i => i.ItemType).Include(i => i.ParentCase)
            .Where(i => ids.Contains(i.Id) && i.DisasterResponseId == drId).ToListAsync(ct);
        if (chosen.Count != ids.Count) return BadRequest("Choose items in this Disaster Response.");
        var contents = await Db.InventoryItems
            .Where(i => i.ParentCaseId != null && ids.Contains(i.ParentCaseId.Value) && i.IsActive && i.Status != ItemStatus.ReturnedToVendor)
            .ToListAsync(ct);
        var shipping = (await Db.ShipmentCases.AsNoTracking().Where(c => ids.Contains(c.CaseItemId) && !c.IsReceived).Select(c => c.CaseItemId).ToListAsync(ct)).ToHashSet();

        foreach (var item in chosen)
        {
            if (!item.IsActive) return Conflict($"{item.ItemNumber} is retired.");
            if (item.Status != ItemStatus.InStock) return Conflict($"{item.ItemNumber} is not in stock.");
            if (item.ParentCase is { } parent) return Conflict($"{item.ItemNumber} is in {parent.ItemNumber}. Return the case, or take it out first.");
            if (item.VendorId is { } own && own != vendor.Id) return Conflict($"{item.ItemNumber} came from a different vendor.");
            var blocker = Blocker(shipping.Contains(item.Id), contents.Count(c => c.ParentCaseId == item.Id && c.Status != ItemStatus.InStock));
            if (blocker.Length > 0) return Conflict($"{item.ItemNumber} cannot be returned. {blocker}");
        }

        var reason = Clean(dto.Reason);
        var when = date.ToDateTime(TimeOnly.FromDateTime(DateTime.UtcNow), DateTimeKind.Utc);
        var records = new List<VendorReturn>();
        foreach (var item in chosen.Concat(contents))
        {
            var tracking = lines.GetValueOrDefault(item.Id) ?? lines.GetValueOrDefault(item.ParentCaseId ?? 0) ?? "";
            item.VendorId ??= vendor.Id;
            item.Status = ItemStatus.ReturnedToVendor;
            item.LocationId = null;
            records.Add(new VendorReturn
            {
                DisasterResponseId = drId,
                ItemId = item.Id,
                VendorId = vendor.Id,
                ReturnedAtUtc = when,
                MethodCode = method,
                TrackingNumber = tracking,
                Reason = reason,
            });
        }
        Db.VendorReturns.AddRange(records);

        try
        {
            await Db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Conflict(ConcurrencyTokens.ConflictMessage);
        }
        logger.LogInformation("{Count} item(s) returned to vendor in DR {DisasterResponseId} by {User}.", records.Count, drId, currentUser.UserName);
        var newIds = records.Select(r => r.Id).ToList();
        return await Project(Db.VendorReturns.AsNoTracking().Where(r => newIds.Contains(r.Id)).OrderBy(r => r.Item!.ItemNumber)).ToListAsync(ct);
    }

    private ObjectResult? NotForDrUsers() => currentUser.Role == AppRole.DrUser
        ? StatusCode(StatusCodes.Status403Forbidden, "Vendor returns are done by Logistics Fulfillment staff, Full Access or an Admin.")
        : null;

    /// <summary>The record and, for a case, the records of what went back in it.</summary>
    private async Task<List<VendorReturn>> WithContentsAsync(int drId, VendorReturn record, CancellationToken ct) =>
        await Db.VendorReturns.Include(r => r.Item)
            .Where(r => r.DisasterResponseId == drId && (r.Id == record.Id || (r.Item!.ParentCaseId == record.ItemId && r.ReturnedAtUtc == record.ReturnedAtUtc)))
            .ToListAsync(ct);

    /// <summary>Adds or corrects the tracking number, for a label made after the return was recorded.</summary>
    [HttpPut("{id:int}/tracking")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<IActionResult> SetTracking(int drId, int id, SetReturnTrackingDto dto, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        if (NotForDrUsers() is { } refused) return refused;
        var tracking = Clean(dto.TrackingNumber);
        if (tracking.Length > 60) return BadRequest("A tracking number can be at most 60 characters.");
        var record = await Db.VendorReturns.FirstOrDefaultAsync(r => r.Id == id && r.DisasterResponseId == drId, ct);
        if (record is null) return NotFound();
        foreach (var each in await WithContentsAsync(drId, record, ct)) each.TrackingNumber = tracking;
        await Db.SaveChangesAsync(ct);
        return NoContent();
    }

    /// <summary>Undoes a return made by mistake: the item (and a case's contents) goes back on the shelf at a location.</summary>
    [HttpDelete("{id:int}")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<IActionResult> Undo(int drId, int id, [FromQuery] int locationId, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        if (NotForDrUsers() is { } refused) return refused;
        var record = await Db.VendorReturns.Include(r => r.Item).ThenInclude(i => i!.ParentCase)
            .FirstOrDefaultAsync(r => r.Id == id && r.DisasterResponseId == drId, ct);
        if (record is null) return NotFound();
        var location = await Db.Locations.AsNoTracking().FirstOrDefaultAsync(l => l.Id == locationId && l.DisasterResponseId == drId, ct);
        if (location is null) return BadRequest("Choose a location in this Disaster Response.");
        if (location.DateClosed is not null) return BadRequest("That location is closed.");
        if (record.Item!.ParentCase is { Status: ItemStatus.ReturnedToVendor } parent)
            return Conflict($"{record.Item.ItemNumber} went back in {parent.ItemNumber}. Undo the case's return instead.");

        var all = await WithContentsAsync(drId, record, ct);
        foreach (var each in all)
        {
            each.Item!.Status = ItemStatus.InStock;
            each.Item.LocationId = location.Id;
        }
        Db.VendorReturns.RemoveRange(all);
        try
        {
            await Db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Conflict(ConcurrencyTokens.ConflictMessage);
        }
        logger.LogInformation("Vendor return of {Count} item(s) undone in DR {DisasterResponseId} by {User}.", all.Count, drId, currentUser.UserName);
        return NoContent();
    }
}
