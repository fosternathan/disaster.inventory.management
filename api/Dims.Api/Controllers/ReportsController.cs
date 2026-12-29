using Microsoft.AspNetCore.Authorization;
using Dims.Api.Auth;
using Dims.Application.Abstractions;
using Dims.Application.Documents;
using Dims.Domain.Enums;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

public record ReportTableDto(
    string Title, List<string> Columns, List<List<string>> Rows, string Description = "", string ChartTitle = "", List<ReportCountDto>? Chart = null);

public record ReportCountDto(string Name, int Count);

public record SummaryReportDto(string Notes, ReportTableDto Equipment, ReportTableDto Staff);

public record ReportNotesDto(string? Notes);

public record DashboardDto(List<ReportCountDto> ByStatus, List<ReportCountDto> ByLocation, int StaffOnSite, int ItemsOut, int ShipmentsOnTheWay);

/// <summary>
/// The dashboard and the reports that replace the Access ones, for one Disaster Response. Each report is a table the screen can
/// sort, filter and export. Missing stock, items under national control, what the warehouse
/// has received back and what has been sent outside are not the DR's inventory.
/// </summary>
[ApiController]
[Route("api/disaster-responses/{drId:int}/reports")]
public class ReportsController(IApplicationDbContext db, IDrAccessScope scope, ICurrentUserService currentUser) : StaffingController(db, scope, currentUser)
{
    private static string Day(DateTime? value) => value?.ToString("yyyy-MM-dd") ?? "";

    private static ReportTableDto Table(string title, IEnumerable<string> columns, IEnumerable<IEnumerable<string?>> rows) =>
        new(title, columns.ToList(), rows.Select(r => r.Select(c => c ?? "").ToList()).ToList());

    /// <summary>Adds the sentence under the report's name and, from its own rows, the bars drawn above it.</summary>
    private static ReportTableDto With(ReportTableDto table, string description, string chartTitle = "", string label = "", string? value = null)
    {
        if (label.Length == 0) return table with { Description = description };
        var at = table.Columns.IndexOf(label);
        var of = value is null ? -1 : table.Columns.IndexOf(value);
        var bars = table.Rows.GroupBy(r => r[at].Length == 0 ? "(not at a location)" : r[at])
            .Select(g => new ReportCountDto(g.Key, of < 0 ? g.Count() : g.Sum(r => int.TryParse(r[of], out var n) ? n : 0)))
            .Where(b => b.Count > 0).OrderByDescending(b => b.Count).ThenBy(b => b.Name).Take(10).ToList();
        return table with { Description = description, ChartTitle = chartTitle, Chart = bars };
    }

    private static string Named(ItemStatus status) => status switch
    {
        ItemStatus.InStock => "In stock",
        ItemStatus.InTransit => "In transit",
        ItemStatus.ReturnedToVendor => "Sent outside",
        _ => status.ToString(),
    };

    private static string Money(decimal? value) => value is null or 0 ? "" : value.Value.ToString("#,##0.00", System.Globalization.CultureInfo.InvariantCulture);

