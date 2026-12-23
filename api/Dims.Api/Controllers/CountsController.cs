using Dims.Api.Auth;
using Dims.Application.Abstractions;
using Dims.Application.Dtos;
using Dims.Application.Validation;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

/// <summary>
/// Physical counts of one location. Start a count, scan what is on the shelf, then complete it: anything the system expected but was not
/// scanned is marked Missing. Scanning the same number twice is harmless, so a phone that replays its offline queue cannot double count.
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
        var location = await Db.Locations.AsNoTracking().FirstOrDefaultAsync(l => l.Id == dto.LocationId && l.DisasterResponseId == drId, ct);
        if (location is null) return BadRequest("Choose a location in this Disaster Response.");
        if (await Db.CountSessions.AnyAsync(s => s.LocationId == location.Id && s.CompletedAtUtc == null, ct))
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

    /// <summary>Ends the count. Items the system holds at this location that were not scanned become Missing and leave the shelf.</summary>
    [HttpPost("{id:int}/complete")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<ActionResult<CountSessionDetailDto>> Complete(int drId, int id, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        var session = await Db.CountSessions.Include(s => s.Lines).FirstOrDefaultAsync(s => s.Id == id && s.DisasterResponseId == drId, ct);
        if (session is null) return NotFound();
        if (session.CompletedAtUtc is not null) return Conflict("This count is already finished.");

        var scanned = session.Lines.Where(l => l.ItemId != null).Select(l => l.ItemId!.Value).ToHashSet();
        var notScanned = await Db.InventoryItems
            .Where(i => i.DisasterResponseId == drId && i.LocationId == session.LocationId && i.Status == ItemStatus.InStock && i.IsActive && !scanned.Contains(i.Id))
            .ToListAsync(ct);
        foreach (var item in notScanned)
        {
            session.Lines.Add(new CountLine { ItemId = item.Id, ScannedNumber = item.ItemNumber, Outcome = CountOutcome.NotFound });
            item.Status = ItemStatus.Missing;
            item.LocationId = null;
        }
        session.CompletedAtUtc = DateTime.UtcNow;
        await Db.SaveChangesAsync(ct);
        logger.LogInformation("Count {CountId} completed by {User}: {Missing} item(s) marked missing.", id, currentUser.UserName, notScanned.Count);
        return await DetailAsync(drId, id, ct) ?? throw new InvalidOperationException("The count disappeared.");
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
