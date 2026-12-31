using Microsoft.AspNetCore.RateLimiting;
using Dims.Application.Branding;
using Dims.Application.Documents;
using Dims.Application.Validation;
using Dims.Infrastructure.Services;
using Dims.Api.Auth;
using Dims.Application.Abstractions;
using Dims.Application.Dtos;
using Dims.Domain.Entities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

/// <summary>Situation reports, one a day for each Disaster Response.</summary>
[ApiController]
[Route("api/disaster-responses/{drId:int}/sitreps")]
public class SitRepsController(IApplicationDbContext db, IDrAccessScope scope, ICurrentUserService currentUser,
    IEmailSender? emailSender = null, IConfiguration? configuration = null, ILogger<SitRepsController>? logger = null)
    : StaffingController(db, scope, currentUser)
{
    private const int MaxText = 4000;

    /// <summary>Sends the whole report to the Disaster Response's SitRep addresses, with the PDF attached.</summary>
    [HttpPost("{id:int}/email")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    [EnableRateLimiting(RateLimiting.Heavy)]
    public async Task<IActionResult> Email(int drId, int id, CancellationToken ct)
    {
        if (await RefusedAsync(drId, ct) is { } refused) return refused;
        if (await FindAsync(drId, id, ct) is not { } report) return NotFound();
        var dr = await Db.DisasterResponses.AsNoTracking().FirstAsync(d => d.Id == drId, ct);
        var to = UpsertDisasterResponseValidator.SitRepAddresses(dr.SitRepEmails);
        if (to.Count == 0) return BadRequest("No SitRep email address is set. An Admin can add one in the Disaster Response's details.");

        var subject = $"SitRep for DR {dr.DrNumber} {dr.Name}, {report.ReportDate:MM/dd/yyyy}";
        try
        {
            var body = SitRepDocument.Text(subject, ToDto(report), Sections(report));
            var pdf = await PdfAsync(dr, report, ct);
            var from = await EmailFrom.AddressAsync(Db.AppSettings, configuration!, ct);
            await emailSender!.SendAsync(from, to, subject, body, FileName(dr, report), "application/pdf", pdf, ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger?.LogError(ex, "Could not email SitRep {SitRepId} of DR {DisasterResponseId}.", id, drId);
            return StatusCode(StatusCodes.Status502BadGateway, "The email could not be sent. Try again later.");
        }
        logger?.LogInformation("SitRep {SitRepId} of DR {DisasterResponseId} emailed by {User}.", id, drId, CurrentUser.UserName);
        return Ok(new SitRepSentDto(to));
    }

    /// <summary>The report as a PDF, to print.</summary>
    [HttpGet("{id:int}/pdf")]
    public async Task<IActionResult> Pdf(int drId, int id, CancellationToken ct)
    {
        if (await RefusedAsync(drId, ct) is { } refused) return refused;
        if (await FindAsync(drId, id, ct) is not { } report) return NotFound();
        var dr = await Db.DisasterResponses.AsNoTracking().FirstAsync(d => d.Id == drId, ct);
        return File(await PdfAsync(dr, report, ct), "application/pdf", FileName(dr, report));
    }

    /// <summary>What the Disaster Response has now of each kind of equipment an Admin has put on the SitRep.</summary>
    [HttpGet("tiles")]
    public async Task<ActionResult<List<StockTileDto>>> Tiles(int drId, CancellationToken ct)
    {
        if (await RefusedAsync(drId, ct) is { } refused) return refused;
        var dr = await Db.DisasterResponses.AsNoTracking().FirstAsync(d => d.Id == drId, ct);
        return (await StockTiles.ForAsync(Db, [dr], onSitrep: true, ct))[drId];
    }

    /// <summary>The staff and equipment a report of this date would be filed with now.</summary>
    [HttpGet("figures")]
    public async Task<ActionResult<List<SitRepSectionDto>>> Figures(int drId, [FromQuery] DateOnly date, CancellationToken ct)
    {
        if (await RefusedAsync(drId, ct) is { } refused) return refused;
        if (!ValidDate(date)) return BadRequest(DateMessage);
        return SitRepDocument.FigureSections(await SitRepFigureReader.ReadAsync(Db, drId, date, ct));
    }

    [HttpGet]
    public async Task<ActionResult<List<SitRepDto>>> GetAll(int drId, CancellationToken ct)
    {
        if (await RefusedAsync(drId, ct) is { } refused) return refused;
        return await Db.SitReps.AsNoTracking().Where(s => s.DisasterResponseId == drId).OrderByDescending(s => s.ReportDate).ThenByDescending(s => s.Id)
            .Select(s => new SitRepDto(s.Id, s.ReportDate, s.Summary, s.CreatedBy, s.Planned, s.Problems, s.StaffNotes, s.StaffingNeeds, s.InventoryNeeds, false)).ToListAsync(ct);
    }

    /// <summary>One report as it was filed.</summary>
    [HttpGet("{id:int}")]
    public async Task<ActionResult<SitRepDetailDto>> Get(int drId, int id, CancellationToken ct)
    {
        if (await RefusedAsync(drId, ct) is { } refused) return refused;
        if (await FindAsync(drId, id, ct) is not { } report) return NotFound();
        return new SitRepDetailDto(ToDto(report), Sections(report));
    }

    [HttpPost]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public Task<IActionResult> Create(int drId, SitRepDto dto, CancellationToken ct) => SaveAsync(drId, null, dto, ct);

    [HttpPut("{id:int}")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public Task<IActionResult> Update(int drId, int id, SitRepDto dto, CancellationToken ct) => SaveAsync(drId, id, dto, ct);

    private async Task<IActionResult> SaveAsync(int drId, int? id, SitRepDto dto, CancellationToken ct)
    {
        if (await RefusedAsync(drId, ct) is { } refused) return refused;
        var (summary, planned, problems) = (Clean(dto.Summary), Clean(dto.Planned), Clean(dto.Problems));
        var (staffNotes, staffingNeeds, inventoryNeeds) = (Clean(dto.StaffNotes), Clean(dto.StaffingNeeds), Clean(dto.InventoryNeeds));
        if (summary.Length == 0) return BadRequest("Write what happened since the last report.");
        if (TooLong((summary, MaxText, "What happened since the last report"), (planned, MaxText, "What is being planned"), (problems, MaxText, "Problems and concerns"),
            (staffNotes, MaxText, "Staff notes"), (staffingNeeds, MaxText, "Staffing needs"), (inventoryNeeds, MaxText, "Anticipated inventory needs")) is { } tooLong)
            return BadRequest(tooLong);
        if (!ValidDate(dto.ReportDate)) return BadRequest(DateMessage);
        SitRep? report;
        if (id is null) Db.SitReps.Add(report = new SitRep { DisasterResponseId = drId });
        else if ((report = await Db.SitReps.FirstOrDefaultAsync(s => s.Id == id && s.DisasterResponseId == drId, ct)) is null) return NotFound();
        if (await Db.SitReps.AnyAsync(s => s.DisasterResponseId == drId && s.ReportDate == dto.ReportDate && s.Id != report.Id, ct))
            return Conflict("There is already a report for that date. Edit that one.");
        (report.ReportDate, report.Summary, report.Planned, report.Problems) = (dto.ReportDate, summary, planned, problems);
        (report.StaffNotes, report.StaffingNeeds, report.InventoryNeeds) = (staffNotes, staffingNeeds, inventoryNeeds);
        // Correcting the words of an old report must not change the staff and equipment it was filed with.
        if (id is null || dto.RefreshFigures)
            report.FiguresJson = SitRepFigureReader.ToJson(await SitRepFigureReader.ReadAsync(Db, drId, dto.ReportDate, ct));
        await Db.SaveChangesAsync(ct);
        return Ok(ToDto(report));
    }

    [HttpDelete("{id:int}")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<IActionResult> Delete(int drId, int id, CancellationToken ct)
    {
        if (await RefusedAsync(drId, ct) is { } refused) return refused;
        var report = await Db.SitReps.FirstOrDefaultAsync(s => s.Id == id && s.DisasterResponseId == drId, ct);
        if (report is null) return NotFound();
        Db.SitReps.Remove(report);
        await Db.SaveChangesAsync(ct);
        return NoContent();
    }

    private const string DateMessage = "Enter the report's date, not in the future.";

    /// <summary>A day ahead is allowed, for time zones where it is already tomorrow.</summary>
    private static bool ValidDate(DateOnly date) => date.Year >= 2000 && date <= DateOnly.FromDateTime(DateTime.UtcNow).AddDays(1);

    private Task<SitRep?> FindAsync(int drId, int id, CancellationToken ct) =>
        Db.SitReps.AsNoTracking().FirstOrDefaultAsync(s => s.Id == id && s.DisasterResponseId == drId, ct);

    private static List<SitRepSectionDto> Sections(SitRep report) => SitRepDocument.Sections(ToDto(report), SitRepFigureReader.FromJson(report.FiguresJson));

    private async Task<byte[]> PdfAsync(DisasterResponse dr, SitRep report, CancellationToken ct) =>
        SitRepDocument.Pdf((await Customization.ReadAsync(Db, ct)).Name, dr.DrNumber, dr.Name, ToDto(report), Sections(report));

    private static string FileName(DisasterResponse dr, SitRep report) => $"sitrep-{dr.DrNumber}-{report.ReportDate:yyyyMMdd}.pdf";

    private static SitRepDto ToDto(SitRep s) => new(s.Id, s.ReportDate, s.Summary, s.CreatedBy, s.Planned, s.Problems, s.StaffNotes, s.StaffingNeeds, s.InventoryNeeds);
}