    private IQueryable<Domain.Entities.InventoryItem> Held(int drId) => Db.InventoryItems.AsNoTracking()
        .Where(i => i.DisasterResponseId == drId && i.IsActive && !i.NationalControl && i.Status != ItemStatus.Missing
            && !(i.Status == ItemStatus.ReturnedToVendor && i.LocationId != null))
        .Where(StockTiles.NotAtWarehouse);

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
                items.Select(i => new[] { i.ItemNumber, i.Type, i.Description, i.SerialNumber, Named(i.Status), i.Location, i.Case })),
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
    public async Task<ActionResult<ReportTableDto>> Get(int drId, string key, [FromQuery] DateOnly? from, [FromQuery] DateOnly? to, CancellationToken ct)
    {
        if (await RefusedAsync(drId, ct) is { } refused) return refused;
        return await BuildAsync(drId, key, from, to, ct) is { } table ? table : NotFound();
    }

    /// <summary>The same report as a PDF to print or send. "summary" also carries the saved notes.</summary>
    [HttpGet("{key}/pdf")]
    public async Task<IActionResult> Pdf(int drId, string key, [FromQuery] DateOnly? from, [FromQuery] DateOnly? to, CancellationToken ct)
    {
        if (await RefusedAsync(drId, ct) is { } refused) return refused;
        var dr = await Db.DisasterResponses.AsNoTracking().Where(d => d.Id == drId).Select(d => new { d.DrNumber, d.Name }).FirstOrDefaultAsync(ct);
        if (dr is null) return NotFound();
        var title = "Equipment on hand and staff";
        var notes = "";
        List<ReportTableDto> tables;
        if (key == "summary")
        {
            var summary = (await Summary(drId, ct)).Value!;
            (notes, tables) = (summary.Notes, [summary.Equipment, summary.Staff]);
        }
        else
        {
            if (await BuildAsync(drId, key, from, to, ct) is not { } table) return NotFound();
            (title, tables) = (table.Title, [table]);
        }
        var range = from is null && to is null ? "" : $" From {from?.ToString("yyyy-MM-dd") ?? "the start"} to {to?.ToString("yyyy-MM-dd") ?? "today"}.";
        var pdf = ReportDocument.Create(title, $"DR {dr.DrNumber} {dr.Name}. Printed {DateTime.UtcNow:yyyy-MM-dd HH:mm} UTC by {CurrentUser.UserName}.{range}", notes,
            tables.Select(t => new ReportSection(t.Title, t.Columns, t.Rows)).ToList());
        return File(pdf, "application/pdf", $"{dr.DrNumber}-{key}.pdf");
    }

    private async Task<ReportTableDto?> BuildAsync(int drId, string key, DateOnly? from, DateOnly? to, CancellationToken ct)
    {
        // Dates narrow the two reports of things that happened; the others are how things stand now.
        DateTime? start = from?.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);
        DateTime? end = to?.AddDays(1).ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);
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
                    return With(Table("Inventory", ["Item", "Type", "Description", "Serial number", "Asset number", "Status", "Location", "Case"],
                        items.Select(i => new[] { i.ItemNumber, i.Type, i.Description, i.SerialNumber, i.AssetNumber, Named(i.Status), i.Location, i.Case })),
                        "Every item on the response now.", "Items by location", "Location");
                }
            case "by-type":
                {
                    var items = await Held(drId).Select(i => new { Type = i.ItemType!.Name, i.ItemType.Description, i.Status, i.PurchasePrice }).ToListAsync(ct);
                    return With(Table("Inventory by type", ["Type", "Description", "Total", "In stock", "Issued", "In transit", "Purchase value"],
                        items.GroupBy(i => (i.Type, i.Description)).OrderBy(g => g.Key.Type).Select(g => new[]
                        {
                        g.Key.Type, g.Key.Description, g.Count().ToString(), g.Count(i => i.Status == ItemStatus.InStock).ToString(),
                        g.Count(i => i.Status == ItemStatus.Issued).ToString(), g.Count(i => i.Status == ItemStatus.InTransit).ToString(), Money(g.Sum(i => i.PurchasePrice)),
                        })), "How many of each type there are and what they cost to buy.", "Items by type", "Type", "Total");
                }
            case "cases":
                {
                    var cases = await Held(drId).Where(i => i.ItemType!.IsCase).OrderBy(i => i.ItemNumber)
                        .Select(i => new { i.Id, i.ItemNumber, i.Description, i.Status, Location = i.Location != null ? i.Location.Name : "" }).ToListAsync(ct);
                    var holds = (await Held(drId).Where(i => i.ParentCaseId != null).OrderBy(i => i.ItemNumber)
                        .Select(i => new { Case = i.ParentCaseId!.Value, i.ItemNumber }).ToListAsync(ct)).ToLookup(i => i.Case, i => i.ItemNumber);
                    return With(Table("Case listing", ["Case", "Description", "Status", "Location", "Items", "Contents"],
                        cases.Select(c => new[] { c.ItemNumber, c.Description, Named(c.Status), c.Location, holds[c.Id].Count().ToString(), string.Join(", ", holds[c.Id]) })),
                        "Each case and what is packed in it.", "Items in each case", "Case", "Items");
                }
            case "issued":
            case "history":
                {
                    var open = key == "issued";
                    var records = await Db.IssueRecords.AsNoTracking().Where(r => r.DisasterResponseId == drId && (!open || r.ReturnedAtUtc == null)
                            && (open || start == null || r.IssuedAtUtc >= start) && (open || end == null || r.IssuedAtUtc < end))
                        .OrderBy(r => r.Staff != null ? r.Staff.LastName : "").ThenBy(r => r.Item!.ItemNumber).Select(r => new
                        {
                            Person = r.Staff != null ? r.Staff.LastName + ", " + r.Staff.FirstName : "",
                            r.Item!.ItemNumber,
                            r.Item.Description,
                            Location = r.Location!.Name,
                            r.IssuedAtUtc,
                            r.ReturnedAtUtc,
                        }).ToListAsync(ct);
                    return With(Table(open ? "Issued now, by person and location" : "Issue and return history",
                        ["Person", "Item", "Description", "Location", "Issued", "Returned"],
                        records.Select(r => new[] { r.Person, r.ItemNumber, r.Description, r.Location, Day(r.IssuedAtUtc), Day(r.ReturnedAtUtc) })),
                        open ? "Who has what right now." : "Every issue, and when it came back.", "Items by person", "Person");
                }
            case "movements":
                {
                    var lines = await Db.ShipmentCases.AsNoTracking().Where(c => c.Shipment!.DisasterResponseId == drId && c.Shipment.ShippedAtUtc != null
                            && (start == null || c.Shipment.ShippedAtUtc >= start) && (end == null || c.Shipment.ShippedAtUtc < end))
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
                    return With(Table("Shipments and relocations", ["Case", "From", "To", "Shipped", "Received", "Tracking number", "Items"],
                        lines.Select(l => new[] { l.ItemNumber, l.From, l.To, Day(l.ShippedAtUtc), Day(l.ReceivedAtUtc), l.TrackingNumber, l.Items.ToString() })),
                        "Every case that has been sent.", "Cases by destination", "To");
                }
            case "situation":
                {
                    var sites = await Db.Locations.AsNoTracking().Where(l => (l.DisasterResponseId == drId || (l.DisasterResponseId != null && l.AlsoOn.Any(a => a.DisasterResponseId == drId)))).OrderBy(l => l.Name).Select(l => new { l.Id, l.Name }).ToListAsync(ct);
                    var shelf = await Held(drId).Where(i => i.LocationId != null).Select(i => i.LocationId!.Value).ToListAsync(ct);
                    var out_ = await Db.IssueRecords.AsNoTracking().Where(r => r.DisasterResponseId == drId && r.ReturnedAtUtc == null && !r.Item!.NationalControl)
                        .Select(r => new { r.LocationId, r.StaffId }).ToListAsync(ct);
                    return With(Table("Equipment and staff by site", ["Site", "In stock", "Issued", "Staff holding equipment"],
                        sites.Select(s => new[]
                        {
                        s.Name, shelf.Count(id => id == s.Id).ToString(), out_.Count(r => r.LocationId == s.Id).ToString(),
                        out_.Where(r => r.LocationId == s.Id && r.StaffId != null).Select(r => r.StaffId).Distinct().Count().ToString(),
                        })), "What is at each site.", "Items in stock at each site", "Site", "In stock");
                }
            case "maintenance":
                {
                    var items = await Held(drId).Where(i => i.MaintenanceNote != "").OrderBy(i => i.ItemNumber).Select(i => new
                    {
                        i.ItemNumber,
                        Type = i.ItemType!.Name,
                        i.Description,
                        i.Status,
                        Location = i.Location != null ? i.Location.Name : "",
                        i.MaintenanceNote,
                    }).ToListAsync(ct);
                    return With(Table("Needs maintenance", ["Item", "Type", "Description", "Status", "Location", "Problem"],
                        items.Select(i => new[] { i.ItemNumber, i.Type, i.Description, Named(i.Status), i.Location, i.MaintenanceNote })),
                        "Items with something wrong that has not been marked fixed.", "Problems by type", "Type");
                }
            case "missing":
                {
                    var items = await Db.InventoryItems.AsNoTracking().Where(i => i.DisasterResponseId == drId && i.IsActive && i.Status == ItemStatus.Missing)
                        .OrderBy(i => i.ItemNumber).Select(i => new { i.ItemNumber, Type = i.ItemType!.Name, i.Description, i.SerialNumber, i.PurchasePrice }).ToListAsync(ct);
                    return With(Table("Missing stock", ["Item", "Type", "Description", "Serial number", "Purchase value"],
                        items.Select(i => new[] { i.ItemNumber, i.Type, i.Description, i.SerialNumber, Money(i.PurchasePrice) })),
                        "Items that could not be found. They are not counted in the inventory.", "Missing by type", "Type");
                }
            case "staff":
                {
                    var staff = await Db.Staff.AsNoTracking().Where(s => s.DisasterResponseId == drId).OrderBy(s => s.LastName).ThenBy(s => s.FirstName).ToListAsync(ct);
                    var hotels = await Db.Hotels.AsNoTracking().Where(h => h.DisasterResponseId == drId).ToDictionaryAsync(h => h.Id, h => h.Name, ct);
                    var vehicles = await Db.Vehicles.AsNoTracking().Where(v => v.DisasterResponseId == drId).ToDictionaryAsync(v => v.Id, v => v.PlateNumber, ct);
                    var holding = (await Db.IssueRecords.AsNoTracking().Where(r => r.DisasterResponseId == drId && r.ReturnedAtUtc == null && r.StaffId != null)
                        .Select(r => r.StaffId!.Value).ToListAsync(ct)).ToLookup(id => id);
                    return With(Table("Staff roster", ["Name", "Member number", "Group", "Position", "Email", "Phone", "Start date", "End date", "Hotel", "Vehicle", "Items out"],
                        staff.Select(s => new[]
                        {
                        $"{s.LastName}, {s.FirstName}", s.MemberNumber, s.FunctionalGroupCode, s.PositionCode, s.Email, s.Phone,
                        s.ArrivedOn?.ToString("yyyy-MM-dd"), s.DepartedOn?.ToString("yyyy-MM-dd"),
                        s.HotelId is { } h ? hotels.GetValueOrDefault(h) : "", s.VehicleId is { } v ? vehicles.GetValueOrDefault(v) : "", holding[s.Id].Count().ToString(),
                        })), "Everyone who has been on the response, where they stay and what they hold.", "Staff by group", "Group");
                }
            case "lodging":
                {
                    var hotels = await Db.Hotels.AsNoTracking().Where(h => h.DisasterResponseId == drId).OrderBy(h => h.Name).ToListAsync(ct);
                    var guests = (await Db.Staff.AsNoTracking().Where(s => s.DisasterResponseId == drId && s.IsActive && s.HotelId != null).OrderBy(s => s.LastName)
                        .Select(s => new { Hotel = s.HotelId!.Value, Name = s.FirstName + " " + s.LastName }).ToListAsync(ct)).ToLookup(s => s.Hotel, s => s.Name);
                    return With(Table("Lodging", ["Hotel", "Address", "City", "State", "Phone", "People", "Who"],
                        hotels.Select(h => new[] { h.Name, h.AddressLine1, h.City, h.State, h.Phone, guests[h.Id].Count().ToString(), string.Join(", ", guests[h.Id]) })),
                        "The hotels and who is staying in each.", "People in each hotel", "Hotel", "People");
                }
            case "vehicles":
                {
                    var vehicles = await Db.Vehicles.AsNoTracking().Where(v => v.DisasterResponseId == drId).OrderBy(v => v.PlateNumber).ToListAsync(ct);
                    var drivers = (await Db.Staff.AsNoTracking().Where(s => s.DisasterResponseId == drId && s.IsActive && s.VehicleId != null).OrderBy(s => s.LastName)
                        .Select(s => new { Vehicle = s.VehicleId!.Value, Name = s.FirstName + " " + s.LastName }).ToListAsync(ct)).ToLookup(s => s.Vehicle, s => s.Name);
                    return With(Table("Vehicles", ["Plate", "State", "Make", "Model", "Color", "Key", "Gas card", "Owner", "Rented from", "Assigned to"],
                        vehicles.Select(v => new[] { v.PlateNumber, v.PlateState, v.Make, v.Model, v.ColorCode, v.KeyNumber, v.HasGasCard ? "Yes" : "No", v.IsRedCross ? "Own" : "Rental", v.RentalLocation, string.Join(", ", drivers[v.Id]) })),
                        "The vehicles on the response and who drives them.", "Vehicles by make", "Make");
                }
            default:
                return null;
        }
    }
}
