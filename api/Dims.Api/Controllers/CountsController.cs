using Dims.Api.Auth;
using Dims.Application.Abstractions;
using Dims.Application.Documents;
using Dims.Application.Dtos;
using Dims.Application.Validation;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

public record CountMismatchDto(int? ItemId, string Number, string Description, string Why);

/// <summary>What finishing a count will change: items to be marked missing, items to be put on this shelf, and what is left alone.</summary>
public record CountReviewDto(List<CountMismatchDto> Missing, List<CountMismatchDto> Found, List<CountMismatchDto> LeftAlone);

/// <summary>
/// Physical counts of one location. Start a count, scan what is on the shelf, then complete it: anything the system expected but was not
/// scanned is marked Missing, and something scanned that was missing or recorded on another shelf is put on this one. Scanning the same number twice is harmless, so a phone that replays its offline queue cannot double count.
/// </summary>
[ApiController]
[Route("api/disaster-responses/{drId:int}/counts")]
public class CountsController(IApplicationDbContext db, IDrAccessScope scope, ICurrentUserService currentUser, ILogger<CountsController> logger)
    : DrScopedController(db, scope)
{
    private static readonly StartCountValidator StartValidator = new();

    private IQueryable<CountSessionDto> Project(IQueryable<CountSession> sessions) => sessions.Select(s => new CountSessionDto(
        s.Id, s.LocationId, s.Location!.Name, s.Name, s.StartedAtUtc, s.CompletedAtUtc,
        // While open the expected number is what the system holds there now; once completed it is what was found plus what was not.
        s.CompletedAtUtc == null
            ? Db.InventoryItems.Count(i => i.DisasterResponseId == s.DisasterResponseId && i.LocationId == s.LocationId && i.Status == ItemStatus.InStock && i.IsActive)
            : s.Lines.Count(l => l.Outcome == CountOutcome.Found || l.Outcome == CountOutcome.NotFound),
        s.Lines.Count(l => l.Outcome == CountOutcome.Found),
        s.Lines.Count(l => l.Outcome == CountOutcome.NotFound),
        s.Lines.Count(l => l.Outcome == CountOutcome.Unexpected)));

    [HttpGet]
    public async Task<ActionResult<List<CountSessionDto>>> GetAll(int drId, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        return await Project(Db.CountSessions.AsNoTracking().Where(s => s.DisasterResponseId == drId).OrderByDescending(s => s.StartedAtUtc)).ToListAsync(ct);
    }

    /// <summary>A sheet to take to the shelf: what the system holds at the location, with a box to tick and room for what is not listed.</summary>
    [HttpGet("sheet")]
    public async Task<IActionResult> Sheet(int drId, [FromQuery] int locationId, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        var location = await Db.Locations.AsNoTracking().Where(l => l.Id == locationId && (l.DisasterResponseId == drId || (l.DisasterResponseId != null && l.AlsoOn.Any(a => a.DisasterResponseId == drId))))
            .Select(l => new { l.Code, l.Name }).FirstOrDefaultAsync(ct);
        if (location is null) return NotFound();
        var dr = await Db.DisasterResponses.AsNoTracking().Where(d => d.Id == drId).Select(d => new { d.DrNumber, d.Name }).FirstAsync(ct);
        var items = await Db.InventoryItems.AsNoTracking()
            .Where(i => i.DisasterResponseId == drId && i.LocationId == locationId && i.Status == ItemStatus.InStock && i.IsActive)
            .Select(i => new { i.ItemNumber, Type = i.ItemType!.Name, i.Description, i.SerialNumber, Case = i.ParentCase != null ? i.ParentCase.ItemNumber : "" })
            .ToListAsync(ct);

        // Each case is followed by what is packed in it, the way it comes off the shelf.
        var rows = items.OrderBy(i => i.Case.Length > 0 ? i.Case : i.ItemNumber, StringComparer.OrdinalIgnoreCase).ThenBy(i => i.Case.Length > 0)
            .ThenBy(i => i.ItemNumber, StringComparer.OrdinalIgnoreCase)
            .Select(i => new[] { "[  ]", i.ItemNumber, i.Type, i.Description, i.SerialNumber, i.Case, "" }).ToList();
        string[] columns = ["Found", "Item", "Type", "Description", "Serial number", "In case", "Notes"];
        var blank = Enumerable.Range(0, 10).Select(_ => new[] { "[  ]", "", "", "", "", "", "" }).ToList();
        var pdf = ReportDocument.Create($"Count sheet: {location.Name}",
            $"DR {dr.DrNumber} {dr.Name}. Location {location.Code}. Printed {DateTime.UtcNow:yyyy-MM-dd HH:mm} UTC by {currentUser.UserName}.",
            "Counted by: ______________________________      Date: ____________________",
            [
                new ReportSection($"Expected here ({rows.Count}): tick each one found", columns, rows, true),
                new ReportSection("Found here but not listed", columns, blank, true),
            ]);
        return File(pdf, "application/pdf", $"count-sheet-{dr.DrNumber}-{location.Code}.pdf");
    }

    [HttpGet("{id:int}")]
    public async Task<ActionResult<CountSessionDetailDto>> GetById(int drId, int id, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        return await DetailAsync(drId, id, ct) is { } detail ? detail : NotFound();
    }

    [HttpPost]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<ActionResult<CountSessionDetailDto>> Start(int drId, StartCountDto dto, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        if (FirstError(StartValidator, dto) is { } error) return BadRequest(error);
        var location = await Db.Locations.AsNoTracking().FirstOrDefaultAsync(l => l.Id == dto.LocationId && (l.DisasterResponseId == drId || (l.DisasterResponseId != null && l.AlsoOn.Any(a => a.DisasterResponseId == drId))), ct);
        if (location is null) return BadRequest("Choose a location in this Disaster Response.");
        if (await Db.CountSessions.AnyAsync(s => s.LocationId == location.Id && s.DisasterResponseId == drId && s.CompletedAtUtc == null, ct))
            return Conflict($"A count of {location.Name} is already open. Finish it first.");

        var now = DateTime.UtcNow;
        var session = new CountSession
        {
            DisasterResponseId = drId,
            LocationId = location.Id,
            StartedAtUtc = now,
            Name = string.IsNullOrWhiteSpace(dto.Name) ? $"Count of {location.Name} {now:yyyy-MM-dd HH:mm}" : Clean(dto.Name),
        };
        Db.CountSessions.Add(session);
        await Db.SaveChangesAsync(ct);
        logger.LogInformation("Count {CountId} of location {LocationId} started by {User}.", session.Id, location.Id, currentUser.UserName);
        return CreatedAtAction(nameof(GetById), new { drId, id = session.Id }, await DetailAsync(drId, session.Id, ct));
    }

    /// <summary>Records one scanned number. Found when the item is in stock at the counted location; Unexpected when it is anything else, including a number that matches nothing.</summary>
    [HttpPost("{id:int}/scan")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<ActionResult<CountLineDto>> Scan(int drId, int id, ScanDto dto, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        var session = await Db.CountSessions.FirstOrDefaultAsync(s => s.Id == id && s.DisasterResponseId == drId, ct);
        if (session is null) return NotFound();
        if (session.CompletedAtUtc is not null) return Conflict("This count is finished.");
        var number = Clean(dto.Number);
        if (number.Length == 0) return BadRequest("Scan or type a number.");

        var itemId = await InventoryLookup.FindIdAsync(Db, drId, number, ct);
        var existing = await Db.CountLines.AsNoTracking().Include(l => l.Item)
            .FirstOrDefaultAsync(l => l.CountSessionId == id && (itemId != null ? l.ItemId == itemId : l.ScannedNumber == number), ct);
        if (existing is not null) return ToLine(existing);

        var outcome = CountOutcome.Unexpected;
        InventoryItem? item = null;
        if (itemId is not null)
        {
            item = await Db.InventoryItems.AsNoTracking().FirstAsync(i => i.Id == itemId, ct);
            if (item.Status == ItemStatus.InStock && item.LocationId == session.LocationId && item.IsActive) outcome = CountOutcome.Found;
        }
        var line = new CountLine { CountSessionId = id, ItemId = item?.Id, ScannedNumber = number, Outcome = outcome };
        Db.CountLines.Add(line);
        await Db.SaveChangesAsync(ct);
        return new CountLineDto(line.Id, line.ItemId, item?.ItemNumber, item?.Description, number, outcome);
    }

    /// <summary>What does not match, and what finishing would do about it. Nothing is changed.</summary>
    [HttpGet("{id:int}/review")]
    public async Task<ActionResult<CountReviewDto>> Review(int drId, int id, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        var session = await Db.CountSessions.AsNoTracking().Include(s => s.Lines).FirstOrDefaultAsync(s => s.Id == id && s.DisasterResponseId == drId, ct);
        if (session is null) return NotFound();
        if (session.CompletedAtUtc is not null) return Conflict("This count is already finished.");
        var (missing, found, leftAlone) = await MismatchesAsync(session, ct);
        return new CountReviewDto(
            missing.Select(i => new CountMismatchDto(i.Id, i.ItemNumber, i.Description, "Not scanned")).ToList(),
            found.Select(f => new CountMismatchDto(f.Item.Id, f.Item.ItemNumber, f.Item.Description,
                f.Item.Status == ItemStatus.Missing ? "Was missing" : "Recorded at another location")).ToList(),
            leftAlone);
    }

    /// <summary>
    /// Ends the count and updates the inventory to match it: items held here and not scanned become Missing and leave the shelf,
    /// and scanned items that were missing or recorded on another shelf of this DR are put here.
    /// </summary>
    [HttpPost("{id:int}/complete")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<ActionResult<CountSessionDetailDto>> Complete(int drId, int id, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        var session = await Db.CountSessions.Include(s => s.Lines).FirstOrDefaultAsync(s => s.Id == id && s.DisasterResponseId == drId, ct);
        if (session is null) return NotFound();
        if (session.CompletedAtUtc is not null) return Conflict("This count is already finished.");

        var (notScanned, found, _) = await MismatchesAsync(session, ct);
        foreach (var item in notScanned)
        {
            session.Lines.Add(new CountLine { ItemId = item.Id, ScannedNumber = item.ItemNumber, Outcome = CountOutcome.NotFound });
            item.Status = ItemStatus.Missing;
            item.LocationId = null;
        }
        var here = found.Select(f => f.Item.Id).ToHashSet();
        foreach (var (item, _) in found)
        {
            item.Status = ItemStatus.InStock;
            item.LocationId = session.LocationId;
            // It was found on its own: it stays in a case only if that case was found here with it, or is already here.
            if (item.ParentCase is { } holder && !here.Contains(holder.Id) && holder.LocationId != session.LocationId) item.ParentCaseId = null;
        }
        session.CompletedAtUtc = DateTime.UtcNow;
        await Db.SaveChangesAsync(ct);
        logger.LogInformation("Count {CountId} completed by {User}: {Missing} item(s) marked missing, {Found} put back.", id, currentUser.UserName, notScanned.Count, found.Count);
        return await DetailAsync(drId, id, ct) ?? throw new InvalidOperationException("The count disappeared.");
    }

    private async Task<(List<InventoryItem> Missing, List<(InventoryItem Item, CountLine Line)> Found, List<CountMismatchDto> LeftAlone)> MismatchesAsync(
        CountSession session, CancellationToken ct)
    {
        var drId = session.DisasterResponseId;
        var scanned = session.Lines.Where(l => l.ItemId != null).Select(l => l.ItemId!.Value).ToHashSet();
        var missing = await Db.InventoryItems
            .Where(i => i.DisasterResponseId == drId && i.LocationId == session.LocationId && i.Status == ItemStatus.InStock && i.IsActive && !scanned.Contains(i.Id))
            .OrderBy(i => i.ItemNumber).ToListAsync(ct);

        var unexpected = session.Lines.Where(l => l.Outcome == CountOutcome.Unexpected).ToList();
        var ids = unexpected.Where(l => l.ItemId != null).Select(l => l.ItemId!.Value).ToList();
        var items = await Db.InventoryItems.Include(i => i.ParentCase).Where(i => ids.Contains(i.Id) && i.DisasterResponseId == drId).ToDictionaryAsync(i => i.Id, ct);
        var found = new List<(InventoryItem, CountLine)>();
        var leftAlone = new List<CountMismatchDto>();
        foreach (var line in unexpected)
        {
            if (line.ItemId is not { } itemId || !items.TryGetValue(itemId, out var item))
                leftAlone.Add(new CountMismatchDto(null, line.ScannedNumber, "", "Nothing in this Disaster Response has that number"));
            else if (item.IsActive && item.Status is ItemStatus.Missing or ItemStatus.InStock)
                found.Add((item, line));
            else
                leftAlone.Add(new CountMismatchDto(item.Id, item.ItemNumber, item.Description,
                    !item.IsActive ? "Retired" : item.Status == ItemStatus.Issued ? "Recorded as issued: return it first"
                    : item.Status == ItemStatus.InTransit ? "Recorded as in transit: receive it first" : "Recorded as sent outside"));
        }
        return (missing, found, leftAlone);
    }

    private static CountLineDto ToLine(CountLine l) => new(l.Id, l.ItemId, l.Item?.ItemNumber, l.Item?.Description, l.ScannedNumber, l.Outcome);

    private async Task<CountSessionDetailDto?> DetailAsync(int drId, int id, CancellationToken ct)
    {
        var session = await Project(Db.CountSessions.AsNoTracking().Where(s => s.Id == id && s.DisasterResponseId == drId)).FirstOrDefaultAsync(ct);
        if (session is null) return null;
        var lines = await Db.CountLines.AsNoTracking().Include(l => l.Item).Where(l => l.CountSessionId == id).OrderBy(l => l.Id).ToListAsync(ct);
        return new CountSessionDetailDto(session, lines.Select(ToLine).ToList());
    }
}
