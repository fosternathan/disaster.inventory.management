using System.Text.Json;
using Dims.Application.Abstractions;
using Dims.Application.Documents;
using Dims.Application.Dtos;
using Dims.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

/// <summary>
/// Works out the staff and equipment part of a situation report. The staff come from the arrival and departure dates on the staff
/// screen; the equipment is what the SitRep tiles show; what is on the way is every case shipped to or from it and not yet received. The caller has already checked that the user may see the Disaster Response.
/// </summary>
public static class SitRepFigureReader
{
    public static async Task<SitRepFigures> ReadAsync(IApplicationDbContext db, int drId, DateOnly date, CancellationToken ct)
    {
        // Days are inclusive, so someone who arrived later on the day of the last report is not missed. The first report looks back a week.
        var last = await db.SitReps.AsNoTracking().Where(s => s.DisasterResponseId == drId && s.ReportDate < date).MaxAsync(s => (DateOnly?)s.ReportDate, ct);
        var since = last ?? date.AddDays(-7);
        var until = date.AddDays(SitRepDocument.DaysAhead);

        var names = (await db.LookupValues.AsNoTracking().Where(v => v.Category == LookupCategory.FunctionalGroup || v.Category == LookupCategory.StaffPosition)
            .Select(v => new { v.Category, v.Code, v.Name }).ToListAsync(ct)).ToDictionary(v => (v.Category, v.Code), v => v.Name);
        string NameOf(LookupCategory category, string code) => names.GetValueOrDefault((category, code), code);

        var staff = (await db.Staff.AsNoTracking().Where(s => s.DisasterResponseId == drId).OrderBy(s => s.LastName).ThenBy(s => s.FirstName)
            .Select(s => new { s.FirstName, s.LastName, s.FunctionalGroupCode, s.PositionCode, s.ArrivedOn, s.DepartedOn, s.IsActive }).ToListAsync(ct))
            .Select(s => new
            {
                Name = $"{s.FirstName} {s.LastName}",
                Group = NameOf(LookupCategory.FunctionalGroup, s.FunctionalGroupCode),
                Position = NameOf(LookupCategory.StaffPosition, s.PositionCode),
                s.ArrivedOn,
                s.DepartedOn,
                // Someone made inactive with no date has left, but nobody recorded when.
                Counts = s.IsActive || s.DepartedOn is not null,
            }).Where(s => s.Counts).ToList();

        // Someone is gone on the day they depart, as on the staff screen.
        var here = staff.Where(s => (s.ArrivedOn is null || s.ArrivedOn <= date) && (s.DepartedOn is null || s.DepartedOn > date)).ToList();
        var arrived = staff.Where(s => s.ArrivedOn >= since && s.ArrivedOn <= date).OrderBy(s => s.ArrivedOn);
        var left = staff.Where(s => s.DepartedOn >= since && s.DepartedOn <= date).OrderBy(s => s.DepartedOn);
        var arriving = staff.Where(s => s.ArrivedOn > date && s.ArrivedOn <= until).OrderBy(s => s.ArrivedOn);
        var leaving = here.Where(s => s.DepartedOn <= until).OrderBy(s => s.DepartedOn);

        var dr = await db.DisasterResponses.AsNoTracking().FirstAsync(d => d.Id == drId, ct);
        var tiles = (await StockTiles.ForAsync(db, [dr], onSitrep: true, ct))[drId];
        // Equipment is always counted now. In the evening the server's day is already the writer's tomorrow, so a day's difference is theirs.
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var countedOn = Math.Abs(today.DayNumber - date.DayNumber) <= 1 ? date : today;

        var cases = await db.ShipmentCases.AsNoTracking()
            .Where(c => c.IsShipped && !c.IsReceived && c.Shipment!.ReceivedAtUtc == null && (c.Shipment.DisasterResponseId == drId || c.Shipment.FromDisasterResponseId == drId))
            .OrderBy(c => c.Shipment!.ShippedAtUtc).ThenBy(c => c.Id)
            .Select(c => new
            {
                c.CaseItem!.ItemNumber,
                c.TrackingNumber,
                c.Shipment!.ShippedAtUtc,
                From = c.Shipment.FromLocation!.Name,
                To = c.Shipment.ToLocation!.Name,
                Coming = c.Shipment.ToLocation.DisasterResponseId == drId,
                Types = c.Items.Select(i => i.Item!.ItemType!.Description != "" ? i.Item.ItemType.Description : i.Item.ItemType.Name).ToList(),
            }).AsSplitQuery().ToListAsync(ct);
        List<SitRepCase> Cases(bool coming) => cases.Where(c => c.Coming == coming).Select(c => new SitRepCase(c.ItemNumber, c.Types.Count,
            string.Join(", ", c.Types.GroupBy(t => t).OrderBy(g => g.Key).Select(g => $"{g.Count()} {g.Key}")),
            coming ? c.From : c.To, c.ShippedAtUtc is { } sent ? DateOnly.FromDateTime(sent) : null, c.TrackingNumber)).ToList();

        return new SitRepFigures(date, since, here.Count,
            here.GroupBy(s => s.Group.Length > 0 ? s.Group : "No group").OrderBy(g => g.Key)
                .Select(g => new SitRepGroup(g.Key, g.Count(), g.Select(s => s.Position.Length > 0 ? $"{s.Name}, {s.Position}" : s.Name).ToList())).ToList(),
            arrived.Select(s => new SitRepPerson(s.Name, s.Position, s.Group, s.ArrivedOn!.Value)).ToList(),
            left.Select(s => new SitRepPerson(s.Name, s.Position, s.Group, s.DepartedOn!.Value)).ToList(),
            arriving.Select(s => new SitRepPerson(s.Name, s.Position, s.Group, s.ArrivedOn!.Value)).ToList(),
            leaving.Select(s => new SitRepPerson(s.Name, s.Position, s.Group, s.DepartedOn!.Value)).ToList(),
            countedOn, tiles.Select(t => new SitRepEquipment(t.Name, t.InStock, t.Issued ?? 0)).ToList(),
            Cases(coming: true), Cases(coming: false));
    }

    public static string ToJson(SitRepFigures figures) => JsonSerializer.Serialize(figures);

    public static SitRepFigures? FromJson(string json) => json.Length == 0 ? null : JsonSerializer.Deserialize<SitRepFigures>(json);
}
