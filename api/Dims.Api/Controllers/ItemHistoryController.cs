using Dims.Application.Abstractions;
using Dims.Application.Dtos;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

/// <summary>A time at one location. <c>Then</c> says what happened when it left without going to another one, such as "Issued".</summary>
public record ItemPlaceDto(string Code, string Name, string DrNumber, DateTime AtUtc, string By, DateTime? UntilUtc, string Then);

/// <summary>A time on one Disaster Response, and how it ended.</summary>
public record ItemDrDto(string DrNumber, DateTime AtUtc, string By, DateTime? UntilUtc, string UntilBy, string Ended);

/// <summary>A problem with the item. <c>NoteId</c> is null for one typed while packing or opening a case. <c>Ended</c> is empty while it is open.</summary>
public record ItemMaintenanceDto(int? NoteId, string Problem, DateTime AtUtc, string By, string DrNumber, DateTime? EndedAtUtc, string EndedBy, string Ended, string Done = "");

public record ItemIssueDto(string Person, string MemberNumber, string Function, string IssuedAt, DateTime IssuedAtUtc, string IssuedBy,
    DateTime? ReturnedAtUtc, string? ReturnedBy, string DrNumber, string Accessories, string Comments);

/// <summary>
/// Everything recorded about one item, across every Disaster Response it has been on: for Admin, Logistics Fulfillment, and a DR user
/// for an item that is on one of their DRs now (where it has been, its maintenance issues, and who it was issued to and received by).
/// </summary>
[ApiController]
[Route("api/disaster-responses/{drId:int}/inventory/{id:int}/history")]
public class ItemHistoryController(IApplicationDbContext db, IDrAccessScope scope, ICurrentUserService currentUser) : DrScopedController(db, scope)
{
    [HttpGet]
    public async Task<ActionResult<List<ItemEventDto>>> Get(int drId, int id, CancellationToken ct)
    {
        if (await RefusedAsync(drId, id, ct) is { } refused) return refused;

        var drs = await Db.DisasterResponses.AsNoTracking().ToDictionaryAsync(d => d.Id, d => d.DrNumber, ct);
        var events = new List<ItemEventDto>();
        events.AddRange(await ChangesAsync(id, drs, ct));

        var issues = await Db.IssueRecords.AsNoTracking().Where(r => r.ItemId == id)
            .Select(r => new
            {
                r.DisasterResponseId,
                r.IssuedAtUtc,
                r.IssuedBy,
                r.ReturnedAtUtc,
                r.ReturnedBy,
                r.Comments,
                Person = r.Staff != null ? r.Staff.FirstName + " " + r.Staff.LastName : "",
                Place = r.Location!.Name,
            }).ToListAsync(ct);
        foreach (var r in issues)
        {
            var dr = drs.GetValueOrDefault(r.DisasterResponseId, "");
            var person = r.Person.Length > 0 ? r.Person : "a function (no named person)";
            events.Add(new(r.IssuedAtUtc, r.IssuedBy, "Issued", $"To {person} at {r.Place}", dr));
            if (r.ReturnedAtUtc is { } returned) events.Add(new(returned, r.ReturnedBy, "Returned", $"From {person}. {r.Comments}".Trim(), dr));
        }

        var shipments = await Db.ShipmentCases.AsNoTracking().Where(c => c.CaseItemId == id || c.Items.Any(i => i.ItemId == id))
            .Select(c => new
            {
                c.Shipment!.DisasterResponseId,
                c.Shipment.ShippedAtUtc,
                c.Shipment.ReceivedAtUtc,
                c.TrackingNumber,
                c.IsShipped,
                c.IsReceived,
                From = c.Shipment.FromLocation!.Name,
                To = c.Shipment.ToLocation!.Name,
                Ticked = c.CaseItemId == id || c.Items.Any(i => i.ItemId == id && i.IsReceived),
            }).ToListAsync(ct);
        foreach (var c in shipments)
        {
            var dr = drs.GetValueOrDefault(c.DisasterResponseId, "");
            var tracking = c.TrackingNumber.Length > 0 ? $", tracking {c.TrackingNumber}" : "";
            if (c.IsShipped && c.ShippedAtUtc is { } shipped) events.Add(new(shipped, "", "Shipped", $"From {c.From} to {c.To}{tracking}", dr));
            if (c.IsReceived && c.ReceivedAtUtc is { } received)
                events.Add(new(received, "", c.Ticked ? "Received" : "Not received with its case", $"At {c.To}", dr));
        }

        var counts = await Db.CountLines.AsNoTracking().Where(l => l.ItemId == id)
            .Select(l => new { l.CountSession!.DisasterResponseId, l.CreatedAtUtc, l.CreatedBy, l.Outcome, Place = l.CountSession.Location!.Name })
            .ToListAsync(ct);
        events.AddRange(counts.Select(l => new ItemEventDto(l.CreatedAtUtc, l.CreatedBy, "Counted", $"{Words(l.Outcome.ToString())} at {l.Place}",
            drs.GetValueOrDefault(l.DisasterResponseId, ""))));

        return events.OrderByDescending(e => e.AtUtc).ToList();
    }

