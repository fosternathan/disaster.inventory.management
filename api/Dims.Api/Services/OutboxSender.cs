using Dims.Application.Abstractions;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Services;

/// <summary>Sends the queued emails. A failed send is tried again a few times and then left, so one bad address cannot block the rest.</summary>
public sealed class OutboxSender(IServiceScopeFactory scopes, ILogger<OutboxSender> logger) : BackgroundService
{
    public const int MaxAttempts = 5;
    private static readonly TimeSpan Interval = TimeSpan.FromSeconds(30);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(Interval);
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                var services = scope.ServiceProvider;
                var db = services.GetRequiredService<ApplicationDbContext>();
                var from = await EmailFrom.AddressAsync(db.AppSettings, services.GetRequiredService<IConfiguration>(), stoppingToken);
                await SendPendingAsync(db, services.GetRequiredService<IEmailSender>(), from, logger, stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogError(ex, "Sending queued emails failed.");
            }
        }
    }

    public static async Task SendPendingAsync(ApplicationDbContext db, IEmailSender sender, string from, ILogger logger, CancellationToken ct)
    {
        var waiting = await db.Outbox.Where(e => e.SentAtUtc == null && e.Attempts < MaxAttempts).OrderBy(e => e.Id).Take(20).ToListAsync(ct);
        foreach (var email in waiting)
        {
            email.Attempts++;
            try
            {
                await sender.SendAsync(from, [email.To], email.Subject, email.Body, string.Empty, "text/plain", [], ct);
                email.SentAtUtc = DateTime.UtcNow;
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogWarning(ex, "Queued email {EmailId} was not sent (attempt {Attempt}).", email.Id, email.Attempts);
            }
            await db.SaveChangesAsync(ct);
        }
    }
}
