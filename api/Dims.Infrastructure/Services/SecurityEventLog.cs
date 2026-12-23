using Dims.Application.Abstractions;
using Dims.Domain.Entities;
using Dims.Infrastructure.Persistence;

namespace Dims.Infrastructure.Services;

/// <summary>
/// Writes security events to the security log. Each call saves its own entry, so a refused sign-in is recorded even though the
/// request itself does not change any other data. Long text is cut to the column sizes rather than failing the request.
/// </summary>
public sealed class SecurityEventLog(IApplicationDbContext db)
{
    public async Task RecordAsync(string eventType, string outcome, string? subjectEmail = null, string? actor = null,
        string? detail = null, string? ipAddress = null, CancellationToken ct = default)
    {
        db.SecurityLog.Add(new SecurityLogEntry
        {
            OccurredAtUtc = DateTime.UtcNow,
            EventType = Cut(eventType, 50)!,
            Outcome = Cut(outcome, 20)!,
            SubjectEmail = Cut(subjectEmail, 320),
            Actor = Cut(actor, 320),
            IpAddress = Cut(ipAddress, 45),
            Detail = Cut(detail, 1000),
        });
        await db.SaveChangesAsync(ct);
    }

    private static string? Cut(string? value, int max) =>
        string.IsNullOrEmpty(value) ? value : value.Length <= max ? value : value[..max];
}