    /// <summary>Each place the item has been put, newest first.</summary>
    [HttpGet("places")]
    public async Task<ActionResult<List<ItemPlaceDto>>> Places(int drId, int id, CancellationToken ct)
    {
        if (await RefusedAsync(drId, id, ct) is { } refused) return refused;
        var places = await Db.Locations.AsNoTracking().Select(l => new { l.Id, l.Code, l.Name, Dr = l.DisasterResponse != null ? l.DisasterResponse.DrNumber : "" })
            .ToDictionaryAsync(l => l.Id, ct);
        return ItemStates.Places(await ItemStates.ReadAsync(Db, id, ct)).Where(s => places.ContainsKey(s.Began.LocationId!.Value)).Reverse()
            .Select(s => (Stay: s, Place: places[s.Began.LocationId!.Value]))
            .Select(s => new ItemPlaceDto(s.Place.Code, s.Place.Name, s.Place.Dr, s.Stay.Began.AtUtc, s.Stay.Began.By, s.Stay.Ended?.AtUtc,
                s.Stay.Ended is { LocationId: null } left ? Words(left.Status.ToString()) : "")).ToList();
    }

    /// <summary>Each Disaster Response the item has been on, newest first.</summary>
    [HttpGet("drs")]
    public async Task<ActionResult<List<ItemDrDto>>> Drs(int drId, int id, CancellationToken ct)
    {
        if (await RefusedAsync(drId, id, ct) is { } refused) return refused;
        var drs = await Db.DisasterResponses.AsNoTracking().ToDictionaryAsync(d => d.Id, d => d.DrNumber, ct);
        var places = await Db.Locations.AsNoTracking().Select(l => new { l.Id, l.Name, l.IsLogisticsCenter }).ToDictionaryAsync(l => l.Id, ct);
        var warehouses = places.Values.Where(l => l.IsLogisticsCenter).Select(l => l.Id).ToHashSet();

        string Ending(ItemStay stay)
        {
            if (stay.Ended is not { } end) return "";
            if (end.DrId != stay.Began.DrId) return $"Went to DR {drs.GetValueOrDefault(end.DrId, "(removed)")}";
            if (!end.IsActive) return "Retired";
            if (end.NationalControl) return "Went to national control";
            var place = end.LocationId is { } at && places.TryGetValue(at, out var found) ? found.Name : "";
            if (end.Status == ItemStatus.ReturnedToVendor) return place.Length > 0 ? $"Sent to {place}" : "Returned to its vendor";
            return $"Back at {place}";
        }

        return ItemStates.Drs(await ItemStates.ReadAsync(Db, id, ct), warehouses).AsEnumerable().Reverse()
            .Select(s => new ItemDrDto(drs.GetValueOrDefault(s.Began.DrId, "(removed)"), s.Began.AtUtc, s.Began.By, s.Ended?.AtUtc, s.Ended?.By ?? "", Ending(s))).ToList();
    }

    /// <summary>Each problem recorded for the item, newest first: maintenance notes, and what was typed while packing or opening a case.</summary>
    [HttpGet("maintenance")]
    public async Task<ActionResult<List<ItemMaintenanceDto>>> Maintenance(int drId, int id, CancellationToken ct)
    {
        if (await RefusedAsync(drId, id, ct) is { } refused) return refused;
        var drs = await Db.DisasterResponses.AsNoTracking().ToDictionaryAsync(d => d.Id, d => d.DrNumber, ct);
        var notes = await Db.ItemNotes.AsNoTracking().Where(n => n.ItemId == id && n.IsMaintenance).ToListAsync(ct);
        var typed = ItemStates.TypedProblems(await ItemStates.ReadAsync(Db, id, ct), notes);
        return notes.Select(n => new ItemMaintenanceDto(n.Id, n.Text, n.CreatedAtUtc, n.CreatedBy, drs.GetValueOrDefault(n.DisasterResponseId, ""),
                n.ResolvedAtUtc, n.ResolvedBy, n.ResolvedAtUtc is null ? "" : "Fixed", n.Resolution))
            .Concat(typed.Select(t => new ItemMaintenanceDto(null, t.Began.Maintenance, t.Began.AtUtc, t.Began.By, drs.GetValueOrDefault(t.Began.DrId, ""),
                t.Ended?.AtUtc, t.Ended?.By ?? "", t.Ended is null ? "" : t.Ended.Maintenance.Length > 0 ? "Replaced" : "Cleared")))
            .OrderByDescending(m => m.AtUtc).ToList();
    }

