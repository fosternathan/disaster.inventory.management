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
/// The equipment of one Disaster Response. Legacy: the `Inventory` form. Shipping, issuing and counting change an item's status through
/// their own endpoints; here an item is added, described, packed into or out of a case, moved, retired or brought back.
/// </summary>
[ApiController]
[Route("api/disaster-responses/{drId:int}/inventory")]
public class InventoryController(IApplicationDbContext db, IDrAccessScope scope, ICurrentUserService currentUser, ILogger<InventoryController> logger)
    : DrScopedController(db, scope)
{
    private static readonly UpsertInventoryItemValidator Validator = new();

    /// <summary>
    /// Everyone who can reach a DR can view its inventory. Anyone on the DR who can edit equipment can change the items at the DR's
    /// locations. Items in a warehouse (a national location marked as one) need warehouse access: Logistics Fulfillment staff,
    /// Full Access and Admin have it, a DR user does not.
    /// </summary>
    private bool IsDrUser => currentUser.EquipmentRole == AppRole.DrUser;

    private IQueryable<InventoryItemDto> Project(IQueryable<InventoryItem> items)
    {
        var drUser = IsDrUser;
        return items.Select(i => new InventoryItemDto(
        i.Id, i.DisasterResponseId, i.ItemNumber, i.AssetNumber, i.SerialNumber, i.Description,
        i.ItemTypeId, i.ItemType!.Name, i.ItemType.IsCase, i.Manufacturer, i.ModelNumber,
        i.ParentCaseId, i.ParentCase != null ? i.ParentCase.ItemNumber : null, i.Status, i.LocationId,
        // Something issued is on no shelf; it is listed at the location it was issued at.
        i.Location != null ? i.Location.Name : Db.IssueRecords.Where(r => r.ItemId == i.Id && r.ReturnedAtUtc == null).Select(r => r.Location!.Name).FirstOrDefault(),
        i.VendorId, i.Vendor != null ? i.Vendor.CompanyName : null, i.PurchasePrice, i.ReceivedVia, i.DateInStockUtc, i.IsActive,
        Db.InventoryItems.Count(c => c.ParentCaseId == i.Id),
        i.CreatedAtUtc, i.CreatedBy, i.ModifiedAtUtc, i.ModifiedBy, null,
        i.Location != null && i.Location.IsLogisticsCenter,
        !(drUser && i.Location != null && i.Location.IsLogisticsCenter), i.Accessories,
        // National equipment (a national vendor, or kept at the center) is not a DR user's to retire.
        !(drUser && ((i.Location != null && i.Location.IsLogisticsCenter) || (i.Vendor != null && i.Vendor.DisasterResponseId == null))), i.MaintenanceNote,
        i.LengthInches, i.WidthInches, i.HeightInches, i.IsSealed, i.SealNumber));
    }

    private const string NotYourItemMessage = "This item is in a warehouse. Only Logistics Fulfillment staff, Full Access or an Admin can edit or retire it.";

    private const string NationalItemMessage = "This is national equipment (it came from a national vendor). Only Logistics Fulfillment staff, Full Access or an Admin can edit it, retire it or bring it back.";

    /// <summary>True when the signed-in role is a DR user and did not add the item.</summary>
    private async Task<bool> LockedForRoleAsync(int id, CancellationToken ct) =>
        IsDrUser && !(await Project(Db.InventoryItems.AsNoTracking().Where(i => i.Id == id)).Select(d => d.CanModify).FirstAsync(ct));

    private async Task<InventoryItemDto> LoadDtoAsync(int id, CancellationToken ct)
    {
        var dto = await Project(Db.InventoryItems.AsNoTracking().Where(i => i.Id == id)).FirstAsync(ct);
        var version = await Db.InventoryItems.AsNoTracking().Where(i => i.Id == id).Select(i => i.RowVersion).FirstAsync(ct);
        return dto with { RowVersion = EntityMappingExtensions.RowVersionOf(version) };
    }

    /// <summary>Missing stock is not part of any site's or DR's inventory. The center's staff can still ask for it by status.</summary>
    private IQueryable<InventoryItem> Shown(IQueryable<InventoryItem> items, ItemStatus? status) =>
        // Missing items, and ones sent to an outside place, are no longer the DR's to see; the center can ask for them by status.
        status is ItemStatus.Missing or ItemStatus.ReturnedToVendor && ShippingRules.CanSendFromLogisticsCenter(currentUser.EquipmentRole)
            ? items
            // Something sent outside is at that place; older vendor returns have no location and are still listed.
            : items.Where(i => i.Status != ItemStatus.Missing && !(i.Status == ItemStatus.ReturnedToVendor && i.LocationId != null));

    [HttpGet]
    public async Task<ActionResult<List<InventoryItemDto>>> GetAll(
        int drId, [FromQuery] ItemStatus? status, [FromQuery] int? locationId, [FromQuery] int? itemTypeId, [FromQuery] int? parentCaseId,
        [FromQuery] string? q, [FromQuery] bool includeInactive, CancellationToken ct, [FromQuery] bool includeWarehouse = false)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        var items = Db.InventoryItems.AsNoTracking().Where(i => i.DisasterResponseId == drId && !i.NationalControl);
        // Received back by the warehouse, it is no longer on this DR. The center's staff ask for it where they issue from or pack at the warehouse.
        if (!includeWarehouse || IsDrUser) items = items.Where(StockTiles.NotAtWarehouse);
        var query = Filtered(Shown(items, status), status, locationId, itemTypeId, parentCaseId, q, includeInactive);
        // Order the entities, then project: ordering the projected DTO (which holds a correlated count) cannot be translated to SQL.
        return await Project(query.OrderBy(i => i.ItemNumber)).ToListAsync(ct);
    }

    /// <summary>Inventory across every Disaster Response the user can reach (all of them, or a DR user's assigned ones), for the header's All DRs view.</summary>
    [HttpGet("~/api/inventory")]
    public async Task<ActionResult<List<InventoryItemDto>>> GetAcrossDrs(
        [FromQuery] ItemStatus? status, [FromQuery] int? itemTypeId, [FromQuery] string? q, [FromQuery] bool includeInactive, CancellationToken ct)
    {
        var query = Db.InventoryItems.AsNoTracking();
        if (await ReachableDrIdsAsync(ct) is { } reachable) query = query.Where(i => reachable.Contains(i.DisasterResponseId));
        if (IsDrUser) query = query.Where(i => !i.NationalControl).Where(StockTiles.NotAtWarehouse);
        query = Filtered(Shown(query, status), status, null, itemTypeId, null, q, includeInactive);
        return await Project(query.OrderBy(i => i.DisasterResponse!.DrNumber).ThenBy(i => i.ItemNumber)).ToListAsync(ct);
    }

    private static IQueryable<InventoryItem> Filtered(
        IQueryable<InventoryItem> query, ItemStatus? status, int? locationId, int? itemTypeId, int? parentCaseId, string? q, bool includeInactive)
    {
        if (!includeInactive) query = query.Where(i => i.IsActive);
        if (status is not null) query = query.Where(i => i.Status == status);
        if (locationId is not null) query = query.Where(i => i.LocationId == locationId);
        if (itemTypeId is not null) query = query.Where(i => i.ItemTypeId == itemTypeId);
        if (parentCaseId is not null) query = query.Where(i => i.ParentCaseId == parentCaseId);
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim();
            query = query.Where(i => i.ItemNumber.Contains(term) || i.SerialNumber.Contains(term) || i.AssetNumber.Contains(term) || i.Description.Contains(term));
        }
        return query;
    }

    [HttpGet("{id:int}")]
    public async Task<ActionResult<InventoryItemDto>> GetById(int drId, int id, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        if (!await Db.InventoryItems.AnyAsync(i => i.Id == id && i.DisasterResponseId == drId, ct)) return NotFound();
        return await LoadDtoAsync(id, ct);
    }

    /// <summary>Finds an item by its item, serial or asset number (what a scanner reads).</summary>
    [HttpGet("lookup")]
    public async Task<ActionResult<InventoryItemDto>> Lookup(int drId, [FromQuery] string number, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        var n = Clean(number);
        if (n.Length == 0) return BadRequest("Give the number to look up.");
        var id = await InventoryLookup.FindIdAsync(Db, drId, n, ct);
        return id is null ? NotFound() : await LoadDtoAsync(id.Value, ct);
    }

    [HttpPost]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<ActionResult<InventoryItemDto>> Create(int drId, UpsertInventoryItemDto dto, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        if (await LackingAsync(drId, Dims.Domain.Enums.DrPermission.Inventory, ct) is { } lacking) return lacking;
        if (FirstError(Validator, dto) is { } error) return BadRequest(error);
        var number = Clean(dto.ItemNumber);
        if (await Db.InventoryItems.AnyAsync(i => i.DisasterResponseId == drId && i.ItemNumber == number, ct))
            return Conflict($"Item number {number} already exists in this Disaster Response.");

        var entity = new InventoryItem { DisasterResponseId = drId, Status = ItemStatus.InStock, DateInStockUtc = DateTime.UtcNow };
        if (await ApplyAsync(entity, dto, drId, ct) is { } problem) return BadRequest(problem);

        Db.InventoryItems.Add(entity);
        await Db.SaveChangesAsync(ct);
        logger.LogInformation("Item {ItemId} ({ItemNumber}) created in DR {DisasterResponseId} by {User}.", entity.Id, entity.ItemNumber, drId, currentUser.UserName);
        return CreatedAtAction(nameof(GetById), new { drId, id = entity.Id }, await LoadDtoAsync(entity.Id, ct));
    }

    [HttpPut("{id:int}")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<ActionResult<InventoryItemDto>> Update(int drId, int id, UpsertInventoryItemDto dto, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        if (await LackingAsync(drId, Dims.Domain.Enums.DrPermission.Inventory, ct) is { } lacking) return lacking;
        if (FirstError(Validator, dto) is { } error) return BadRequest(error);
        var entity = await Db.InventoryItems.FirstOrDefaultAsync(i => i.Id == id && i.DisasterResponseId == drId, ct);
        if (entity is null) return NotFound();
        if (await LockedForRoleAsync(id, ct)) return StatusCode(StatusCodes.Status403Forbidden, NotYourItemMessage);
        if (IsDrUser && !(await Project(Db.InventoryItems.AsNoTracking().Where(i => i.Id == id)).Select(d => d.CanRetire).FirstAsync(ct)))
            return StatusCode(StatusCodes.Status403Forbidden, NationalItemMessage);
        var number = Clean(dto.ItemNumber);
        if (await Db.InventoryItems.AnyAsync(i => i.DisasterResponseId == drId && i.ItemNumber == number && i.Id != id, ct))
            return Conflict($"Item number {number} already exists in this Disaster Response.");
        if (!ConcurrencyTokens.TryApply(Db, entity, dto.RowVersion)) return BadRequest("The row version is not valid.");

        // Packing or unpacking, and changing the type, only make sense for something that is on the shelf.
        var packingChanged = dto.ParentCaseId != entity.ParentCaseId;
        if ((packingChanged || dto.ItemTypeId != entity.ItemTypeId) && entity.Status != ItemStatus.InStock)
            return Conflict("Only an item that is in stock can change its type or be packed into or out of a case.");
        if (dto.ItemTypeId != entity.ItemTypeId && await Db.InventoryItems.AnyAsync(c => c.ParentCaseId == id, ct))
            return Conflict("A case that holds items cannot change its type. Unpack it first.");

        if (await ApplyAsync(entity, dto, drId, ct) is { } problem) return BadRequest(problem);
        // What is in a case goes where the case goes.
        if (entity.Status == ItemStatus.InStock)
            foreach (var (child, _) in await CaseTree.InsideAsync(Db.InventoryItems.Where(c => c.Status == ItemStatus.InStock), [id], ct))
                child.LocationId = entity.LocationId;
        try
        {
            await Db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Conflict(ConcurrencyTokens.ConflictMessage);
        }
        logger.LogInformation("Item {ItemId} updated by {User}.", id, currentUser.UserName);
        return await LoadDtoAsync(id, ct);
    }

    /// <summary>Moves an item (and, for a case, everything in it) to another location in the same Disaster Response. Only items in stock move.</summary>
    [HttpPost("{id:int}/move")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<ActionResult<InventoryItemDto>> Move(int drId, int id, MoveItemDto dto, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        if (await LackingAsync(drId, Dims.Domain.Enums.DrPermission.Inventory, ct) is { } lacking) return lacking;
        var entity = await Db.InventoryItems.FirstOrDefaultAsync(i => i.Id == id && i.DisasterResponseId == drId, ct);
        if (entity is null) return NotFound();
        if (entity.Status != ItemStatus.InStock) return Conflict("Only an item that is in stock can be moved.");
        if (entity.ParentCaseId is not null) return Conflict("This item is packed in a case. Move the case, or unpack the item first.");
        var location = await Db.Locations.AsNoTracking().FirstOrDefaultAsync(l => l.Id == dto.LocationId && (l.DisasterResponseId == drId || (l.DisasterResponseId != null && l.AlsoOn.Any(a => a.DisasterResponseId == drId))), ct);
        if (location is null) return BadRequest("Choose a location in this Disaster Response.");
        if (location.DateClosed is not null) return BadRequest("That location is closed.");

        entity.LocationId = location.Id;
        foreach (var (child, _) in await CaseTree.InsideAsync(Db.InventoryItems.Where(c => c.Status == ItemStatus.InStock), [id], ct)) child.LocationId = location.Id;
        await Db.SaveChangesAsync(ct);
        logger.LogInformation("Item {ItemId} moved to location {LocationId} by {User}.", id, location.Id, currentUser.UserName);
        return await LoadDtoAsync(id, ct);
    }

    /// <summary>Takes an item out of use (lost value, scrapped). Items that are issued or on a truck cannot be retired.</summary>
    [HttpPost("{id:int}/retire")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public Task<ActionResult<InventoryItemDto>> Retire(int drId, int id, CancellationToken ct) => SetActiveAsync(drId, id, false, ct);

    [HttpPost("{id:int}/reactivate")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public Task<ActionResult<InventoryItemDto>> Reactivate(int drId, int id, CancellationToken ct) => SetActiveAsync(drId, id, true, ct);

    private async Task<ActionResult<InventoryItemDto>> SetActiveAsync(int drId, int id, bool active, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        if (await LackingAsync(drId, Dims.Domain.Enums.DrPermission.Inventory, ct) is { } lacking) return lacking;
        var entity = await Db.InventoryItems.FirstOrDefaultAsync(i => i.Id == id && i.DisasterResponseId == drId, ct);
        if (entity is null) return NotFound();
        if (await LockedForRoleAsync(id, ct)) return StatusCode(StatusCodes.Status403Forbidden, NotYourItemMessage);
        if (IsDrUser && !(await Project(Db.InventoryItems.AsNoTracking().Where(i => i.Id == id)).Select(d => d.CanRetire).FirstAsync(ct)))
            return StatusCode(StatusCodes.Status403Forbidden, NationalItemMessage);
        if (!active && entity.Status is ItemStatus.Issued or ItemStatus.InTransit) return Conflict("An item that is issued or in transit cannot be retired.");
        if (!active && await Db.InventoryItems.AnyAsync(c => c.ParentCaseId == id && c.IsActive, ct)) return Conflict("This case still holds items. Unpack them first.");

        entity.IsActive = active;
        await Db.SaveChangesAsync(ct);
        logger.LogInformation("Item {ItemId} {Action} by {User}.", id, active ? "reactivated" : "retired", currentUser.UserName);
        return await LoadDtoAsync(id, ct);
    }

    /// <summary>Sets the editable fields and checks the rules that tie an item to its type, case, location and vendor.</summary>
    private async Task<string?> ApplyAsync(InventoryItem entity, UpsertInventoryItemDto dto, int drId, CancellationToken ct)
    {
        var type = await Db.ItemTypes.AsNoTracking().FirstOrDefaultAsync(t => t.Id == dto.ItemTypeId, ct);
        if (type is null || (!type.IsActive && type.Id != entity.ItemTypeId)) return "Choose an active item type.";

        InventoryItem? parent = null;
        if (dto.ParentCaseId is { } parentId)
        {
            parent = await Db.InventoryItems.Include(p => p.ItemType).ThenInclude(t => t!.ValidCases)
                .FirstOrDefaultAsync(p => p.Id == parentId && p.DisasterResponseId == drId, ct);
            if (parent is null) return "The case must be in this Disaster Response.";
            if (entity.Id != 0 && (parent.Id == entity.Id
                || (await CaseTree.AroundAsync(Db.InventoryItems.AsNoTracking(), [parent.ParentCaseId], ct)).Any(c => c.Id == entity.Id)))
                return "A case cannot go inside itself.";
            if (parent.ItemType is not { IsCase: true }) return "That item is not a case.";
            if (parent.Status != ItemStatus.InStock || !parent.IsActive) return "The case must be in stock.";
            // A type with a list of valid cases only fits those cases (legacy: the case validation in the Inventory form).
            var valid = await Db.ItemTypeValidCases.AsNoTracking().Where(v => v.ItemTypeId == type.Id).Select(v => v.CaseItemTypeId).ToListAsync(ct);
            if (!CaseFit.Fits(parent.ItemType.Name, parent.ItemTypeId, valid)) return $"A {type.Name} does not fit in a {parent.ItemType.Name}.";
        }

        int? locationId;
        if (parent is not null)
        {
            locationId = parent.LocationId;
        }
        else
        {
            locationId = dto.LocationId ?? (entity.Id != 0 ? entity.LocationId : null);
            if (entity.Status == ItemStatus.InStock)
            {
                if (locationId is null) return "Choose where the item is kept.";
                var location = await Db.Locations.AsNoTracking().FirstOrDefaultAsync(
                    l => l.Id == locationId && ((l.DisasterResponseId == drId || (l.DisasterResponseId != null && l.AlsoOn.Any(a => a.DisasterResponseId == drId))) || (l.IsLogisticsCenter && locationId == entity.LocationId)), ct);
                // An item already at the Logistics Fulfillment Center stays there when it is saved; a new location must be in this DR.
                if (location is null) return "Choose a location in this Disaster Response.";
                if (location.DateClosed is not null && locationId != entity.LocationId) return "That location is closed.";
            }
        }

        if (dto.VendorId is { } vendorId
            && !await Db.Vendors.AsNoTracking().AnyAsync(v => v.Id == vendorId && (v.DisasterResponseId == drId || v.DisasterResponseId == null), ct))
            return "Choose a vendor from this Disaster Response or a national vendor.";

        // Putting something in a case, or taking it out, means its seal (and that of any case around it) was broken.
        if (entity.ParentCaseId != parent?.Id)
            foreach (var opened in await CaseTree.AroundAsync(Db.InventoryItems, [entity.ParentCaseId, parent?.Id], ct)) opened.IsSealed = false;
        if (!type.IsCase) entity.TakeSizeFrom(type);
        else if (dto.CaseSize is { LengthInches: not null } size)
            (entity.LengthInches, entity.WidthInches, entity.HeightInches) = (size.LengthInches, size.WidthInches, size.HeightInches);
        else if (dto.CaseSize is not null || entity.ItemTypeId != type.Id) entity.TakeSizeFrom(type);

        entity.ItemNumber = Clean(dto.ItemNumber);
        entity.AssetNumber = Clean(dto.AssetNumber);
        entity.SerialNumber = Clean(dto.SerialNumber);
        var description = Clean(dto.Description);
        entity.Description = description.Length > 0 ? description : type.Description.Length > 100 ? type.Description[..100] : type.Description;
        entity.ItemTypeId = type.Id;
        entity.Manufacturer = Clean(dto.Manufacturer);
        entity.ModelNumber = Clean(dto.ModelNumber);
        entity.ParentCaseId = parent?.Id;
        if (entity.Status == ItemStatus.InStock) entity.LocationId = locationId;
        entity.VendorId = dto.VendorId;
        entity.PurchasePrice = dto.PurchasePrice;
        entity.ReceivedVia = Clean(dto.ReceivedVia);
        // Left out (null), a new item takes its type's default ones and an existing item keeps what it has; an empty text clears them.
        if (dto.Accessories is not null) entity.Accessories = Accessories.Join(dto.Accessories.Split(','));
        else if (entity.Id == 0) entity.Accessories = type.DefaultAccessories;
        return null;
    }
}

/// <summary>Finds an item by what a scanner reads: its item number, serial number or asset number, in one Disaster Response.</summary>
public static class InventoryLookup
{
    public static async Task<int?> FindIdAsync(IApplicationDbContext db, int drId, string number, CancellationToken ct)
    {
        // Item number wins, then serial, then asset number, so a serial that happens to equal another item's number never steals it.
        var byNumber = await db.InventoryItems.AsNoTracking().Where(i => i.DisasterResponseId == drId && i.ItemNumber == number).Select(i => (int?)i.Id).FirstOrDefaultAsync(ct);
        if (byNumber is not null) return byNumber;
        var bySerial = await db.InventoryItems.AsNoTracking().Where(i => i.DisasterResponseId == drId && i.SerialNumber == number).Select(i => (int?)i.Id).FirstOrDefaultAsync(ct);
        if (bySerial is not null) return bySerial;
        return await db.InventoryItems.AsNoTracking().Where(i => i.DisasterResponseId == drId && i.AssetNumber == number).Select(i => (int?)i.Id).FirstOrDefaultAsync(ct);
    }
}
