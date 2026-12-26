using Dims.Api.Auth;
using Dims.Application.Abstractions;
using Dims.Domain.Entities;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

public record NotificationDto(int Id, string DrNumber, int DisasterResponseId, string Title, string Body, string Link, DateTime CreatedAtUtc, bool Unread);

public record NotificationsDto(int Unread, List<NotificationDto> Items);

public record ReadUpToDto(int UpToId);

/// <summary>The caller's notifications: those of the Disaster Responses they may see.</summary>
[ApiController]
[AllowDrUser] // Only assigned DRs' notifications are listed for a DR user.
[Route("api/notifications")]
public class NotificationsController(IApplicationDbContext db, IDrAccessScope scope, ICurrentUserService currentUser) : ControllerBase
{
    private const int Shown = 50;

    [HttpGet]
    public async Task<ActionResult<NotificationsDto>> Get(CancellationToken ct)
    {
        var assigned = await scope.AssignedDrIdsAsync(ct);
        var mine = db.Notifications.AsNoTracking().Where(n => scope.SeesAll || assigned.Contains(n.DisasterResponseId));
        var user = currentUser.UserName;
        var read = await db.NotificationReads.AsNoTracking().Where(r => r.UserName == user).Select(r => r.LastReadId).FirstOrDefaultAsync(ct);
        var unread = await mine.CountAsync(n => n.Id > read && n.CreatedBy != user, ct);
        var latest = await mine.OrderByDescending(n => n.Id).Take(Shown).ToListAsync(ct);
        var drs = await db.DisasterResponses.AsNoTracking().ToDictionaryAsync(d => d.Id, d => d.DrNumber, ct);
        return new NotificationsDto(unread, latest.Select(n => new NotificationDto(n.Id, drs.GetValueOrDefault(n.DisasterResponseId, ""), n.DisasterResponseId,
            n.Title, n.Body, n.Link, n.CreatedAtUtc, n.Id > read && n.CreatedBy != user)).ToList());
    }

    /// <summary>Marks everything up to the newest one seen as read. It only moves forward.</summary>
    [HttpPost("read")]
    public async Task<IActionResult> Read(ReadUpToDto dto, CancellationToken ct)
    {
        var user = currentUser.UserName;
        var mark = await db.NotificationReads.FirstOrDefaultAsync(r => r.UserName == user, ct);
        if (mark is null) db.NotificationReads.Add(mark = new NotificationRead { UserName = user });
        mark.LastReadId = Math.Max(mark.LastReadId, dto.UpToId);
        await db.SaveChangesAsync(ct);
        return NoContent();
    }
}
