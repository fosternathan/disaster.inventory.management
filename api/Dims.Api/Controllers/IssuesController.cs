using Dims.Api.Auth;
using Dims.Application.Abstractions;
using Dims.Application.Dtos;
using Dims.Application.Mapping;
using Dims.Application.Validation;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

/// <summary>
/// Issue and return: handing equipment to a person or a function at a location, and taking it back. Legacy: the `Property Issue` and
/// `Property Return` forms and the `History` table. Issuing a case issues what is in it too, and everything issued leaves its case.
/// </summary>
[ApiController]
[Route("api/disaster-responses/{drId:int}/issues")]
public class IssuesController(IApplicationDbContext db, IDrAccessScope scope, ICurrentUserService currentUser, ILogger<IssuesController> logger)
    : DrScopedController(db, scope)
{
    private static readonly IssueItemsValidator IssueValidator = new();
    private static readonly ReturnItemsValidator ReturnValidator = new();

    private static IQueryable<IssueDto> Project(IQueryable<IssueRecord> records) => records.Select(r => new IssueDto(
        r.Id, r.ItemId, r.Item!.ItemNumber, r.Item.Description, r.Item.ItemType!.Name, r.Item.SerialNumber,
        r.StaffId, r.Staff != null ? r.Staff.FirstName + " " + r.Staff.LastName : "", r.Staff != null ? r.Staff.MemberNumber : "",
        r.LocationId, r.Location!.Name, r.ActivityCode, r.IssuedAtUtc, r.IssuedBy, r.ReturnedAtUtc, r.ReturnedBy, r.Accessories, r.Comments,
        r.FunctionalGroupCode, r.PositionCode, r.Item.AssetNumber, r.Staff != null ? r.Staff.Email : ""));

    private Task<bool> IsActiveValueAsync(LookupCategory category, string code, CancellationToken ct) =>
        Db.LookupValues.AnyAsync(v => v.Category == category && v.Code == code && v.IsActive, ct);

    /// <summary>The DR's issue history, newest first. <c>open=true</c> lists what is still out; <c>itemId</c> and <c>staffId</c> give one item's or person's history.</summary>
    [HttpGet]
    public async Task<ActionResult<List<IssueDto>>> GetAll(int drId, [FromQuery] bool open, [FromQuery] int? itemId, [FromQuery] int? staffId, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        var query = Db.IssueRecords.AsNoTracking().Where(r => r.DisasterResponseId == drId);
        if (open) query = query.Where(r => r.ReturnedAtUtc == null);
        if (itemId is not null) query = query.Where(r => r.ItemId == itemId);
        if (staffId is not null) query = query.Where(r => r.StaffId == staffId);
        return await Project(query.OrderByDescending(r => r.IssuedAtUtc).ThenByDescending(r => r.Id)).ToListAsync(ct);
    }

    /// <summary>
    /// The Group, Activity and Position choices for the person receiving equipment, and which go together. Here so a DR user can
    /// choose them without access to the lookup lists.
    /// </summary>
    [HttpGet("gap")]
    public async Task<ActionResult<GapDto>> Gap(int drId, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        var values = await Db.LookupValues.AsNoTracking()
            .Where(v => v.IsActive && (v.Category == LookupCategory.FunctionalGroup || v.Category == LookupCategory.Activity || v.Category == LookupCategory.StaffPosition))
            .OrderBy(v => v.SortOrder).ThenBy(v => v.Name).ToListAsync(ct);
        List<GapValueDto> Of(LookupCategory category) => values.Where(v => v.Category == category).Select(v => new GapValueDto(v.Code, v.Name)).ToList();
        return new GapDto(Of(LookupCategory.FunctionalGroup), Of(LookupCategory.Activity), Of(LookupCategory.StaffPosition),
            GapDefaults.Combinations.Select(c => new GapCombinationDto(c.Group, c.Activity, c.Position)).ToList());
    }

    private bool IsCenterStaff => ShippingRules.CanSendFromLogisticsCenter(currentUser.EquipmentRole);

    /// <summary>A location of this DR, or for the center's staff the warehouse, which is on no DR.</summary>
    private Task<Location?> IssuePlaceAsync(int drId, int locationId, CancellationToken ct)
    {
        var center = IsCenterStaff;
        return Db.Locations.AsNoTracking().FirstOrDefaultAsync(l => l.Id == locationId && ((l.DisasterResponseId == drId || (l.DisasterResponseId != null && l.AlsoOn.Any(a => a.DisasterResponseId == drId))) || (center && l.IsLogisticsCenter)), ct);
    }

    /// <summary>
    /// Hands issued equipment back to Logistics Fulfillment while the person keeps it, as when a DR closes but some staff stay. It
    /// leaves the DR's inventory and is returned to the warehouse.
    /// </summary>
    [HttpPost("national")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<ActionResult<List<IssueDto>>> ToNational(int drId, ReturnItemsDto dto, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        if (!IsCenterStaff) return StatusCode(StatusCodes.Status403Forbidden, "Only Logistics Fulfillment staff, Full Access or an Admin can move equipment to national control.");
        if (FirstError(ReturnValidator, dto) is { } error) return BadRequest(error);
        var warehouse = await Db.Locations.AsNoTracking().FirstOrDefaultAsync(l => l.Id == dto.LocationId && l.IsLogisticsCenter, ct);
        if (warehouse is null) return BadRequest("Choose the warehouse it will be returned to.");

        var ids = dto.IssueIds.Distinct().ToList();
        var records = await Db.IssueRecords.Include(r => r.Item).Where(r => ids.Contains(r.Id) && r.DisasterResponseId == drId).ToListAsync(ct);
        if (records.Count != ids.Count) return NotFound();
        foreach (var record in records.Where(r => r.ReturnedAtUtc is null))
        {
            record.LocationId = warehouse.Id;
            record.Item!.NationalControl = true;
        }
        try
        {
            await Db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Conflict(ConcurrencyTokens.ConflictMessage);
        }
        logger.LogInformation("{Count} issued item(s) of DR {DisasterResponseId} moved to national control by {User}.", records.Count, drId, currentUser.UserName);
        return await Project(Db.IssueRecords.AsNoTracking().Where(r => ids.Contains(r.Id))).ToListAsync(ct);
    }

    [HttpPost]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<ActionResult<List<IssueDto>>> Issue(int drId, IssueItemsDto dto, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        if (await LackingAsync(drId, DrPermission.Issuing, ct) is { } lacking) return lacking;
        if (FirstError(IssueValidator, dto) is { } error) return BadRequest(error);

        // A request the device already sent (the offline queue replaying) answers with what it did the first time.
        if (dto.RequestId is { } requestId)
        {
            var earlier = await Project(Db.IssueRecords.AsNoTracking().Where(r => r.DisasterResponseId == drId && r.ClientRequestId == requestId)).ToListAsync(ct);
            if (earlier.Count > 0) return earlier;
        }

        var location = await IssuePlaceAsync(drId, dto.LocationId, ct);
        if (location is null) return BadRequest("Choose a location in this Disaster Response.");
        if (location.DateClosed is not null) return BadRequest("That location is closed.");

        var group = Clean(dto.GroupCode);
        var activity = Clean(dto.ActivityCode);
        var position = Clean(dto.PositionCode);
        if (!await IsActiveValueAsync(LookupCategory.FunctionalGroup, group, ct)) return BadRequest("Choose the group it is issued to.");
        if (activity.Length > 0 && !await IsActiveValueAsync(LookupCategory.Activity, activity, ct)) return BadRequest("Choose an activity from the list.");
        if (position.Length > 0 && !await IsActiveValueAsync(LookupCategory.StaffPosition, position, ct)) return BadRequest("Choose a position from the list.");
        if (GapDefaults.Problem(group, activity, position) is { } mismatch) return BadRequest(mismatch);

        Staff? person = null;
        if (dto.StaffId is { } staffId)
        {
            person = await Db.Staff.AsNoTracking().FirstOrDefaultAsync(s => s.Id == staffId && s.DisasterResponseId == drId && s.IsActive, ct);
            if (person is null) return BadRequest("Choose a person on this Disaster Response.");
        }

        var ids = dto.ItemIds.Distinct().ToList();
        var chosen = await Db.InventoryItems.Include(i => i.ItemType).Include(i => i.Location).Include(i => i.ParentCase)
            .Where(i => ids.Contains(i.Id) && i.DisasterResponseId == drId).ToListAsync(ct);
        if (chosen.Count != ids.Count) return BadRequest("Choose items in this Disaster Response.");
        foreach (var item in chosen)
        {
            if (!item.IsActive) return Conflict($"{item.ItemNumber} is retired.");
            if (item.Status != ItemStatus.InStock) return Conflict($"{item.ItemNumber} is not in stock.");
            // It comes out of its case first, by opening the case; a whole case is still issued with what is in it.
            if (item.ParentCase is { } holder) return Conflict($"{item.ItemNumber} is in case {holder.ItemNumber}. Open the case and take it out before issuing it.");
        }

        // A case takes its contents with it (legacy: the "issued as contents of" records).
        var caseIds = chosen.Where(i => i.ItemType!.IsCase).Select(i => i.Id).ToList();
        var contents = (await CaseTree.InsideAsync(Db.InventoryItems.Include(i => i.ItemType).Include(i => i.Location)
            .Where(i => i.Status == ItemStatus.InStock && i.IsActive), caseIds, ct)).Select(d => d.Item).Where(i => !ids.Contains(i.Id)).ToList();
        var all = chosen.Concat(contents).OrderBy(i => i.ItemNumber).ToList();

        if (currentUser.EquipmentRole == AppRole.DrUser && all.FirstOrDefault(i => i.Location is { IsLogisticsCenter: true }) is { } warehoused)
            return StatusCode(StatusCodes.Status403Forbidden, $"{warehoused.ItemNumber} is in a warehouse. Only Logistics Fulfillment staff, Full Access or an Admin can issue it.");
        if (person is null && all.FirstOrDefault(i => i.ItemType!.NameRequiredForIssue) is { } named)
            return BadRequest($"{named.ItemNumber} is a {named.ItemType!.Description}, which must be issued to a named person.");

        var caseNumbers = all.Where(i => i.ItemType!.IsCase).ToDictionary(i => i.Id, i => i.ItemNumber);
        // Taking something out of a case breaks its seal, and the seals of the cases around it.
        foreach (var opened in await CaseTree.AroundAsync(Db.InventoryItems, all.Select(i => i.ParentCaseId).ToList(), ct)) opened.IsSealed = false;
        var comments = Clean(dto.Comments);
        var now = DateTime.UtcNow;
        // What goes out with each item: its ticked accessories, plus anything else typed (for the items chosen, not a case's contents).
        var accessories = all.ToDictionary(i => i.Id, i => Accessories.Join(
            (dto.ItemAccessories?.GetValueOrDefault(i.Id) ?? []).Concat(ids.Contains(i.Id) ? [Clean(dto.Accessories)] : [])));
        if (all.FirstOrDefault(i => accessories[i.Id].Length > 500) is { } overfull)
            return BadRequest($"The accessories for {overfull.ItemNumber} can be at most 500 characters.");

        var records = new List<IssueRecord>();
        foreach (var item in all)
        {
            var note = item.ParentCaseId is { } parent && caseNumbers.TryGetValue(parent, out var caseNumber)
                ? $"Issued as contents of {caseNumber}. {comments}".Trim()
                : comments;
            records.Add(new IssueRecord
            {
                DisasterResponseId = drId,
                ItemId = item.Id,
                StaffId = person?.Id,
                LocationId = location.Id,
                ActivityCode = activity,
                FunctionalGroupCode = group,
                PositionCode = position,
                IssuedAtUtc = now,
                IssuedBy = currentUser.UserName,
                Accessories = accessories[item.Id],
                Comments = note.Length > 500 ? note[..500] : note,
                ClientRequestId = dto.RequestId,
            });
            item.Status = ItemStatus.Issued;
            item.LocationId = null;
            // Issued equipment is in no case; it is packed again when it next goes into one.
            item.ParentCaseId = null;
            item.IsSealed = false;
        }
        Db.IssueRecords.AddRange(records);

        try
        {
            await Db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Conflict(ConcurrencyTokens.ConflictMessage);
        }
        logger.LogInformation("{Count} item(s) issued in DR {DisasterResponseId} by {User}.", records.Count, drId, currentUser.UserName);
        var newIds = records.Select(r => r.Id).ToList();
        return await Project(Db.IssueRecords.AsNoTracking().Where(r => newIds.Contains(r.Id)).OrderBy(r => r.Item!.ItemNumber)).ToListAsync(ct);
    }

    /// <summary>Returns issued items to stock. A record already returned is left alone, so a replayed request changes nothing.</summary>
    [HttpPost("return")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<ActionResult<List<IssueDto>>> Return(int drId, ReturnItemsDto dto, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        if (await LackingAsync(drId, DrPermission.Issuing, ct) is { } lacking) return lacking;
        if (FirstError(ReturnValidator, dto) is { } error) return BadRequest(error);

        var location = await IssuePlaceAsync(drId, dto.LocationId, ct);
        if (location is null) return BadRequest("Choose a location in this Disaster Response.");
        if (location.DateClosed is not null) return BadRequest("That location is closed.");

        var ids = dto.IssueIds.Distinct().ToList();
        var records = await Db.IssueRecords.Include(r => r.Item).ThenInclude(i => i!.ParentCase)
            .Where(r => ids.Contains(r.Id) && r.DisasterResponseId == drId).ToListAsync(ct);
        if (records.Count != ids.Count) return NotFound();
        if (!IsCenterStaff && records.FirstOrDefault(r => r.ReturnedAtUtc is null && r.Item!.NationalControl) is { } national)
            return StatusCode(StatusCodes.Status403Forbidden, $"{national.Item!.ItemNumber} is under national control. Logistics Fulfillment takes it back.");

        var comments = Clean(dto.Comments);
        var now = DateTime.UtcNow;
        var open = records.Where(r => r.ReturnedAtUtc is null).ToList();
        var returning = open.Select(r => r.ItemId).ToHashSet();
        foreach (var record in open)
        {
            record.ReturnedAtUtc = now;
            record.ReturnedBy = currentUser.UserName;
            if (comments.Length > 0)
            {
                var joined = record.Comments.Length > 0 ? $"{record.Comments} Return: {comments}" : $"Return: {comments}";
                record.Comments = joined.Length > 500 ? joined[..500] : joined;
            }
            var item = record.Item!;
            item.Status = ItemStatus.InStock;
            item.LocationId = location.Id;
            // Coming back onto a DR's own shelf makes it the DR's again.
            if (location.DisasterResponseId is not null) item.NationalControl = false;
            // It stays in its case only if the case is here too (coming back with it, or already on the shelf at this location).
            if (item.ParentCase is { } parent && !returning.Contains(parent.Id) && (parent.Status != ItemStatus.InStock || parent.LocationId != location.Id))
                item.ParentCaseId = null;
        }

        try
        {
            await Db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Conflict(ConcurrencyTokens.ConflictMessage);
        }
        logger.LogInformation("{Count} item(s) returned in DR {DisasterResponseId} by {User}.", open.Count, drId, currentUser.UserName);
        return await Project(Db.IssueRecords.AsNoTracking().Where(r => ids.Contains(r.Id)).OrderBy(r => r.Item!.ItemNumber)).ToListAsync(ct);
    }
}
