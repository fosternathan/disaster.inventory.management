using Dims.Application.Abstractions;
using Dims.Application.Dtos;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

public record ItemPlaceDto(string Code, string Name, string DrNumber, DateTime AtUtc);

public record ItemIssueDto(string Person, string MemberNumber, string Function, string IssuedAt, DateTime IssuedAtUtc, string IssuedBy,
    DateTime? ReturnedAtUtc, string? ReturnedBy, string DrNumber);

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
        var moves = await Db.AuditLog.AsNoTracking()
            .Where(a => a.EntityName == nameof(InventoryItem) && a.EntityId == id && a.FieldName == nameof(InventoryItem.LocationId))
            .OrderBy(a => a.Id).ToListAsync(ct);
        var item = await Db.InventoryItems.AsNoTracking().FirstAsync(i => i.Id == id, ct);
        var places = await Db.Locations.AsNoTracking().Select(l => new { l.Id, l.Code, l.Name, Dr = l.DisasterResponse != null ? l.DisasterResponse.DrNumber : "" })
            .ToDictionaryAsync(l => l.Id, ct);
        var been = new List<(DateTime At, int Place)>();
        // Where it was when first recorded: what the first move left, or where it still is if it never moved.
        var first = moves.Count > 0 ? moves[0].OldValue : item.LocationId?.ToString();
        if (int.TryParse(first, out var start)) been.Add((item.CreatedAtUtc, start));
        foreach (var move in moves)
            if (int.TryParse(move.NewValue, out var place)) been.Add((move.ChangedAtUtc, place));
        return been.OrderByDescending(b => b.At).Where(b => places.ContainsKey(b.Place))
            .Select(b => new ItemPlaceDto(places[b.Place].Code, places[b.Place].Name, places[b.Place].Dr, b.At)).ToList();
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
                Db.DisasterResponses.Where(d => d.Id == r.DisasterResponseId).Select(d => d.DrNumber).FirstOrDefault() ?? ""))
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
        _ => Words(field.EndsWith("Id", StringComparison.Ordinal) ? field[..^2] : field.Replace("Utc", "", StringComparison.Ordinal)),
    };

    /// <summary>"InStock" reads as "In stock".</summary>
    private static string Words(string value) =>
        string.Concat(value.Select((c, i) => i > 0 && char.IsUpper(c) ? $" {char.ToLowerInvariant(c)}" : c.ToString()));
}
