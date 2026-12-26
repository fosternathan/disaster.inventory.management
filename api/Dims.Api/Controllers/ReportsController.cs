using Microsoft.AspNetCore.Authorization;
using Dims.Api.Auth;
using Dims.Application.Abstractions;
using Dims.Domain.Enums;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

public record ReportTableDto(string Title, List<string> Columns, List<List<string>> Rows);

public record ReportCountDto(string Name, int Count);

public record SummaryReportDto(string Notes, ReportTableDto Equipment, ReportTableDto Staff);

public record ReportNotesDto(string? Notes);

public record DashboardDto(List<ReportCountDto> ByStatus, List<ReportCountDto> ByLocation, int StaffOnSite, int ItemsOut, int ShipmentsOnTheWay);

/// <summary>
/// The dashboard and the reports that replace the Access ones, for one Disaster Response. Each report is a table the screen can
/// sort, filter and export. Missing stock, items under national control and what has been sent outside are not the DR's inventory.
/// </summary>
[ApiController]
[Route("api/disaster-responses/{drId:int}/reports")]
public class ReportsController(IApplicationDbContext db, IDrAccessScope scope, ICurrentUserService currentUser) : StaffingController(db, scope, currentUser)
{
    private static string Day(DateTime? value) => value?.ToString("yyyy-MM-dd") ?? "";

    private static ReportTableDto Table(string title, IEnumerable<string> columns, IEnumerable<IEnumerable<string?>> rows) =>
        new(title, columns.ToList(), rows.Select(r => r.Select(c => c ?? "").ToList()).ToList());

    private IQueryable<Domain.Entities.InventoryItem> Held(int drId) => Db.InventoryItems.AsNoTracking()
        .Where(i => i.DisasterResponseId == drId && i.IsActive && !i.NationalControl && i.Status != ItemStatus.Missing
            && !(i.Status == ItemStatus.ReturnedToVendor && i.LocationId != null));

    [HttpGet("dashboard")]
    public async Task<ActionResult<DashboardDto>> Dashboard(int drId, CancellationToken ct)
    {
        if (await RefusedAsync(drId, ct) is { } refused) return refused;
        var items = await Held(drId).Select(i => new { i.Status, Location = i.Location != null ? i.Location.Name : null }).ToListAsync(ct);
        return new DashboardDto(
            items.GroupBy(i => i.Status).OrderBy(g => g.Key).Select(g => new ReportCountDto(g.Key.ToString(), g.Count())).ToList(),
            items.Where(i => i.Location != null).GroupBy(i => i.Location!).OrderBy(g => g.Key).Select(g => new ReportCountDto(g.Key, g.Count())).ToList(),
            await Db.Staff.CountAsync(s => s.DisasterResponseId == drId && s.IsActive, ct),
            await Db.IssueRecords.CountAsync(r => r.DisasterResponseId == drId && r.ReturnedAtUtc == null && !r.Item!.NationalControl, ct),
            await Db.Shipments.CountAsync(s => s.DisasterResponseId == drId && s.ShippedAtUtc != null && s.ReceivedAtUtc == null, ct));
    }

    /// <summary>Everything on hand and everyone who has been on the response, with the notes kept for this report.</summary>
    [HttpGet("summary")]
    public async Task<ActionResult<SummaryReportDto>> Summary(int drId, CancellationToken ct)
    {
        if (await RefusedAsync(drId, ct) is { } refused) return refused;
        var items = await Held(drId).OrderBy(i => i.ItemNumber).Select(i => new
        {
            i.ItemNumber,
            Type = i.ItemType!.Name,
            i.Description,
            i.SerialNumber,
            i.Status,
            Location = i.Location != null ? i.Location.Name : "",
            Case = i.ParentCase != null ? i.ParentCase.ItemNumber : "",
        }).ToListAsync(ct);
        var staff = await Db.Staff.AsNoTracking().Where(s => s.DisasterResponseId == drId).OrderBy(s => s.LastName).ThenBy(s => s.FirstName).ToListAsync(ct);
        var notes = await Db.DisasterResponses.AsNoTracking().Where(d => d.Id == drId).Select(d => d.ReportNotes).FirstOrDefaultAsync(ct);
        return new SummaryReportDto(notes ?? "",
            Table("Equipment on hand", ["Item", "Type", "Description", "Serial number", "Status", "Location", "Case"],
                items.Select(i => new[] { i.ItemNumber, i.Type, i.Description, i.SerialNumber, i.Status.ToString(), i.Location, i.Case })),
            Table("Staff", ["Last name", "First name", "Member number", "Start date", "End date"],
                staff.Select(s => new[] { s.LastName, s.FirstName, s.MemberNumber, s.ArrivedOn?.ToString("yyyy-MM-dd"), s.DepartedOn?.ToString("yyyy-MM-dd") })));
    }

