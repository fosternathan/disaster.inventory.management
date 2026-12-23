using Dims.Api.Auth;
using Dims.Application.Abstractions;
using Dims.Application.Documents;
using Dims.Application.Dtos;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

/// <summary>
/// The issue document (Form 4611C) for what was issued together, as a PDF to download or to email to the person who received the
/// equipment. The address is always the one on the person's record, never one sent by the caller.
/// </summary>
[ApiController]
[Route("api/disaster-responses/{drId:int}/issues/{id:int}/document")]
public class IssueDocumentsController(IApplicationDbContext db, IDrAccessScope scope, ICurrentUserService currentUser,
    IEmailSender emailSender, IConfiguration configuration, ILogger<IssueDocumentsController> logger)
    : DrScopedController(db, scope)
{
    [HttpGet]
    public async Task<IActionResult> Download(int drId, int id, [FromQuery] string? timeZone, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        if (await BuildAsync(drId, id, timeZone, ct) is not { } document) return NotFound();
        return File(LoanRecordDocument.Create(document), "application/pdf", FileName(document));
    }

    [HttpPost("email")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    [EnableRateLimiting(RateLimiting.Heavy)]
    public async Task<ActionResult<DocumentEmailedDto>> Email(int drId, int id, [FromQuery] string? timeZone, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        if (await LackingAsync(drId, DrPermission.Issuing, ct) is { } lacking) return lacking;
        if (await BuildAsync(drId, id, timeZone, ct) is not { } document) return NotFound();
        if (document.Email.Length == 0) return BadRequest("That person has no email address.");

        var body = $"{document.RecipientName},\n\nAttached is the loan record for the equipment issued to you on " +
                   $"{document.IssuedAt:MM/dd/yyyy} for DR {document.DrNumber} ({document.Items.Count} item(s)). Please keep it with your records.\n";
        try
        {
            var from = await EmailFrom.AddressAsync(Db.AppSettings, configuration, ct);
            await emailSender.SendAsync(from, [document.Email], $"Equipment loan record, DR {document.DrNumber}", body,
                FileName(document), "application/pdf", LoanRecordDocument.Create(document), ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogError(ex, "Could not email the loan record for issue {IssueId} in DR {DisasterResponseId}.", id, drId);
            return StatusCode(StatusCodes.Status502BadGateway, "The email could not be sent. Download the document instead, or try again later.");
        }
        logger.LogInformation("Loan record for issue {IssueId} in DR {DisasterResponseId} emailed by {User}.", id, drId, currentUser.UserName);
        return new DocumentEmailedDto(document.Email);
    }

    private static string FileName(LoanRecord d) => $"loan-record-{d.DrNumber}-{d.IssuedAt:yyyyMMdd}.pdf";

    /// <summary>The record asked for together with everything issued in the same request (same time, person and place).</summary>
    private async Task<LoanRecord?> BuildAsync(int drId, int id, string? timeZone, CancellationToken ct)
    {
        var first = await Db.IssueRecords.AsNoTracking().FirstOrDefaultAsync(r => r.Id == id && r.DisasterResponseId == drId, ct);
        if (first is null) return null;
        var records = await Db.IssueRecords.AsNoTracking().Include(r => r.Item).Include(r => r.Staff).Include(r => r.Location)
            .Where(r => r.DisasterResponseId == drId && r.IssuedAtUtc == first.IssuedAtUtc && r.StaffId == first.StaffId
                && r.LocationId == first.LocationId && r.IssuedBy == first.IssuedBy && r.ActivityCode == first.ActivityCode
                && r.FunctionalGroupCode == first.FunctionalGroupCode)
            .OrderBy(r => r.Item!.ItemNumber).ToListAsync(ct);
        var dr = await Db.DisasterResponses.AsNoTracking().FirstAsync(d => d.Id == drId, ct);
        var names = await Db.LookupValues.AsNoTracking()
            .Where(v => v.Category == LookupCategory.FunctionalGroup || v.Category == LookupCategory.Activity || v.Category == LookupCategory.StaffPosition)
            .ToListAsync(ct);
        string NameOf(LookupCategory category, string code) => names.FirstOrDefault(v => v.Category == category && v.Code == code)?.Name ?? code;

        var zone = TimeZoneInfo.TryFindSystemTimeZoneById(timeZone ?? "", out var found) ? found : TimeZoneInfo.Utc;
        DateTime Local(DateTime utc) => TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(utc, DateTimeKind.Utc), zone);

        var head = records[0];
        var person = head.Staff;
        var groupActivity = string.Join(" / ", new[]
        {
            NameOf(LookupCategory.FunctionalGroup, head.FunctionalGroupCode),
            NameOf(LookupCategory.Activity, head.ActivityCode),
        }.Where(n => n.Length > 0));
        return new LoanRecord(
            dr.DrNumber, dr.Name,
            person is null ? "" : $"{person.FirstName} {person.LastName}", person?.MemberNumber ?? "", person?.Email.Trim() ?? "", person?.Phone ?? "",
            groupActivity, NameOf(LookupCategory.StaffPosition, head.PositionCode), head.Location!.Name, head.IssuedBy, Local(head.IssuedAtUtc),
            string.Join("; ", records.Select(r => r.Comments).Where(c => c.Length > 0).Distinct()),
            records.Select(r => new LoanRecordItem(r.Item!.ItemNumber, r.Item.Description, r.Item.SerialNumber, Local(r.IssuedAtUtc),
                r.ReturnedAtUtc is { } back ? Local(back) : null, r.Accessories)).ToList());
    }
}
