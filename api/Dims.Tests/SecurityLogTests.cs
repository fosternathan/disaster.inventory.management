using Dims.Api.Controllers;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Services;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;

namespace Dims.Tests;

public class SecurityLogTests
{
    private static EmailSignInService SignIn(Dims.Infrastructure.Persistence.ApplicationDbContext db, CapturingEmailSender sender) =>
        new(db, sender, new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Email:FromAddress"] = "noreply@example.org" }).Build(),
            new RoleOverrideTests.Env("Test"), NullLogger<EmailSignInService>.Instance, new SecurityEventLog(db));

    [Fact]
    public async Task A_successful_sign_in_is_recorded_with_the_address_and_the_role()
    {
        using var db = TestDbContextFactory.Create();
        db.AppUsers.Add(new AppUser { Email = "sam@example.org", DisplayName = "Sam", Role = AppRole.FullAccess });
        await db.SaveChangesAsync();
        var sender = new CapturingEmailSender();
        var service = SignIn(db, sender);
        await service.RequestCodeAsync("sam@example.org", "10.0.0.5");
        await service.SignInWithCodeAsync("sam@example.org", sender.LastCode(), "10.0.0.5");

        var entries = db.SecurityLog.OrderBy(e => e.Id).ToList();
        Assert.Contains(entries, e => e.EventType == SecurityEvents.SignInCodeRequested && e.Outcome == SecurityEvents.OutcomeSuccess && e.SubjectEmail == "sam@example.org");
        var success = Assert.Single(entries, e => e.EventType == SecurityEvents.SignInSucceeded);
        Assert.Equal("10.0.0.5", success.IpAddress);
        Assert.Contains("FullAccess", success.Detail);
    }

    [Fact]
    public async Task A_wrong_code_and_an_unknown_address_are_both_recorded_as_failures()
    {
        using var db = TestDbContextFactory.Create();
        db.AppUsers.Add(new AppUser { Email = "sam@example.org", DisplayName = "Sam", Role = AppRole.Viewer });
        await db.SaveChangesAsync();
        var sender = new CapturingEmailSender();
        var service = SignIn(db, sender);
        await service.RequestCodeAsync("nobody@example.org");
        await service.RequestCodeAsync("sam@example.org");
        var wrong = sender.LastCode() == "000000" ? "111111" : "000000";
        await service.SignInWithCodeAsync("sam@example.org", wrong);

        Assert.Contains(db.SecurityLog, e => e.EventType == SecurityEvents.SignInCodeRequested && e.Outcome == SecurityEvents.OutcomeBlocked && e.SubjectEmail == "nobody@example.org");
        var failed = Assert.Single(db.SecurityLog.ToList(), e => e.EventType == SecurityEvents.SignInFailed);
        Assert.Contains("attempt 1 of 5", failed.Detail);
    }

    [Fact]
    public async Task Changing_a_role_is_recorded_as_a_role_change_with_before_and_after()
    {
        using var db = TestDbContextFactory.Create();
        var admin = new AppUser { Email = "boss@x.org", DisplayName = "Boss", Role = AppRole.Admin };
        var person = new AppUser { Email = "p@x.org", DisplayName = "P", Role = AppRole.Viewer };
        db.AppUsers.AddRange(admin, person);
        await db.SaveChangesAsync();

        await new UsersController(db, new TestCurrentUser(AppRole.Admin, "boss@x.org"), new SecurityEventLog(db), new Microsoft.Extensions.Configuration.ConfigurationBuilder().Build())
            .Update(person.Id, new UsersController.UpdateUserDto("P", "FullAccess", true), CancellationToken.None);

        var entry = Assert.Single(db.SecurityLog.ToList(), e => e.EventType == SecurityEvents.RoleChanged);
        Assert.Equal("boss@x.org", entry.Actor);
        Assert.Equal("p@x.org", entry.SubjectEmail);
        Assert.Contains("Viewer", entry.Detail);
        Assert.Contains("FullAccess", entry.Detail);
    }

    [Fact]
    public async Task Only_admins_can_read_the_security_log_and_they_see_newest_first()
    {
        using var db = TestDbContextFactory.Create();
        var log = new SecurityEventLog(db);
        await log.RecordAsync(SecurityEvents.SignedOut, SecurityEvents.OutcomeSuccess, "a@x.org");
        await log.RecordAsync(SecurityEvents.AccessDenied, SecurityEvents.OutcomeBlocked, null, "b@x.org", "GET /api/hotels (403)");

        await PolicyAssert.Forbids(AppRole.Viewer, typeof(SecurityLogsController), nameof(SecurityLogsController.GetAll));

        var list = Results.ValueOf(await new SecurityLogsController(db, new TestCurrentUser(AppRole.Admin)).GetAll(500));
        Assert.Equal(SecurityEvents.AccessDenied, list[0].EventType);
        Assert.Equal(2, list.Count);
    }

    [Fact]
    public async Task Long_detail_is_cut_to_the_column_size_instead_of_failing()
    {
        using var db = TestDbContextFactory.Create();
        await new SecurityEventLog(db).RecordAsync(SecurityEvents.AccessDenied, SecurityEvents.OutcomeBlocked, null, null, new string('x', 5000));

        Assert.Equal(1000, db.SecurityLog.Single().Detail!.Length);
    }
}
