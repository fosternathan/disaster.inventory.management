using Dims.Infrastructure.Services;
using System.Text.RegularExpressions;
using Dims.Application.Abstractions;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;

namespace Dims.Tests;

/// <summary>Captures what would have been emailed instead of sending it.</summary>
internal sealed class CapturingEmailSender : IEmailSender
{
    public List<(string To, string Subject, string Body)> Sent { get; } = [];
    public bool Fail { get; set; }

    public Task SendAsync(string from, IReadOnlyList<string> to, string subject, string body,
        string attachmentName, string attachmentContentType, byte[] attachment, CancellationToken ct)
    {
        if (Fail) throw new InvalidOperationException("SMTP is down");
        Sent.Add((string.Join(",", to), subject, body));
        return Task.CompletedTask;
    }

    /// <summary>The six-digit code in the last email sent.</summary>
    public string LastCode() => Regex.Match(Sent[^1].Body, @"\b(\d{6})\b").Groups[1].Value;
}

public class EmailSignInTests
{
    private static EmailSignInService Service(Dims.Infrastructure.Persistence.ApplicationDbContext db, CapturingEmailSender sender) =>
        new(db, sender, new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Email:FromAddress"] = "noreply@example.org" }).Build(), new BootstrapTestEnv("Test"), NullLogger<EmailSignInService>.Instance, new SecurityEventLog(db));

    private sealed class BootstrapTestEnv(string name) : Microsoft.Extensions.Hosting.IHostEnvironment
    {
        public string EnvironmentName { get; set; } = name;
        public string ApplicationName { get; set; } = "t";
        public string ContentRootPath { get; set; } = "";
        public Microsoft.Extensions.FileProviders.IFileProvider ContentRootFileProvider { get; set; } = null!;
    }

    private static async Task<Dims.Infrastructure.Persistence.ApplicationDbContext> DbWithUser(AppRole role = AppRole.FullAccess, bool active = true)
    {
        var db = TestDbContextFactory.Create();
        db.AppUsers.Add(new AppUser { Email = "sam@example.org", DisplayName = "Sam", Role = role, IsActive = active });
        await db.SaveChangesAsync();
        return db;
    }

    [Fact]
    public async Task A_code_is_emailed_and_signs_the_user_in_once()
    {
        using var db = await DbWithUser();
        var sender = new CapturingEmailSender();
        var service = Service(db, sender);

        await service.RequestCodeAsync("  SAM@example.org ");
        Assert.Single(sender.Sent);
        Assert.Equal("sam@example.org", sender.Sent[0].To);

        var code = sender.LastCode();
        var result = await service.SignInWithCodeAsync("sam@example.org", code);
        Assert.NotNull(result);
        Assert.StartsWith(EmailSignInService.TokenPrefix, result!.Token);
        Assert.Equal(AppRole.FullAccess, result.User.Role);

        // Single use: the same code cannot sign in again.
        Assert.Null(await service.SignInWithCodeAsync("sam@example.org", code));
    }

    [Fact]
    public async Task Only_a_hash_of_the_code_and_the_token_is_stored()
    {
        using var db = await DbWithUser();
        var sender = new CapturingEmailSender();
        var service = Service(db, sender);
        await service.RequestCodeAsync("sam@example.org");
        var code = sender.LastCode();
        var result = await service.SignInWithCodeAsync("sam@example.org", code);

        var stored = db.UserSessions.Single();
        Assert.Equal(EmailSignInService.HashToken(result!.Token), stored.TokenHash);
        Assert.DoesNotContain(result.Token, stored.TokenHash);
        Assert.DoesNotContain(code, db.EmailSignInCodes.Single().CodeHash);
    }

    [Fact]
    public async Task Unknown_and_inactive_addresses_get_no_email()
    {
        using var db = await DbWithUser(active: false);
        var sender = new CapturingEmailSender();
        var service = Service(db, sender);

        await service.RequestCodeAsync("sam@example.org");
        await service.RequestCodeAsync("nobody@example.org");
        Assert.Empty(sender.Sent);
    }

    [Fact]
    public async Task A_wrong_code_is_refused_and_locks_after_the_allowed_attempts()
    {
        using var db = await DbWithUser();
        var sender = new CapturingEmailSender();
        var service = Service(db, sender);
        await service.RequestCodeAsync("sam@example.org");
        var code = sender.LastCode();
        var wrong = code == "000000" ? "111111" : "000000";

        for (var i = 0; i < EmailSignInService.MaxAttempts; i++)
            Assert.Null(await service.SignInWithCodeAsync("sam@example.org", wrong));

        // Out of attempts: even the right code no longer works.
        Assert.Null(await service.SignInWithCodeAsync("sam@example.org", code));
    }

    [Fact]
    public async Task An_expired_code_is_refused()
    {
        using var db = await DbWithUser();
        var sender = new CapturingEmailSender();
        var service = Service(db, sender);
        await service.RequestCodeAsync("sam@example.org");
        var code = sender.LastCode();

        var row = db.EmailSignInCodes.Single();
        row.ExpiresAtUtc = DateTime.UtcNow.AddMinutes(-1);
        await db.SaveChangesAsync();

        Assert.Null(await service.SignInWithCodeAsync("sam@example.org", code));
    }

    [Fact]
    public async Task Requests_are_throttled_so_a_second_code_inside_the_cooldown_is_not_sent()
    {
        using var db = await DbWithUser();
        var sender = new CapturingEmailSender();
        var service = Service(db, sender);

        await service.RequestCodeAsync("sam@example.org");
        await service.RequestCodeAsync("sam@example.org");
        Assert.Single(sender.Sent);
    }

    [Theory]
    [InlineData("12345")]
    [InlineData("1234567")]
    [InlineData("abcdef")]
    [InlineData("")]
    public async Task Malformed_codes_are_refused_without_a_lookup(string code)
    {
        using var db = await DbWithUser();
        var sender = new CapturingEmailSender();
        var service = Service(db, sender);
        await service.RequestCodeAsync("sam@example.org");

        Assert.Null(await service.SignInWithCodeAsync("sam@example.org", code));
    }

    [Fact]
    public async Task Signing_out_revokes_the_session()
    {
        using var db = await DbWithUser();
        var sender = new CapturingEmailSender();
        var service = Service(db, sender);
        await service.RequestCodeAsync("sam@example.org");
        var result = await service.SignInWithCodeAsync("sam@example.org", sender.LastCode());

        await service.SignOutAsync(result!.Token);

        Assert.NotNull(db.UserSessions.Single().RevokedAtUtc);
    }

    [Theory]
    [InlineData(false, 8)]
    [InlineData(true, 30 * 24)]
    public async Task Keep_me_signed_in_decides_how_long_the_session_lasts(bool rememberMe, int hours)
    {
        using var db = await DbWithUser();
        var sender = new CapturingEmailSender();
        var service = Service(db, sender);
        await service.RequestCodeAsync("sam@example.org");

        var controller = new Dims.Api.Controllers.AuthController(service);
        var response = await controller.SignInWithCode(new("sam@example.org", sender.LastCode(), rememberMe), CancellationToken.None);

        var stored = db.UserSessions.Single();
        Assert.Equal(TimeSpan.FromHours(hours), stored.ExpiresAtUtc - stored.CreatedAtUtc);
        Assert.Equal(stored.ExpiresAtUtc, response.Value!.ExpiresAtUtc);
    }

    [Fact]
    public async Task Signing_out_ends_a_session_that_was_kept_for_30_days()
    {
        using var db = await DbWithUser();
        var sender = new CapturingEmailSender();
        var service = Service(db, sender);
        await service.RequestCodeAsync("sam@example.org");
        var result = await service.SignInWithCodeAsync("sam@example.org", sender.LastCode(), rememberMe: true);

        await service.SignOutAsync(result!.Token);

        Assert.NotNull(db.UserSessions.Single().RevokedAtUtc);
    }

    [Fact]
    public async Task An_invitation_is_sent_to_the_new_user_and_a_failed_send_reports_false()
    {
        using var db = await DbWithUser();
        var sender = new CapturingEmailSender();
        var service = Service(db, sender);
        var user = db.AppUsers.Single();

        Assert.True(await service.SendInvitationAsync(user));
        Assert.Contains("FullAccess", sender.Sent[^1].Body);

        sender.Fail = true;
        Assert.False(await service.SendInvitationAsync(user));
    }
}
