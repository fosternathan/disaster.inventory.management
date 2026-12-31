using Dims.Api.Auth;
using Dims.Application.Abstractions;
using Dims.Application.Documents;
using Dims.Application.Dtos;
using Dims.Application.Validation;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ModelBinding;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

public record DrDestinationDto(int Id, string Code, string Name, string DrNumber);

/// <summary>
/// Shipping and receiving. A shipment moves whole cases between two locations (the national Logistics Fulfillment Center, or a DR's own
/// sites). Each case carries its own carrier tracking number. Sending out: pack cases that are in stock, add tracking, ship; the cases and
/// everything in them go InTransit. Receiving: tick the items that arrived, case by case; ticked items go in stock at the destination and
/// anything not ticked becomes Missing. The center's staff can also send cases from its stock to a DR: the DR sees the shipment as
/// expected, and the case and its contents become that DR's when it ships. Receiving a case twice is harmless, so a phone replaying its offline queue cannot double receive.
/// </summary>
[ApiController]
[Route("api/disaster-responses/{drId:int}/shipments")]
public class ShipmentsController(IApplicationDbContext db, IDrAccessScope scope, ICurrentUserService currentUser, ILogger<ShipmentsController> logger)
    : DrScopedController(db, scope)
{
    private static readonly CreateShipmentValidator CreateValidator = new();
    private static readonly CaseTrackingValidator TrackingValidator = new();
    private static readonly ReceiveCaseValidator ReceiveValidator = new();

    private static ShipmentStatus StatusOf(Shipment s) =>
        s.ShippedAtUtc is null ? ShipmentStatus.Draft
        : s.ReceivedAtUtc is not null ? ShipmentStatus.Received
        : s.Cases.Any(c => c.IsReceived) ? ShipmentStatus.PartlyReceived
        : ShipmentStatus.InTransit;

    private ShipmentDto ToDto(Shipment s, int drId) => new(
        s.Id, s.FromLocationId, s.FromLocation?.Name ?? "", s.ToLocationId, s.ToLocation?.Name ?? "", StatusOf(s),
        s.ToLocation?.DisasterResponseId == drId && s.FromLocation?.DisasterResponseId != drId,
        s.ShippedAtUtc, s.ReceivedAtUtc, s.ImportFileName, s.Cases.Count, s.Cases.Count(c => c.IsReceived), s.Cases.Sum(c => c.Items.Count),
        string.Join(", ", s.Cases.Select(c => c.TrackingNumber).Where(t => t.Length > 0).Distinct()), s.CreatedAtUtc, s.CreatedBy,
        ReceivingRules.CanReceive(currentUser.EquipmentRole, s.ToLocation?.IsLogisticsCenter ?? false) && s.DisasterResponseId == drId, s.DisasterResponseId,
        MaySend(s.FromLocation, s.ToLocation));

    private bool MaySend(Location? from) => from is not { IsLogisticsCenter: true } || ShippingRules.CanSendFromLogisticsCenter(currentUser.EquipmentRole);

    private static bool IsOutside(Location? place) => place is { DisasterResponseId: null, IsLogisticsCenter: false };

    /// <summary>Sending from the center, or away to a vendor, is for the center's staff.</summary>
    private bool MaySend(Location? from, Location? to) => MaySend(from) && (!IsOutside(to) || ShippingRules.CanSendFromLogisticsCenter(currentUser.EquipmentRole));

    /// <summary>Nobody at a vendor receives in the app: what is sent there arrives at once and leaves the DR's inventory.</summary>
    private static void Depart(Shipment shipment)
    {
        foreach (var c in shipment.Cases)
        {
            c.IsReceived = true;
            foreach (var line in c.Items) line.IsReceived = true;
            foreach (var item in c.Items.Select(i => i.Item).Append(c.CaseItem))
            {
                if (item is null) continue;
                item.Status = ItemStatus.ReturnedToVendor;
                item.LocationId = shipment.ToLocationId;
            }
        }
        shipment.ReceivedAtUtc = shipment.ShippedAtUtc;
    }

    private ObjectResult CenterOnly() => StatusCode(StatusCodes.Status403Forbidden, "Only Logistics Fulfillment staff can send from the Logistics Fulfillment Center.");

    private static ShipmentCaseDto ToDto(ShipmentCase c) => new(
        c.Id, c.CaseItemId, c.CaseItem?.ItemNumber ?? "", c.CaseItem?.Description ?? "", c.TrackingNumber, c.CarrierCode, c.IsShipped, c.IsReceived, c.ReceivingNote,
        c.Items.OrderBy(i => i.Item!.ItemNumber).Select(i => new ShipmentCaseItemDto(i.Id, i.ItemId, i.Item?.ItemNumber ?? "", i.Item?.Description ?? "", i.IsReceived)).ToList());

    private IQueryable<Shipment> Loaded(int drId) => Db.Shipments
        .Include(s => s.FromLocation).Include(s => s.ToLocation)
        .Include(s => s.Cases).ThenInclude(c => c.CaseItem)
        .Include(s => s.Cases).ThenInclude(c => c.Items).ThenInclude(i => i.Item)
        .Where(s => s.DisasterResponseId == drId || s.FromDisasterResponseId == drId);

    private ShipmentDetailDto Detail(Shipment s, int drId) => new(ToDto(s, drId), s.Cases.OrderBy(c => c.Id).Select(ToDto).ToList());

    [HttpGet]
    public async Task<ActionResult<List<ShipmentDto>>> GetAll(int drId, [FromQuery] string? q, [FromQuery] ShipmentStatus? status, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        var shipments = await Loaded(drId).AsNoTracking().AsSplitQuery().OrderByDescending(s => s.CreatedAtUtc).ThenByDescending(s => s.Id).ToListAsync(ct);
        var term = Clean(q);
        return shipments
            .Where(s => status is null || StatusOf(s) == status)
            .Where(s => term.Length == 0
                || s.Cases.Any(c => c.TrackingNumber.Contains(term, StringComparison.OrdinalIgnoreCase) || (c.CaseItem?.ItemNumber ?? "").Contains(term, StringComparison.OrdinalIgnoreCase))
                || (s.FromLocation?.Name ?? "").Contains(term, StringComparison.OrdinalIgnoreCase)
                || (s.ToLocation?.Name ?? "").Contains(term, StringComparison.OrdinalIgnoreCase))
            .Select(s => ToDto(s, drId)).ToList();
    }

    /// <summary>Shipments across every Disaster Response the user can reach, for the header's All DRs view. Each carries its DR id.</summary>
    [HttpGet("~/api/shipments")]
    public async Task<ActionResult<List<ShipmentDto>>> GetAcrossDrs([FromQuery] ShipmentStatus? status, CancellationToken ct)
    {
        var query = Db.Shipments.AsNoTracking().Include(s => s.FromLocation).Include(s => s.ToLocation)
            .Include(s => s.Cases).ThenInclude(c => c.CaseItem).AsQueryable();
        if (await ReachableDrIdsAsync(ct) is { } reachable) query = query.Where(s => reachable.Contains(s.DisasterResponseId));
        var shipments = await query.AsSplitQuery().OrderByDescending(s => s.CreatedAtUtc).ThenByDescending(s => s.Id).ToListAsync(ct);
        return shipments.Where(s => status is null || StatusOf(s) == status).Select(s => ToDto(s, s.DisasterResponseId)).ToList();
    }

    [HttpGet("{id:int}")]
    public async Task<ActionResult<ShipmentDetailDto>> GetById(int drId, int id, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        var shipment = await Loaded(drId).AsNoTracking().AsSplitQuery().FirstOrDefaultAsync(s => s.Id == id, ct);
        return shipment is null ? NotFound() : await CurrentDetailAsync(shipment, drId, ct);
    }

    /// <summary>Finds the case a scanned tracking number belongs to, so a receiver can scan the label on the box to open it.</summary>
    [HttpGet("by-tracking")]
    public async Task<ActionResult<ShipmentCaseRefDto>> ByTracking(int drId, [FromQuery] string number, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        var tracking = Clean(number);
        if (tracking.Length == 0) return BadRequest("Scan or type a tracking number.");
        var matches = await Db.ShipmentCases.AsNoTracking()
            .Where(c => c.TrackingNumber == tracking && c.Shipment!.DisasterResponseId == drId)
            .OrderBy(c => c.IsReceived).ThenByDescending(c => c.Id)
            .Select(c => new ShipmentCaseRefDto(c.ShipmentId, c.Id, c.IsReceived)).ToListAsync(ct);
        if (matches.Count == 0)
        {
            // A case can be on its way before anyone has its tracking number, so the number on the case works too.
            matches = await Db.ShipmentCases.AsNoTracking()
                .Where(c => c.CaseItem!.ItemNumber == tracking && c.IsShipped && !c.IsReceived && c.Shipment!.DisasterResponseId == drId)
                .OrderByDescending(c => c.Id).Select(c => new ShipmentCaseRefDto(c.ShipmentId, c.Id, c.IsReceived)).ToListAsync(ct);
        }
        return matches.Count == 0 ? NotFound() : matches[0];
    }

    /// <summary>Open DRs' own locations that are not this DR's and not shared with it.</summary>
    private IQueryable<Location> OtherDrLocations(int drId) => Db.Locations.Include(l => l.AlsoOn).Where(l => l.DisasterResponseId != null && l.DisasterResponseId != drId
        && l.DisasterResponse!.Status == Dims.Domain.Enums.DisasterResponseStatus.Open && !l.AlsoOn.Any(a => a.DisasterResponseId == drId));

    private static int? OtherDrOf(Location to, int drId) =>
        to.DisasterResponseId is { } owner && owner != drId && to.AlsoOn.All(a => a.DisasterResponseId != drId) ? owner : null;

    /// <summary>Where a case can be sent on another DR. For the center's staff only.</summary>
    [HttpGet("other-dr-destinations")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<ActionResult<List<DrDestinationDto>>> OtherDrDestinations(int drId, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        if (!ShippingRules.CanSendFromLogisticsCenter(currentUser.EquipmentRole)) return CenterOnly();
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        return await OtherDrLocations(drId).Where(l => l.DateClosed == null || l.DateClosed >= today)
            .OrderBy(l => l.DisasterResponse!.DrNumber).ThenBy(l => l.Name)
            .Select(l => new DrDestinationDto(l.Id, l.Code, l.Name, l.DisasterResponse!.DrNumber)).ToListAsync(ct);
    }

    /// <summary>
    /// The cases on the shelf at the Logistics Fulfillment Center that can be sent to this DR, whichever DR they last belonged to.
    /// Only for those who may send from the center, so a DR user never sees another DR's equipment here.
    /// </summary>
    [HttpGet("warehouse-cases")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<ActionResult<List<WarehouseCaseDto>>> WarehouseCases(int drId, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        if (!ShippingRules.CanSendFromLogisticsCenter(currentUser.EquipmentRole)) return CenterOnly();
        return await Db.InventoryItems.AsNoTracking()
            .Where(i => i.Location!.IsLogisticsCenter && i.ItemType!.IsCase && i.ParentCaseId == null && i.IsActive && i.Status == ItemStatus.InStock
                && !Db.ShipmentCases.Any(x => x.CaseItemId == i.Id && !x.IsReceived))
            .OrderBy(i => i.ItemNumber)
            .Select(i => new WarehouseCaseDto(i.Id, i.LocationId!.Value, i.ItemNumber, i.Description, i.DisasterResponse!.DrNumber,
                Db.InventoryItems.Count(c => c.ParentCaseId == i.Id && c.Status == ItemStatus.InStock && c.IsActive)))
            .ToListAsync(ct);
    }

    [HttpPost]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<ActionResult<ShipmentDetailDto>> Create(int drId, CreateShipmentDto dto, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        if (await LackingAsync(drId, Dims.Domain.Enums.DrPermission.Shipping, ct) is { } lacking) return lacking;
        if (FirstError(CreateValidator, dto) is { } error) return BadRequest(error);

        var from = await Db.Locations.FirstOrDefaultAsync(l => l.Id == dto.FromLocationId && ((l.DisasterResponseId == drId || (l.DisasterResponseId != null && l.AlsoOn.Any(a => a.DisasterResponseId == drId))) || l.IsLogisticsCenter), ct);
        var sendable = Db.PlacesOfVendorsFor(drId);
        var to = await Db.Locations.FirstOrDefaultAsync(l => l.Id == dto.ToLocationId && (l.DisasterResponseId == drId || l.IsLogisticsCenter
            || (l.DisasterResponseId != null && l.AlsoOn.Any(a => a.DisasterResponseId == drId)) || sendable.Contains(l.Id)), ct);
        // Straight to another open DR: for the center's staff only, and only from this DR's own shelves.
        if (to is null && ShippingRules.CanSendFromLogisticsCenter(currentUser.EquipmentRole) && from is { IsLogisticsCenter: false } && (dto.ExpectedCases?.Count ?? 0) == 0)
            to = await OtherDrLocations(drId).FirstOrDefaultAsync(l => l.Id == dto.ToLocationId, ct);
        if (from is null || to is null) return BadRequest("Choose locations in this Disaster Response, or the Logistics Fulfillment Center.");
        if (ShipDateProblem(dto.ShipDate) is { } badDate) return BadRequest(badDate);
        if (from.IsLogisticsCenter && to.IsLogisticsCenter) return BadRequest("A shipment must go to a different location.");
        if (to.DateClosed is { } closed && closed < DateOnly.FromDateTime(DateTime.UtcNow)) return BadRequest($"{to.Name} is closed.");

        var fileName = Clean(dto.ImportFileName);
        var shipment = new Shipment { DisasterResponseId = drId, FromLocationId = from.Id, ToLocationId = to.Id, ImportFileName = fileName.Length > 200 ? fileName[..200] : fileName };
        var now = DateTime.UtcNow;

        if ((dto.ExpectedCases?.Count ?? 0) > 0)
        {
            if (!from.IsLogisticsCenter) return BadRequest("Expected cases come from the Logistics Fulfillment Center.");
            if (IsOutside(to)) return BadRequest("Expected cases are only for a shipment coming to this Disaster Response.");
            var failure = await AddExpectedCasesAsync(drId, shipment, dto.ExpectedCases!, ct);
            if (failure is not null) return failure;
            // The center has already shipped these: the shipment starts on the truck.
            shipment.ShippedAtUtc = ShippedAt(dto.ShipDate, now);
            foreach (var c in shipment.Cases) c.IsShipped = true;
        }
        else
        {
            if (!MaySend(from, to)) return CenterOnly();
            var failure = await AddStockCasesAsync(drId, from, shipment, dto.Cases!, ct);
            if (failure is not null) return failure;
        }

        if (await DuplicateTrackingAsync(drId, shipment, ct) is { } duplicate) return Conflict(duplicate);
        if (OtherDrOf(to, drId) is { } destination)
        {
            var moving = shipment.Cases.Select(c => c.CaseItem!).Concat(shipment.Cases.SelectMany(c => c.Items).Select(i => i.Item!)).ToList();
            if (await NumberClashAsync(destination, moving, ct) is { } clash) return Conflict(clash);
        }

        Db.Shipments.Add(shipment);
        if (shipment.ShippedAtUtc is not null) MarkInTransit(shipment);
        await Db.SaveChangesAsync(ct);
        logger.LogInformation("Shipment {ShipmentId} created by {User} with {Cases} case(s).", shipment.Id, currentUser.UserName, shipment.Cases.Count);
        return CreatedAtAction(nameof(GetById), new { drId, id = shipment.Id }, await DetailAsync(drId, shipment.Id, ct));
    }

    /// <summary>Adds or corrects a case's tracking number and carrier, at any time: before it ships, on the way or after it arrives.</summary>
    [HttpPut("{id:int}/cases/{caseId:int}/tracking")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<ActionResult<ShipmentDetailDto>> SetTracking(int drId, int id, int caseId, CaseTrackingDto dto, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        if (await LackingAsync(drId, Dims.Domain.Enums.DrPermission.Shipping, ct) is { } lacking) return lacking;
        if (FirstError(TrackingValidator, dto) is { } error) return BadRequest(error);
        var shipment = await Loaded(drId).AsSplitQuery().FirstOrDefaultAsync(s => s.Id == id, ct);
        var shipmentCase = shipment?.Cases.FirstOrDefault(c => c.Id == caseId);
        if (shipment is null || shipmentCase is null) return NotFound();
        if (shipment.ShippedAtUtc is null && !MaySend(shipment.FromLocation)) return CenterOnly();
        shipmentCase.TrackingNumber = Clean(dto.TrackingNumber);
        shipmentCase.CarrierCode = Clean(dto.CarrierCode);
        if (await DuplicateTrackingAsync(shipment.DisasterResponseId, shipment, ct) is { } duplicate) return Conflict(duplicate);
        await Db.SaveChangesAsync(ct);
        return await CurrentDetailAsync(shipment, drId, ct);
    }

    /// <summary>Corrects the day a shipment left.</summary>
    [HttpPut("{id:int}/ship-date")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<ActionResult<ShipmentDetailDto>> SetShipDate(int drId, int id, ShipDateDto dto, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        if (await LackingAsync(drId, Dims.Domain.Enums.DrPermission.Shipping, ct) is { } lacking) return lacking;
        var shipment = await Loaded(drId).AsSplitQuery().FirstOrDefaultAsync(s => s.Id == id, ct);
        if (shipment is null) return NotFound();
        // The day it left belongs to whoever sent it: a DR cannot rewrite when the center shipped to it.
        if (!MaySend(shipment.FromLocation, shipment.ToLocation)) return CenterOnly();
        if (shipment.ShippedAtUtc is null) return Conflict("This shipment has not shipped yet.");
        if (ShipDateProblem(dto.ShipDate) is { } badDate) return BadRequest(badDate);
        if (!IsOutside(shipment.ToLocation) && shipment.ReceivedAtUtc is { } received && dto.ShipDate > DateOnly.FromDateTime(received))
            return BadRequest("The ship date cannot be after it was received.");
        shipment.ShippedAtUtc = ShippedAt(dto.ShipDate, DateTime.UtcNow);
        if (IsOutside(shipment.ToLocation)) shipment.ReceivedAtUtc = shipment.ShippedAtUtc;
        await Db.SaveChangesAsync(ct);
        logger.LogInformation("Ship date of shipment {ShipmentId} set by {User}.", id, currentUser.UserName);
        return Detail(shipment, drId);
    }

    /// <summary>
    /// Sends a drafted shipment: every case's contents must have been checked. Items checked as not in the case are taken out of it
    /// and stay on the shelf. The cases and what is in them go in transit. Tracking numbers can be added now or at any time later.
    /// </summary>
    [HttpPost("{id:int}/ship")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<ActionResult<ShipmentDetailDto>> Ship(int drId, int id,
        [FromBody(EmptyBodyBehavior = EmptyBodyBehavior.Allow)] ShipShipmentDto? dto, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        if (await LackingAsync(drId, Dims.Domain.Enums.DrPermission.Shipping, ct) is { } lacking) return lacking;
        var shipment = await Loaded(drId).Include(s => s.ToLocation!.AlsoOn).AsSplitQuery().FirstOrDefaultAsync(s => s.Id == id, ct);
        if (shipment is null) return NotFound();
        if (shipment.ShippedAtUtc is not null) return Detail(shipment, drId); // already shipped: replaying the request changes nothing
        if (!MaySend(shipment.FromLocation, shipment.ToLocation)) return CenterOnly();
        var destination = OtherDrOf(shipment.ToLocation!, drId);
        if (destination is not null && !ShippingRules.CanSendFromLogisticsCenter(currentUser.EquipmentRole)) return CenterOnly();
        if (shipment.Cases.Count == 0) return BadRequest("Add at least one case.");

        if (ShipDateProblem(dto?.ShipDate) is { } badDate) return BadRequest(badDate);

        // Everything must still be on the shelf where we packed it.
        foreach (var c in shipment.Cases)
        {
            if (c.CaseItem is not { Status: ItemStatus.InStock } || c.CaseItem.LocationId != shipment.FromLocationId)
                return Conflict($"Case {c.CaseItem?.ItemNumber} is no longer in stock at {shipment.FromLocation?.Name}.");
            if (c.CaseItem.ParentCaseId is not null) return Conflict($"Case {c.CaseItem.ItemNumber} has been packed inside another case. Take it out first.");
        }

        var caseIds = shipment.Cases.Select(c => c.CaseItemId).ToList();
        var children = await Db.InventoryItems.Where(i => i.ParentCaseId != null && caseIds.Contains(i.ParentCaseId.Value)
            && i.Status == ItemStatus.InStock && i.IsActive).ToListAsync(ct);
        // The person shipping has checked what is in each case. What they checked must be what the case holds now.
        foreach (var c in shipment.Cases)
        {
            var holds = children.Where(x => x.ParentCaseId == c.CaseItemId).Select(x => x.Id).ToHashSet();
            var check = dto?.Cases?.FirstOrDefault(x => x.CaseId == c.Id);
            if (check is null)
            {
                if (holds.Count > 0) return BadRequest($"Confirm what is in case {c.CaseItem!.ItemNumber} before it ships.");
                continue;
            }
            if (!holds.SetEquals(check.ItemIds.Concat(check.LeftOutIds ?? [])))
                return Conflict($"What is in case {c.CaseItem!.ItemNumber} has changed. Check its contents again.");
        }
        var leftOut = (dto?.Cases ?? []).SelectMany(x => x.LeftOutIds ?? []).ToHashSet();
        foreach (var c in shipment.Cases.Where(c => !children.Any(x => x.ParentCaseId == c.CaseItemId && !leftOut.Contains(x.Id))))
            return BadRequest($"Case {c.CaseItem!.ItemNumber} is empty. Put at least one item in it before it ships.");
        foreach (var item in children.Where(x => leftOut.Contains(x.Id))) item.ParentCaseId = null;
        var staying = children.Where(x => !leftOut.Contains(x.Id)).ToList();
        // Cases inside a case travel as they are, with everything in them.
        var inner = await CaseTree.InsideAsync(Db.InventoryItems.Where(i => i.Status == ItemStatus.InStock && i.IsActive), staying.Select(x => x.Id), ct);
        var rootOf = staying.ToDictionary(x => x.Id, x => x.ParentCaseId!.Value);
        var travelling = staying.Select(x => (Item: x, CaseId: x.ParentCaseId!.Value))
            .Concat(inner.Select(d => (d.Item, CaseId: rootOf[d.RootId]))).ToList();

        if (shipment.FromLocation!.IsLogisticsCenter)
        {
            var moving = shipment.Cases.Select(c => c.CaseItem!).Concat(travelling.Select(t => t.Item)).ToList();
            if (await NumberClashAsync(drId, moving, ct) is { } clash) return Conflict(clash);
            await HandOverAsync(drId, moving, ct);
        }
        else if (destination is { } other)
        {
            var moving = shipment.Cases.Select(c => c.CaseItem!).Concat(travelling.Select(t => t.Item)).ToList();
            if (await NumberClashAsync(other, moving, ct) is { } clash) return Conflict(clash);
            await HandOverAsync(other, moving, ct);
            (shipment.FromDisasterResponseId, shipment.DisasterResponseId) = (drId, other);
        }

        foreach (var c in shipment.Cases)
        {
            // The contents are whatever is in the case now, not what was there when it was drafted.
            Db.ShipmentCaseItems.RemoveRange(c.Items);
            c.Items.Clear();
            foreach (var (child, _) in travelling.Where(t => t.CaseId == c.CaseItemId)) c.Items.Add(new ShipmentCaseItem { ItemId = child.Id, Item = child });
            c.IsShipped = true;
        }
        shipment.ShippedAtUtc = ShippedAt(dto?.ShipDate, DateTime.UtcNow);
        MarkInTransit(shipment);
        if (IsOutside(shipment.ToLocation)) Depart(shipment);
        await Db.SaveChangesAsync(ct);
        logger.LogInformation("Shipment {ShipmentId} shipped by {User}.", id, currentUser.UserName);
        return Detail(shipment, drId);
    }

    /// <summary>Receives one case. The items listed arrived and go in stock at the destination; any item of the case that is not listed did not arrive and becomes Missing.</summary>
    [HttpPost("{id:int}/cases/{caseId:int}/receive")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<ActionResult<ShipmentDetailDto>> Receive(int drId, int id, int caseId, ReceiveCaseDto dto, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        if (await LackingAsync(drId, Dims.Domain.Enums.DrPermission.Receiving, ct) is { } lacking) return lacking;
        if (FirstError(ReceiveValidator, dto) is { } error) return BadRequest(error);
        var shipment = await Loaded(drId).AsSplitQuery().FirstOrDefaultAsync(s => s.Id == id, ct);
        // Only the DR it is coming to receives it; the sender of a DR-to-DR shipment can only look.
        if (shipment is not null && shipment.DisasterResponseId != drId) return NotFound();
        var shipmentCase = shipment?.Cases.FirstOrDefault(c => c.Id == caseId);
        if (shipment is null || shipmentCase is null) return NotFound();
        // Receiving depends on the role and on where the shipment is going, so a DR user cannot receive at the Logistics Fulfillment Center.
        if (!ReceivingRules.CanReceive(currentUser.EquipmentRole, shipment.ToLocation?.IsLogisticsCenter ?? false))
            return StatusCode(StatusCodes.Status403Forbidden, ReceivingRules.RefusalFor(currentUser.EquipmentRole, shipment.ToLocation?.IsLogisticsCenter ?? false));
        if (shipmentCase.IsReceived) return Detail(shipment, drId); // already received: replaying the request changes nothing
        if (!shipmentCase.IsShipped) return Conflict("This case has not been shipped yet.");
        if (shipment.ToLocation?.DateClosed is { } closed && closed < DateOnly.FromDateTime(DateTime.UtcNow)) return BadRequest($"{shipment.ToLocation.Name} is closed.");

        var arrived = dto.ReceivedItemIds.ToHashSet();
        var contents = shipmentCase.Items.Select(i => i.ItemId).ToHashSet();
        if (arrived.Any(a => !contents.Contains(a))) return BadRequest("One of the items is not in this case.");

        var now = DateTime.UtcNow;
        var caseItem = shipmentCase.CaseItem!;
        Land(caseItem, shipment.ToLocationId, now);
        // It arrives as it was packed; nobody has looked inside until the case is opened.
        if ((await Dims.Application.Cases.CaseOptions.ReadAsync(Db, ct)).UseSeals) caseItem.IsSealed = true;
        var missing = 0;
        foreach (var line in shipmentCase.Items)
        {
            if (arrived.Contains(line.ItemId))
            {
                line.IsReceived = true;
                Land(line.Item!, shipment.ToLocationId, now);
            }
            else
            {
                missing++;
                line.IsReceived = false;
                line.Item!.Status = ItemStatus.Missing;
                line.Item.LocationId = null;
            }
        }
        shipmentCase.IsReceived = true;
        var note = Clean(dto.Note);
        shipmentCase.ReceivingNote = note.Length > 0 ? note : missing > 0 ? $"{shipmentCase.Items.Count - missing} of {shipmentCase.Items.Count} items arrived." : string.Empty;
        if (shipment.Cases.All(c => c.IsReceived)) shipment.ReceivedAtUtc = now;

        await Db.SaveChangesAsync(ct);
        logger.LogInformation("Case {CaseId} of shipment {ShipmentId} received by {User}; {Missing} item(s) missing.", caseId, id, currentUser.UserName, missing);
        return Detail(shipment, drId);
    }

    /// <summary>
    /// The paper that goes in the box, as a PDF. Coming from a DR it lists each case's contents and their maintenance issues; coming
    /// from the Logistics Fulfillment Center, which is not on a DR, it is an inventory list only.
    /// </summary>
    [HttpGet("{id:int}/packing-list")]
    public async Task<IActionResult> PackingList(int drId, int id, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        var shipment = await Loaded(drId).AsNoTracking().AsSplitQuery().FirstOrDefaultAsync(s => s.Id == id, ct);
        if (shipment is null) return NotFound();
        var detail = await CurrentDetailAsync(shipment, drId, ct);
        var itemIds = detail.Cases.SelectMany(c => c.Items.Select(i => i.ItemId).Append(c.CaseItemId)).ToList();
        var items = await Db.InventoryItems.AsNoTracking().Where(i => itemIds.Contains(i.Id)).ToDictionaryAsync(i => i.Id, ct);
        // The seal it had when it was shipped, or has now while it is still being packed.
        var caseIds = detail.Cases.Select(c => c.CaseItemId).ToList();
        var leaving = shipment.ShippedAtUtc ?? DateTime.UtcNow;
        var seals = (await Dims.Application.Cases.CaseOptions.ReadAsync(Db, ct)).UseSeals
            ? (await Db.CaseSeals.AsNoTracking().Where(s => caseIds.Contains(s.CaseId) && (s.SealedAtUtc == null || s.SealedAtUtc <= leaving) && (s.BrokenAtUtc == null || s.BrokenAtUtc > leaving))
                .OrderBy(s => s.Id).ToListAsync(ct)).GroupBy(s => s.CaseId).ToDictionary(g => g.Key, g => g.Last().Number)
            : [];
        var dr = await Db.DisasterResponses.AsNoTracking().FirstAsync(d => d.Id == drId, ct);
        var fromDr = shipment.FromLocation is { IsLogisticsCenter: false };
        var list = new PackingList(dr.DrNumber, dr.Name, detail.Shipment.FromName, detail.Shipment.ToName, shipment.ShippedAtUtc, fromDr,
            detail.Cases.Select(c => new PackingListCase(c.CaseItemNumber, c.Description, c.TrackingNumber,
                c.Items.Select(i => new PackingListItem(i.ItemNumber, i.Description, items.GetValueOrDefault(i.ItemId)?.SerialNumber ?? "",
                    items.GetValueOrDefault(i.ItemId)?.MaintenanceNote ?? "")).ToList(),
                CaseFit.SizeText(items.GetValueOrDefault(c.CaseItemId)), seals.GetValueOrDefault(c.CaseItemId, ""))).ToList(), (await Dims.Application.Branding.Customization.ReadAsync(Db, ct)).Name);
        return File(PackingListDocument.Create(list), "application/pdf", $"packing-list-{dr.DrNumber}-{shipment.Id}.pdf");
    }

    /// <summary>
    /// The shipment as a shipper file, in the columns the import reads: a line for each case, then one for each thing in it.
    /// </summary>
    [HttpGet("{id:int}/shipper-file")]
    public async Task<IActionResult> ShipperFile(int drId, int id, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        var shipment = await Loaded(drId).AsNoTracking().AsSplitQuery().FirstOrDefaultAsync(s => s.Id == id, ct);
        if (shipment is null) return NotFound();
        var detail = await CurrentDetailAsync(shipment, drId, ct);
        var itemIds = detail.Cases.SelectMany(c => c.Items.Select(i => i.ItemId).Append(c.CaseItemId)).ToList();
        var items = await Db.InventoryItems.AsNoTracking().Where(i => itemIds.Contains(i.Id))
            .Select(i => new { i.Id, i.SerialNumber, Type = i.ItemType!.Name }).ToDictionaryAsync(i => i.Id, ct);
        var number = await Db.DisasterResponses.AsNoTracking().Where(d => d.Id == drId).Select(d => d.DrNumber).FirstAsync(ct);

        var text = new System.Text.StringBuilder("CaseNumber,TrackingNumber,ItemNumber,SerialNumber,Description\r\n");
        void Line(params string?[] cells) => text.AppendJoin(',', cells.Select(Cell)).Append("\r\n");
        foreach (var c in detail.Cases)
        {
            Line(c.CaseItemNumber, c.TrackingNumber, c.CaseItemNumber, items.GetValueOrDefault(c.CaseItemId)?.SerialNumber, items.GetValueOrDefault(c.CaseItemId)?.Type);
            foreach (var item in c.Items)
                Line(c.CaseItemNumber, "", item.ItemNumber, items.GetValueOrDefault(item.ItemId)?.SerialNumber, items.GetValueOrDefault(item.ItemId)?.Type);
        }
        return File(System.Text.Encoding.UTF8.GetBytes(text.ToString()), "text/csv", $"shipper-file-{number}-{shipment.Id}.csv");
    }

    private static string Cell(string? value)
    {
        var text = value ?? "";
        // A spreadsheet would run a cell that starts like a formula.
        if (text.Length > 0 && "=+-@".Contains(text[0])) text = "'" + text;
        return text.IndexOfAny([',', '"', '\r', '\n']) < 0 ? text : $"\"{text.Replace("\"", "\"\"")}\"";
    }

    /// <summary>Cancels a shipment that has not shipped. The cases stay where they are.</summary>
    [HttpDelete("{id:int}")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<IActionResult> Delete(int drId, int id, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        if (await LackingAsync(drId, Dims.Domain.Enums.DrPermission.Shipping, ct) is { } lacking) return lacking;
        var shipment = await Db.Shipments.Include(s => s.FromLocation).FirstOrDefaultAsync(s => s.Id == id && s.DisasterResponseId == drId, ct);
        if (shipment is null) return NotFound();
        if (!MaySend(shipment.FromLocation)) return shipment.ShippedAtUtc is null ? CenterOnly() : Conflict("A shipment that has shipped cannot be cancelled.");
        if (shipment.ShippedAtUtc is not null) return Conflict("A shipment that has shipped cannot be cancelled.");
        Db.Shipments.Remove(shipment);
        await Db.SaveChangesAsync(ct);
        logger.LogInformation("Shipment {ShipmentId} cancelled by {User}.", id, currentUser.UserName);
        return NoContent();
    }

    private async Task<ShipmentDetailDto> DetailAsync(int drId, int id, CancellationToken ct) =>
        await CurrentDetailAsync(await Loaded(drId).AsNoTracking().AsSplitQuery().FirstAsync(s => s.Id == id, ct), drId, ct);

    /// <summary>The detail, showing for a shipment still being packed what its cases hold now (what will be checked when it ships).</summary>
    private async Task<ShipmentDetailDto> CurrentDetailAsync(Shipment shipment, int drId, CancellationToken ct)
    {
        var detail = Detail(shipment, drId);
        if (shipment.ShippedAtUtc is not null) return detail;
        var caseIds = shipment.Cases.Select(c => c.CaseItemId).ToList();
        // Only what is directly in each case: that is what is confirmed when it ships.
        var holds = await Db.InventoryItems.AsNoTracking()
            .Where(i => i.ParentCaseId != null && caseIds.Contains(i.ParentCaseId.Value) && i.Status == ItemStatus.InStock && i.IsActive)
            .OrderBy(i => i.ItemNumber).ToListAsync(ct);
        return detail with
        {
            Cases = detail.Cases.Select(c => c with
            {
                Items = holds.Where(i => i.ParentCaseId == c.CaseItemId).Select(i => new ShipmentCaseItemDto(i.Id, i.Id, i.ItemNumber, i.Description, false)).ToList(),
            }).ToList(),
        };
    }

    /// <summary>A ship date can be back-dated by up to a year, and not set in the future (a day's grace for time zones).</summary>
    private static string? ShipDateProblem(DateOnly? date)
    {
        if (date is not { } day) return null;
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        if (day > today.AddDays(1)) return "The ship date cannot be in the future.";
        return day < today.AddYears(-1) ? "The ship date cannot be more than a year ago." : null;
    }

    // Noon UTC shows as the same calendar day in every United States time zone.
    private static DateTime ShippedAt(DateOnly? date, DateTime now) =>
        date is { } day ? day.ToDateTime(new TimeOnly(12, 0), DateTimeKind.Utc) : now;

    private static void Land(InventoryItem item, int locationId, DateTime now)
    {
        item.Status = ItemStatus.InStock;
        item.LocationId = locationId;
        item.DateInStockUtc ??= now;
    }

    private static void MarkInTransit(Shipment shipment)
    {
        foreach (var c in shipment.Cases)
        {
            if (c.CaseItem is { } caseItem) Transit(caseItem);
            foreach (var line in c.Items)
                if (line.Item is { } item) Transit(item);
        }
    }

    private static void Transit(InventoryItem item)
    {
        item.Status = ItemStatus.InTransit;
        item.LocationId = null;
    }

    private async Task<ActionResult?> AddStockCasesAsync(int drId, Location from, Shipment shipment, List<ShipCaseDto> cases, CancellationToken ct)
    {
        if (cases.Select(c => c.CaseItemId).Distinct().Count() != cases.Count) return BadRequest("A case can only be listed once.");
        var ids = cases.Select(c => c.CaseItemId).ToList();
        // The center's shelf holds equipment from every DR; anywhere else, only this DR's.
        var anyDr = from.IsLogisticsCenter;
        var items = await Db.InventoryItems.Include(i => i.ItemType).Where(i => ids.Contains(i.Id) && (anyDr || i.DisasterResponseId == drId)).ToListAsync(ct);
        foreach (var c in cases)
        {
            var item = items.FirstOrDefault(i => i.Id == c.CaseItemId);
            if (item is null) return BadRequest("Choose cases in this Disaster Response.");
            if (item.ItemType?.IsCase != true) return BadRequest($"{item.ItemNumber} is not a case.");
            if (item.ParentCaseId is not null) return BadRequest($"{item.ItemNumber} is inside another case. Send that one, or take it out first.");
            if (item.Status != ItemStatus.InStock || !item.IsActive || item.LocationId != from.Id)
                return BadRequest($"Case {item.ItemNumber} is not in stock at {from.Name}.");
            if (await Db.ShipmentCases.AnyAsync(x => x.CaseItemId == item.Id && !x.IsReceived, ct))
                return Conflict($"Case {item.ItemNumber} is already on another shipment.");

            var shipmentCase = new ShipmentCase
            {
                CaseItem = item,
                CaseItemId = item.Id,
                TrackingNumber = Clean(c.TrackingNumber),
                CarrierCode = Clean(c.CarrierCode),
            };
            foreach (var (child, _) in await CaseTree.InsideAsync(Db.InventoryItems.Where(i => i.Status == ItemStatus.InStock && i.IsActive), [item.Id], ct))
                shipmentCase.Items.Add(new ShipmentCaseItem { Item = child, ItemId = child.Id });
            shipment.Cases.Add(shipmentCase);
        }
        if (anyDr)
        {
            var moving = shipment.Cases.Select(c => c.CaseItem!).Concat(shipment.Cases.SelectMany(c => c.Items).Select(i => i.Item!)).ToList();
            if (await NumberClashAsync(drId, moving, ct) is { } clash) return Conflict(clash);
        }
        return null;
    }

    /// <summary>Item numbers are unique in a DR, so equipment cannot join one that already uses a number for something else.</summary>
    private async Task<string?> NumberClashAsync(int drId, List<InventoryItem> moving, CancellationToken ct)
    {
        var repeated = moving.GroupBy(i => i.ItemNumber, StringComparer.OrdinalIgnoreCase).FirstOrDefault(g => g.Count() > 1);
        if (repeated is not null) return $"Two different items are numbered {repeated.Key}. Renumber one before they ship together.";
        var numbers = moving.Where(i => i.DisasterResponseId != drId).Select(i => i.ItemNumber).ToList();
        var taken = await Db.InventoryItems.AsNoTracking().Where(i => i.DisasterResponseId == drId && numbers.Contains(i.ItemNumber))
            .Select(i => i.ItemNumber).FirstOrDefaultAsync(ct);
        return taken is null ? null : $"Item number {taken} is already used in this Disaster Response. Renumber it before it ships.";
    }

    /// <summary>
    /// Equipment leaving the center becomes the receiving DR's. Anything still recorded in a case but not travelling with it is
    /// unpacked, and a vendor that belongs to another DR is dropped. Issue history stays with the DR it happened on.
    /// </summary>
    private async Task HandOverAsync(int drId, List<InventoryItem> moving, CancellationToken ct)
    {
        var movingIds = moving.Select(i => i.Id).ToHashSet();
        var ids = movingIds.ToList();
        var packed = await Db.InventoryItems.Where(i => i.ParentCaseId != null && ids.Contains(i.ParentCaseId.Value)).ToListAsync(ct);
        foreach (var item in packed.Where(i => !movingIds.Contains(i.Id))) item.ParentCaseId = null;
        var foreignVendors = (await Db.Vendors.AsNoTracking().Where(v => v.DisasterResponseId != null && v.DisasterResponseId != drId)
            .Select(v => v.Id).ToListAsync(ct)).ToHashSet();
        foreach (var item in moving)
        {
            item.DisasterResponseId = drId;
            item.NationalControl = false;
            if (item.VendorId is { } vendor && foreignVendors.Contains(vendor)) item.VendorId = null;
        }
    }

    private async Task<ActionResult?> AddExpectedCasesAsync(int drId, Shipment shipment, List<ExpectedCaseDto> cases, CancellationToken ct)
    {
        var numbers = cases.Select(c => Clean(c.ItemNumber)).Concat(cases.SelectMany(c => c.Items ?? []).Select(i => Clean(i.ItemNumber))).ToList();
        if (numbers.Distinct(StringComparer.OrdinalIgnoreCase).Count() != numbers.Count) return BadRequest("An item number can only be listed once.");
        var existing = await Db.InventoryItems.AsNoTracking().Where(i => i.DisasterResponseId == drId && numbers.Contains(i.ItemNumber)).Select(i => i.ItemNumber).FirstOrDefaultAsync(ct);
        if (existing is not null) return Conflict($"Item number {existing} already exists in this Disaster Response.");

        var typeIds = cases.Select(c => c.ItemTypeId).Concat(cases.SelectMany(c => c.Items ?? []).Select(i => i.ItemTypeId)).Distinct().ToList();
        var types = await Db.ItemTypes.AsNoTracking().Where(t => typeIds.Contains(t.Id) && t.IsActive).ToDictionaryAsync(t => t.Id, ct);
        foreach (var c in cases)
        {
            if (!types.TryGetValue(c.ItemTypeId, out var caseType)) return BadRequest($"Choose an active item type for {Clean(c.ItemNumber)}.");
            if (!caseType.IsCase) return BadRequest($"{Clean(c.ItemNumber)} must be a case type.");
            if (c.Items is null || c.Items.Count == 0) return BadRequest($"List at least one item in case {Clean(c.ItemNumber)}.");
            var caseItem = NewExpected(drId, Clean(c.ItemNumber), c.ItemTypeId, caseType.Name, serial: null);
            caseItem.TakeSizeFrom(caseType);
            var shipmentCase = new ShipmentCase { CaseItem = caseItem, TrackingNumber = Clean(c.TrackingNumber), CarrierCode = Clean(c.CarrierCode) };
            foreach (var i in c.Items ?? [])
            {
                if (!types.TryGetValue(i.ItemTypeId, out var itemType)) return BadRequest($"Choose an active item type for {Clean(i.ItemNumber)}.");
                var child = NewExpected(drId, Clean(i.ItemNumber), i.ItemTypeId, itemType.Name, Clean(i.SerialNumber));
                child.ParentCase = caseItem;
                shipmentCase.Items.Add(new ShipmentCaseItem { Item = child });
            }
            shipment.Cases.Add(shipmentCase);
        }
        return null;
    }

    private static InventoryItem NewExpected(int drId, string number, int typeId, string description, string? serial) => new()
    {
        DisasterResponseId = drId,
        ItemNumber = number,
        ItemTypeId = typeId,
        Description = description.Length > 100 ? description[..100] : description,
        SerialNumber = serial ?? string.Empty,
        Status = ItemStatus.InTransit,
        ReceivedVia = "Shipment",
    };

    /// <summary>One tracking number covers one shipment (a shipment may share a number across its cases); the same number on two shipments is a mistake.</summary>
    private async Task<string?> DuplicateTrackingAsync(int drId, Shipment shipment, CancellationToken ct)
    {
        foreach (var number in shipment.Cases.Select(c => c.TrackingNumber).Where(t => t.Length > 0).Distinct())
        {
            if (await Db.ShipmentCases.AnyAsync(c => c.TrackingNumber == number && c.Shipment!.DisasterResponseId == drId
                && c.ShipmentId != shipment.Id, ct))
                return $"Tracking number {number} is already on another shipment.";
        }
        return null;
    }
}
