using Dims.Api.Controllers;
using Dims.Application.Abstractions;
using Dims.Application.Dtos;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;

namespace Dims.Tests;

// Scenario 180 in docs/test-scenarios.md.
public class SitRepEmailTests
{
    private sealed class Sender : IEmailSender
    {
        public readonly List<(IReadOnlyList<string> To, string Subject, string Body)> Sent = [];
        public Task SendAsync(string from, IReadOnlyList<string> to, string subject, string body, string attachmentName, string attachmentContentType, byte[] attachment, CancellationToken ct)
        {
            Sent.Add((to, subject, body));
            return Task.CompletedTask;
        }
    }

    [Fact]
    public async Task Scenario_180_a_SitRep_is_sent_to_the_addresses_on_the_DR()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        var current = new TestCurrentUser(AppRole.Admin);
        var dr = await db.DisasterResponses.SingleAsync(d => d.DrNumber == SeedScenarios.TornadoDr);
        var report = await db.SitReps.FirstAsync(s => s.DisasterResponseId == dr.Id);
        var sender = new Sender();
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Email:FromAddress"] = "dims@example.org" }).Build();
        var sitreps = new SitRepsController(db, new DrAccessScope(db, current), current, sender, configuration);

        Assert.IsType<OkObjectResult>(await sitreps.Email(dr.Id, report.Id, default));
        var sent = Assert.Single(sender.Sent);
        Assert.Equal(["sitrep@example.org", "leads@example.org"], sent.To);
        Assert.Contains(report.Summary, sent.Body);

        dr.SitRepEmails = "";
        await db.SaveChangesAsync();
        Assert.Equal(400, ((ObjectResult)await sitreps.Email(dr.Id, report.Id, default)).StatusCode);

        var drs = new DisasterResponsesController(db, current, new DrAccessScope(db, current));
        var change = new UpsertDisasterResponseDto(dr.DrNumber, dr.Name, dr.Status, dr.StartDate, dr.CloseDate, SitRepEmails: "a@example.org; bad");
        Assert.Equal(400, ((ObjectResult)(await drs.Update(dr.Id, change, default)).Result!).StatusCode);
    }
}