    /// <summary>Who it has been issued to, newest first.</summary>
    [HttpGet("issues")]
    public async Task<ActionResult<List<ItemIssueDto>>> Issues(int drId, int id, CancellationToken ct)
    {
        if (await RefusedAsync(drId, id, ct) is { } refused) return refused;
        return await Db.IssueRecords.AsNoTracking().Where(r => r.ItemId == id).OrderByDescending(r => r.IssuedAtUtc)
            .Select(r => new ItemIssueDto(
                r.Staff != null ? r.Staff.FirstName + " " + r.Staff.LastName : "",
                r.Staff != null ? r.Staff.MemberNumber : "",
                r.FunctionalGroupCode, r.Location!.Name, r.IssuedAtUtc, r.IssuedBy, r.ReturnedAtUtc, r.ReturnedBy,
                Db.DisasterResponses.Where(d => d.Id == r.DisasterResponseId).Select(d => d.DrNumber).FirstOrDefault() ?? "", r.Accessories, r.Comments))
            .ToListAsync(ct);
    }

    /// <summary>The same rule for every part of an item's record.</summary>
    private async Task<ActionResult?> RefusedAsync(int drId, int id, CancellationToken ct)
    {
        if (currentUser.Role is not (AppRole.Admin or AppRole.Logistics or AppRole.DrUser)) return StatusCode(StatusCodes.Status403Forbidden);
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        return await Db.InventoryItems.AnyAsync(i => i.Id == id && i.DisasterResponseId == drId, ct) ? null : NotFound();
    }

    /// <summary>The record's own field changes from the audit log, one event for each save, with ids turned into names.</summary>
    private async Task<IEnumerable<ItemEventDto>> ChangesAsync(int id, Dictionary<int, string> drs, CancellationToken ct)
    {
        var entries = await Db.AuditLog.AsNoTracking().Where(a => a.EntityName == nameof(InventoryItem) && a.EntityId == id)
            .OrderBy(a => a.Id).ToListAsync(ct);
        var locations = await Db.Locations.AsNoTracking().ToDictionaryAsync(l => l.Id, l => l.Name, ct);
        var vendors = await Db.Vendors.AsNoTracking().ToDictionaryAsync(v => v.Id, v => v.CompanyName, ct);
        var types = await Db.ItemTypes.AsNoTracking().ToDictionaryAsync(t => t.Id, t => t.Name, ct);
        var caseIds = entries.Where(e => e.FieldName == nameof(InventoryItem.ParentCaseId))
            .SelectMany(e => new[] { e.OldValue, e.NewValue }).Select(v => int.TryParse(v, out var n) ? n : 0).Distinct().ToList();
        var cases = await Db.InventoryItems.AsNoTracking().Where(i => caseIds.Contains(i.Id)).ToDictionaryAsync(i => i.Id, i => i.ItemNumber, ct);

        string Show(string field, string? value)
        {
            if (string.IsNullOrEmpty(value)) return "(none)";
            var names = field switch
            {
                nameof(InventoryItem.LocationId) => locations,
                nameof(InventoryItem.VendorId) => vendors,
                nameof(InventoryItem.ItemTypeId) => types,
                nameof(InventoryItem.ParentCaseId) => cases,
                nameof(InventoryItem.DisasterResponseId) => drs,
                _ => null,
            };
            if (names is not null) return int.TryParse(value, out var key) && names.TryGetValue(key, out var name) ? name : "(removed)";
            if (bool.TryParse(value, out var flag)) return flag ? "Yes" : "No";
            return field == nameof(InventoryItem.Status) ? Words(value) : value;
        }

        return entries.GroupBy(e => new { e.ChangedAtUtc, e.ChangedBy, e.ChangeType }).Select(save =>
        {
            var added = save.Key.ChangeType == nameof(EntityState.Added);
            var details = added ? "" : string.Join("; ", save.Select(e => $"{Label(e.FieldName)}: {Show(e.FieldName, e.OldValue)} → {Show(e.FieldName, e.NewValue)}"));
            return new ItemEventDto(save.Key.ChangedAtUtc, save.Key.ChangedBy, added ? "Added" : "Changed", details, "");
        });
    }

    private static string Label(string field) => field switch
    {
        nameof(InventoryItem.DisasterResponseId) => "Disaster Response",
        nameof(InventoryItem.ParentCaseId) => "In case",
        nameof(InventoryItem.ItemTypeId) => "Type",
        nameof(InventoryItem.IsActive) => "In use",
        nameof(InventoryItem.IsSealed) => "Sealed",
        _ => Words(field.EndsWith("Id", StringComparison.Ordinal) ? field[..^2] : field.Replace("Utc", "", StringComparison.Ordinal)),
    };

    /// <summary>"InStock" reads as "In stock".</summary>
    private static string Words(string value) =>
        string.Concat(value.Select((c, i) => i > 0 && char.IsUpper(c) ? $" {char.ToLowerInvariant(c)}" : c.ToString()));
}
