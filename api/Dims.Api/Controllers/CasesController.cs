using Dims.Api.Auth;
using Dims.Application.Abstractions;
using Dims.Application.Cases;
using Dims.Application.Dtos;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

/// <summary>
/// Cases and what is in them: looked up by scanning, checked while packing, and opened after they arrive. Cases on the Logistics
/// Fulfillment Center's shelf belong to whichever DR sent them back, so those who send from the center reach them from any DR.
/// </summary>
[ApiController]
[Route("api/disaster-responses/{drId:int}/cases")]
public class CasesController(IApplicationDbContext db, IDrAccessScope scope, ICurrentUserService currentUser, ILogger<CasesController> logger)
    : DrScopedController(db, scope)
{
    private IQueryable<InventoryItem> Cases(int drId)
    {
        var center = ShippingRules.CanSendFromLogisticsCenter(currentUser.EquipmentRole);
        return Db.InventoryItems.Where(i => i.ItemType!.IsCase && i.IsActive
            && (i.DisasterResponseId == drId || (center && i.Location!.IsLogisticsCenter)));
    }

    private async Task<List<CaseDto>> ToDtosAsync(IQueryable<InventoryItem> query, CancellationToken ct)
    {
        var cases = await query.AsNoTracking().Include(i => i.Location).Include(i => i.DisasterResponse).Include(i => i.ParentCase).Include(i => i.ItemType).Include(i => i.Vendor).OrderBy(i => i.ItemNumber).ToListAsync(ct);
        var ids = cases.Select(c => c.Id).ToList();
        var contents = (await Db.InventoryItems.AsNoTracking().Include(i => i.ItemType)
                .Where(i => i.ParentCaseId != null && ids.Contains(i.ParentCaseId.Value) && i.IsActive && i.Status != ItemStatus.ReturnedToVendor)
                .OrderBy(i => i.ItemNumber).ToListAsync(ct))
            .ToLookup(i => i.ParentCaseId!.Value);
        // Empty cases of the same kind on the same shelf: what else there is to send leftover stock in.
        var typeIds = cases.Select(c => c.ItemTypeId).Distinct().ToList();
        var empties = await Db.InventoryItems.AsNoTracking()
            .Where(i => typeIds.Contains(i.ItemTypeId) && i.IsActive && i.Status == ItemStatus.InStock && i.ParentCaseId == null
                && !Db.InventoryItems.Any(x => x.ParentCaseId == i.Id && x.IsActive))
            .Select(i => new { i.Id, i.ItemTypeId, i.LocationId, i.DisasterResponseId }).ToListAsync(ct);
        return cases.Select(c => new CaseDto(c.Id, c.ItemNumber, c.Description, c.SerialNumber, c.Status.ToString(), c.LocationId, c.Location?.Name ?? "",
            c.Location?.IsLogisticsCenter ?? false, c.IsSealed, c.DisasterResponse?.DrNumber ?? "",
            contents[c.Id].Select(i => new CaseContentDto(i.Id, i.ItemNumber, i.Description, i.SerialNumber, i.AssetNumber, i.Status.ToString(), i.MaintenanceNote,
                i.ItemType!.IsCase, null, i.ItemType.Name)).ToList(), c.ParentCaseId, c.ParentCase?.ItemNumber, c.ItemType?.Name == CaseFit.BoxTypeName, c.ItemType?.Capacity,
            empties.Count(e => e.Id != c.Id && e.ItemTypeId == c.ItemTypeId && e.LocationId == c.LocationId && e.DisasterResponseId == c.DisasterResponseId),
            c.LengthInches, c.WidthInches, c.HeightInches, CanResize(c), c.SealNumber)).ToList();
    }

    /// <summary>The rule for editing any equipment: a DR user changes what belongs to the DR alone, not national equipment.</summary>
    private bool CanResize(InventoryItem c) =>
        currentUser.EquipmentRole != AppRole.DrUser || !(c.Location is { IsLogisticsCenter: true } || c.Vendor is { DisasterResponseId: null });

    [HttpGet]
    public async Task<ActionResult<List<CaseDto>>> GetAll(int drId, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        return await ToDtosAsync(Cases(drId).Where(i => i.DisasterResponseId == drId && i.Status != ItemStatus.ReturnedToVendor), ct);
    }

    /// <summary>Starts an empty cardboard box at a location, numbered BOX-0001 and up, to send things that have no case.</summary>
    [HttpPost]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<ActionResult<CaseDto>> NewBox(int drId, NewBoxDto dto, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        if (await LackingAsync(drId, DrPermission.Shipping, ct) is { } lacking) return lacking;
        var center = ShippingRules.CanSendFromLogisticsCenter(currentUser.EquipmentRole);
        var location = await Db.Locations.FirstOrDefaultAsync(l => l.Id == dto.LocationId && ((l.DisasterResponseId == drId || (l.DisasterResponseId != null && l.AlsoOn.Any(a => a.DisasterResponseId == drId))) || (center && l.IsLogisticsCenter)), ct);
        if (location is null || location.DateClosed is not null) return BadRequest("Choose an open location in this Disaster Response.");
        var type = await Db.ItemTypes.FirstOrDefaultAsync(t => t.Name == CaseFit.BoxTypeName && t.IsActive, ct);
        if (type is null) return Conflict("The box item type is not in the catalog.");

        var taken = (await Db.InventoryItems.AsNoTracking().Where(i => i.DisasterResponseId == drId && i.ItemNumber.StartsWith("BOX-"))
            .Select(i => i.ItemNumber).ToListAsync(ct)).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var next = 1;
        while (taken.Contains($"BOX-{next:0000}")) next++;
        var box = new InventoryItem
        {
            DisasterResponseId = drId,
            ItemTypeId = type.Id,
            ItemNumber = $"BOX-{next:0000}",
            Description = "Cardboard box",
            Accessories = type.DefaultAccessories,
            Status = ItemStatus.InStock,
            LocationId = location.Id,
            DateInStockUtc = DateTime.UtcNow,
        };
        box.TakeSizeFrom(type);
        Db.InventoryItems.Add(box);
        try
        {
            await Db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            // Someone else took the number a moment earlier.
            return Conflict("Another box was started at the same time. Try again.");
        }
        logger.LogInformation("Box {ItemNumber} started in DR {DisasterResponseId} by {User}.", box.ItemNumber, drId, currentUser.UserName);
        return (await ToDtosAsync(Cases(drId).Where(i => i.Id == box.Id), ct))[0];
    }

    [HttpGet("{id:int}")]
    public async Task<ActionResult<CaseDto>> Get(int drId, int id, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        var found = await ToDtosAsync(Cases(drId).Where(i => i.Id == id), ct);
        return found.Count == 0 ? NotFound() : found[0];
    }

    /// <summary>The case a scanned item number, serial number or asset number belongs to.</summary>
    [HttpGet("lookup")]
    public async Task<ActionResult<CaseDto>> Lookup(int drId, [FromQuery] string number, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        var wanted = Clean(number);
        if (wanted.Length == 0) return BadRequest("Scan or type a case number.");
        var found = await ToDtosAsync(Cases(drId).Where(i => i.ItemNumber == wanted || i.SerialNumber == wanted || i.AssetNumber == wanted), ct);
        return found.Count == 0 ? NotFound() : found[0];
    }

    /// <summary>Every seal the case has had, the newest first. For those who can work with cases, also for one that has been retired.</summary>
    [HttpGet("{id:int}/seals")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<ActionResult<List<CaseSealDto>>> Seals(int drId, int id, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        var center = ShippingRules.CanSendFromLogisticsCenter(currentUser.EquipmentRole);
        if (!await Db.InventoryItems.AnyAsync(i => i.Id == id && i.ItemType!.IsCase
            && (i.DisasterResponseId == drId || (center && i.Location!.IsLogisticsCenter)), ct)) return NotFound();
        return await Db.CaseSeals.AsNoTracking().Where(s => s.CaseId == id).OrderByDescending(s => s.Id)
            .Select(s => new CaseSealDto(s.Number, s.SealedAtUtc, s.SealedBy, s.BrokenAtUtc, s.BrokenBy)).ToListAsync(ct);
    }

    /// <summary>What could be put in this case: loose stock on the same shelf, and anything of its DR recorded as missing.</summary>
    [HttpGet("{id:int}/candidates")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<ActionResult<List<CaseContentDto>>> Candidates(int drId, int id, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        var caseItem = await Cases(drId).AsNoTracking().Include(i => i.ItemType).FirstOrDefaultAsync(i => i.Id == id, ct);
        if (caseItem is null) return NotFound();
        var box = caseItem.ItemType!;
        var anyType = box.Name == CaseFit.BoxTypeName;
        // A case can go in a case, but never into itself or into something it holds.
        var around = (await CaseTree.AroundAsync(Db.InventoryItems.AsNoTracking(), [caseItem.ParentCaseId], ct)).Select(c => c.Id).Append(id).ToList();
        var found = await Db.InventoryItems.AsNoTracking().Include(i => i.ItemType)
            .Where(i => i.DisasterResponseId == caseItem.DisasterResponseId && i.IsActive && i.ParentCaseId != id && !around.Contains(i.Id)
                && ((i.Status == ItemStatus.InStock && i.LocationId == caseItem.LocationId) || i.Status == ItemStatus.Missing)
                && (anyType || !i.ItemType!.ValidCases.Any() || i.ItemType.ValidCases.Any(v => v.CaseItemTypeId == caseItem.ItemTypeId)))
            .OrderBy(i => i.ItemNumber)
            .ToListAsync(ct);
        return found.Select(i => new CaseContentDto(i.Id, i.ItemNumber, i.Description, i.SerialNumber, i.AssetNumber, i.Status.ToString(), i.MaintenanceNote,
            i.ItemType!.IsCase, CaseFit.FitsSize(i.ItemType.IsCase ? i : i.ItemType, caseItem), i.ItemType.Name, i.ParentCaseId == null && i.Status == ItemStatus.InStock)).ToList();
    }

    /// <summary>Changes the size of this one case; its item type and other cases of the type stay as they are. Left empty, it takes its type's size again.</summary>
    [HttpPut("{id:int}/size")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<ActionResult<CaseDto>> SetSize(int drId, int id, CaseSizeDto dto, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        if (await LackingAsync(drId, DrPermission.Inventory, ct) is { } lacking) return lacking;
        if (CaseFit.SizeProblem(dto.LengthInches, dto.WidthInches, dto.HeightInches) is { } problem) return BadRequest(problem);
        var caseItem = await Cases(drId).Include(i => i.Location).Include(i => i.Vendor).Include(i => i.ItemType).FirstOrDefaultAsync(i => i.Id == id, ct);
        if (caseItem is null) return NotFound();
        if (!CanResize(caseItem))
            return StatusCode(StatusCodes.Status403Forbidden, "This is national equipment. Only Logistics Fulfillment staff, Full Access or an Admin can change its dimensions.");
        if (dto.LengthInches is null) caseItem.TakeSizeFrom(caseItem.ItemType!);
        else (caseItem.LengthInches, caseItem.WidthInches, caseItem.HeightInches) = (dto.LengthInches, dto.WidthInches, dto.HeightInches);
        try
        {
            await Db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Conflict(ConcurrencyTokens.ConflictMessage);
        }
        logger.LogInformation("Size of case {CaseId} set in DR {DisasterResponseId} by {User}.", id, drId, currentUser.UserName);
        return (await ToDtosAsync(Cases(drId).Where(i => i.Id == id), ct))[0];
    }

    [HttpPut("{id:int}/contents")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<ActionResult<CaseDto>> SetContents(int drId, int id, SetCaseContentsDto dto, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        if (await LackingAsync(drId, dto.Sealed ? DrPermission.Shipping : DrPermission.Inventory, ct) is { } lacking) return lacking;
        if (dto.ItemIds is null || dto.ItemIds.Count > 500) return BadRequest("List what is in the case (500 items at most).");
        if (dto.Unpack && dto.Sealed) return BadRequest("A case cannot be sealed while it is being emptied.");
        if (dto.Sealed && dto.ItemIds.Count == 0) return BadRequest("Put at least one item in the case before sealing it.");
        if (Clean(dto.SealNumber).Length > 40) return BadRequest("A seal number can be at most 40 characters.");
        if (dto.Maintenance?.Values.Any(v => (v?.Trim().Length ?? 0) > 500) == true) return BadRequest("A maintenance issue can be at most 500 characters.");
        var caseItem = await Cases(drId).Include(i => i.Location).Include(i => i.ItemType).FirstOrDefaultAsync(i => i.Id == id, ct);
        if (caseItem is null) return NotFound();
        if (caseItem.Status != ItemStatus.InStock) return Conflict($"{caseItem.ItemNumber} is not in stock.");

        var wanted = dto.ItemIds.ToHashSet();
        var current = await Db.InventoryItems.Where(i => i.ParentCaseId == id && i.Status == ItemStatus.InStock && i.IsActive).ToListAsync(ct);
        var added = wanted.Except(current.Select(i => i.Id)).ToList();
        // Anything put in must be a loose thing (or one from another case) on the same shelf, of the same DR as the case.
        var incoming = await Db.InventoryItems.Include(i => i.ItemType).ThenInclude(t => t!.ValidCases)
            .Where(i => added.Contains(i.Id) && i.DisasterResponseId == caseItem.DisasterResponseId).ToListAsync(ct);
        if (incoming.Count != added.Count) return BadRequest("Choose items in this Disaster Response.");
        var around = (await CaseTree.AroundAsync(Db.InventoryItems, [caseItem.ParentCaseId], ct)).Select(c => c.Id).Append(id).ToHashSet();
        // Taking something out of another case breaks that one's seal.
        foreach (var opened in await CaseTree.AroundAsync(Db.InventoryItems, incoming.Select(i => i.ParentCaseId).ToList(), ct)) opened.IsSealed = false;
        foreach (var item in incoming)
        {
            if (around.Contains(item.Id)) return Conflict($"{item.ItemNumber} cannot go inside itself.");
            if (!CaseFit.Fits(caseItem.ItemType!.Name, caseItem.ItemTypeId, item.ItemType!.ValidCases.Select(v => v.CaseItemTypeId).ToList()))
                return Conflict($"A {item.ItemType.Name} does not ship in a {caseItem.ItemType.Name}.");
            // Something recorded as missing that turns up in the box is found.
            if (!item.IsActive || (item.Status != ItemStatus.Missing && (item.Status != ItemStatus.InStock || item.LocationId != caseItem.LocationId)))
                return Conflict($"{item.ItemNumber} is not in stock at {caseItem.Location?.Name}.");
            item.ParentCaseId = id;
            item.Status = ItemStatus.InStock;
            item.LocationId = caseItem.LocationId;
        }
        // What is inside a case goes where the case goes: onto this shelf, or missing with it (and found with it).
        var deeper = await CaseTree.InsideAsync(Db.InventoryItems.Where(i => i.IsActive), incoming.Select(i => i.Id), ct);
        foreach (var (item, _) in deeper.Where(d => d.Item.Status is ItemStatus.InStock or ItemStatus.Missing))
        {
            item.Status = ItemStatus.InStock;
            item.LocationId = caseItem.LocationId;
        }
        if (dto.UnfoundAreMissing)
        {
            var lost = current.Where(i => !wanted.Contains(i.Id)).Select(i => i.Id).ToList();
            foreach (var (item, _) in await CaseTree.InsideAsync(Db.InventoryItems.Where(i => i.Status == ItemStatus.InStock && i.IsActive), lost, ct))
            {
                item.Status = ItemStatus.Missing;
                item.LocationId = null;
            }
        }
        foreach (var item in current.Where(i => !wanted.Contains(i.Id)))
        {
            item.ParentCaseId = null;
            if (!dto.UnfoundAreMissing) continue;
            item.Status = ItemStatus.Missing;
            item.LocationId = null;
        }
        foreach (var item in current.Concat(incoming).Where(i => wanted.Contains(i.Id)))
        {
            if (dto.Maintenance?.TryGetValue(item.Id, out var note) != true || Clean(note) == item.MaintenanceNote) continue;
            item.MaintenanceNote = Clean(note);
            // Nothing is wrong with it any more, so none of its maintenance notes is still open.
            if (item.MaintenanceNote.Length == 0)
                foreach (var open in await Db.ItemNotes.Where(n => n.ItemId == item.Id && n.IsMaintenance && n.ResolvedAtUtc == null).ToListAsync(ct))
                    (open.ResolvedAtUtc, open.ResolvedBy) = (DateTime.UtcNow, currentUser.UserName);
        }
        var touched = incoming.Count > 0 || current.Any(i => !wanted.Contains(i.Id));
        // Without seals, packing a case says nothing about one; a seal it had from before still counts as broken once it is opened.
        if (!(await CaseOptions.ReadAsync(Db, ct)).UseSeals)
            caseItem.IsSealed = caseItem.IsSealed && !touched && !dto.Unpack && !dto.UnfoundAreMissing;
        else if (!dto.Sealed) caseItem.IsSealed = false;
        else if (!caseItem.IsSealed || touched || dto.SealNumber is not null) caseItem.PutSeal(Clean(dto.SealNumber));
        // Opening a case empties it: what was found is now loose on the shelf, and a case among it keeps its own contents.
        if (dto.Unpack)
            foreach (var item in current.Concat(incoming).Where(i => wanted.Contains(i.Id))) item.ParentCaseId = null;

        try
        {
            await Db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Conflict(ConcurrencyTokens.ConflictMessage);
        }
        logger.LogInformation("Contents of case {CaseId} set in DR {DisasterResponseId} by {User}.", id, drId, currentUser.UserName);
        return (await ToDtosAsync(Cases(drId).Where(i => i.Id == id), ct))[0];
    }
}
