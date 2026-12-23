using Dims.Api.Auth;
using Microsoft.AspNetCore.Authorization;
using Dims.Application.Abstractions;
using Dims.Application.Dtos;
using Dims.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

/// <summary>Admin-only view of the audit log (field-level change history).</summary>
[ApiController]
[Route("api/audit-logs")]
public class AuditLogsController : ControllerBase
{
    public const int DefaultTake = 1000;
    public const int MaxTake = 5000;

    private readonly IApplicationDbContext _db;
    private readonly ICurrentUserService _currentUser;

    public AuditLogsController(IApplicationDbContext db, ICurrentUserService currentUser)
    {
        _db = db;
        _currentUser = currentUser;
    }

    /// <summary>Newest entries first. <paramref name="take"/> is clamped to 1..<see cref="MaxTake"/>.</summary>
    [HttpGet]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<List<AuditLogEntryDto>>> Get(
        [FromQuery] int take = DefaultTake, [FromQuery] DateTime? sinceUtc = null, CancellationToken ct = default)
    {
        var query = _db.AuditLog.AsNoTracking().AsQueryable();
        if (sinceUtc is not null) query = query.Where(a => a.ChangedAtUtc >= sinceUtc);

        var items = await query
            .OrderByDescending(a => a.ChangedAtUtc).ThenByDescending(a => a.Id)
            .Take(Math.Clamp(take, 1, MaxTake))
            .ToListAsync(ct);

        return items.Select(a => new AuditLogEntryDto(
            a.Id, a.EntityName, a.EntityId, a.FieldName, a.OldValue, a.NewValue, a.ChangeType, a.ChangedBy, a.ChangedAtUtc)).ToList();
    }
}