    [HttpPut("summary/notes")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<IActionResult> SaveNotes(int drId, ReportNotesDto dto, CancellationToken ct)
    {
        if (await RefusedAsync(drId, ct) is { } refused) return refused;
        var notes = dto.Notes?.Trim() ?? string.Empty;
        if (notes.Length > 4000) return BadRequest("The notes can be at most 4000 characters.");
        var dr = await Db.DisasterResponses.FirstOrDefaultAsync(d => d.Id == drId, ct);
        if (dr is null) return NotFound();
        dr.ReportNotes = notes;
        await Db.SaveChangesAsync(ct);
        return NoContent();
    }

    [HttpGet("{key}")]
    public async Task<ActionResult<ReportTableDto>> Get(int drId, string key, CancellationToken ct)
    {
        if (await RefusedAsync(drId, ct) is { } refused) return refused;
        switch (key)
        {
            case "inventory":
                {
                    var items = await Held(drId).OrderBy(i => i.ItemNumber).Select(i => new
                    {
                        i.ItemNumber,
                        Type = i.ItemType!.Name,
                        i.Description,
                        i.SerialNumber,
                        i.AssetNumber,
                        i.Status,
                        Location = i.Location != null ? i.Location.Name : "",
                        Case = i.ParentCase != null ? i.ParentCase.ItemNumber : "",
                    }).ToListAsync(ct);
                    return Table("Inventory", ["Item", "Type", "Description", "Serial number", "Asset number", "Status", "Location", "Case"],
                        items.Select(i => new[] { i.ItemNumber, i.Type, i.Description, i.SerialNumber, i.AssetNumber, i.Status.ToString(), i.Location, i.Case }));
                }
            case "by-type":
                {
                    var items = await Held(drId).Select(i => new { Type = i.ItemType!.Name, i.ItemType.Description, i.Status }).ToListAsync(ct);
                    return Table("Inventory by type", ["Type", "Description", "Total", "In stock", "Issued", "In transit"],
                        items.GroupBy(i => (i.Type, i.Description)).OrderBy(g => g.Key.Type).Select(g => new[]
                        {
                        g.Key.Type, g.Key.Description, g.Count().ToString(), g.Count(i => i.Status == ItemStatus.InStock).ToString(),
                        g.Count(i => i.Status == ItemStatus.Issued).ToString(), g.Count(i => i.Status == ItemStatus.InTransit).ToString(),
                        }));
                }
            case "cases":
                {
                    var cases = await Held(drId).Where(i => i.ItemType!.IsCase).OrderBy(i => i.ItemNumber)
                        .Select(i => new { i.Id, i.ItemNumber, i.Description, i.Status, Location = i.Location != null ? i.Location.Name : "" }).ToListAsync(ct);
                    var holds = (await Held(drId).Where(i => i.ParentCaseId != null).OrderBy(i => i.ItemNumber)
                        .Select(i => new { Case = i.ParentCaseId!.Value, i.ItemNumber }).ToListAsync(ct)).ToLookup(i => i.Case, i => i.ItemNumber);
                    return Table("Case listing", ["Case", "Description", "Status", "Location", "Items", "Contents"],
                        cases.Select(c => new[] { c.ItemNumber, c.Description, c.Status.ToString(), c.Location, holds[c.Id].Count().ToString(), string.Join(", ", holds[c.Id]) }));
                }
            case "issued":
            case "history":
                {
                    var open = key == "issued";
                    var records = await Db.IssueRecords.AsNoTracking().Where(r => r.DisasterResponseId == drId && (!open || r.ReturnedAtUtc == null))
                        .OrderBy(r => r.Staff != null ? r.Staff.LastName : "").ThenBy(r => r.Item!.ItemNumber).Select(r => new
                        {
                            Person = r.Staff != null ? r.Staff.LastName + ", " + r.Staff.FirstName : "",
                            r.Item!.ItemNumber,
                            r.Item.Description,
                            Location = r.Location!.Name,
                            r.IssuedAtUtc,
                            r.ReturnedAtUtc,
                        }).ToListAsync(ct);
                    return Table(open ? "Issued now, by person and location" : "Issue and return history",
                        ["Person", "Item", "Description", "Location", "Issued", "Returned"],
                        records.Select(r => new[] { r.Person, r.ItemNumber, r.Description, r.Location, Day(r.IssuedAtUtc), Day(r.ReturnedAtUtc) }));
                }
            case "movements":
                {
                    var lines = await Db.ShipmentCases.AsNoTracking().Where(c => c.Shipment!.DisasterResponseId == drId && c.Shipment.ShippedAtUtc != null)
                        .OrderByDescending(c => c.Shipment!.ShippedAtUtc).ThenBy(c => c.CaseItem!.ItemNumber).Select(c => new
                        {
                            c.CaseItem!.ItemNumber,
                            From = c.Shipment!.FromLocation!.Name,
                            To = c.Shipment.ToLocation!.Name,
                            c.Shipment.ShippedAtUtc,
                            c.Shipment.ReceivedAtUtc,
                            c.TrackingNumber,
                            Items = c.Items.Count,
                        }).ToListAsync(ct);
                    return Table("Shipments and relocations", ["Case", "From", "To", "Shipped", "Received", "Tracking number", "Items"],
                        lines.Select(l => new[] { l.ItemNumber, l.From, l.To, Day(l.ShippedAtUtc), Day(l.ReceivedAtUtc), l.TrackingNumber, l.Items.ToString() }));
                }
            case "situation":
                {
                    var sites = await Db.Locations.AsNoTracking().Where(l => (l.DisasterResponseId == drId || (l.DisasterResponseId != null && l.AlsoOn.Any(a => a.DisasterResponseId == drId)))).OrderBy(l => l.Name).Select(l => new { l.Id, l.Name }).ToListAsync(ct);
                    var shelf = await Held(drId).Where(i => i.LocationId != null).Select(i => i.LocationId!.Value).ToListAsync(ct);
                    var out_ = await Db.IssueRecords.AsNoTracking().Where(r => r.DisasterResponseId == drId && r.ReturnedAtUtc == null && !r.Item!.NationalControl)
                        .Select(r => new { r.LocationId, r.StaffId }).ToListAsync(ct);
                    return Table("Equipment and staff by site", ["Site", "In stock", "Issued", "Staff holding equipment"],
                        sites.Select(s => new[]
                        {
                        s.Name, shelf.Count(id => id == s.Id).ToString(), out_.Count(r => r.LocationId == s.Id).ToString(),
                        out_.Where(r => r.LocationId == s.Id && r.StaffId != null).Select(r => r.StaffId).Distinct().Count().ToString(),
                        }));
                }
            default:
                return NotFound();
        }
    }
}
