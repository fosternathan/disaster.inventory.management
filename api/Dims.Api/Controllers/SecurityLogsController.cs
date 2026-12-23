using Dims.Api.Auth;
using Microsoft.AspNetCore.Authorization;
using Dims.Application.Abstractions;
using Dims.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

/// <summary>The security log: sign-ins, sessions, user and role changes, and refused requests. Admin only; newest first.</summary>
[ApiController]
[Route("api/security-logs")]
public class SecurityLogsController(IApplicationDbContext db, ICurrentUserService currentUser) : ControllerBase
{
    public const int MaxTake = 5000;

    public record SecurityLogDto(int Id, DateTime OccurredAtUtc, string EventType, string Outcome, string? SubjectEmail, string? Actor,
        string? IpAddress, string? Detail);

    [HttpGet]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<List<SecurityLogDto>>> GetAll([FromQuery] int take = 500, CancellationToken ct = default)
    {
        take = Math.Clamp(take, 1, MaxTake);
        return await db.SecurityLog.AsNoTracking().OrderByDescending(s => s.Id).Take(take)
            .Select(s => new SecurityLogDto(s.Id, s.OccurredAtUtc, s.EventType, s.Outcome, s.SubjectEmail, s.Actor, s.IpAddress, s.Detail))
            .ToListAsync(ct);
    }
}
