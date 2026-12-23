using Dims.Domain.Secrets;
using Microsoft.Extensions.Configuration;
using Dims.Api.Controllers;
using Dims.Application.Dtos;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using static Dims.Tests.Results;

namespace Dims.Tests;

public class EmailSettingsTests
{
    private static Task Send(IConfiguration config, string environment = "Production") =>
    new SettingsEmailSender(new SmtpEmailSender(), config, new RoleOverrideTests.Env(environment))
        .SendAsync("from@example.org", ["to@example.org"], "Subj", "Body", "r.pdf", "application/pdf", [1, 2, 3], default);

    [Fact]
    public void Hosted_test_mail_gets_test_prefix_once()
    {
        Assert.Equal("[Test] Subj", SettingsEmailSender.ApplySubjectPrefix("Subj", "Test", hosted: true));
        Assert.Equal("[Test] Subj", SettingsEmailSender.ApplySubjectPrefix("[Test] Subj", "Test", hosted: true));
    }

    [Fact]
    public void Local_run_mail_gets_local_prefix_even_when_environment_is_test()
    {
        Assert.Equal("[Local] Subj", SettingsEmailSender.ApplySubjectPrefix("Subj", "Test", hosted: false));
        Assert.Equal("[Local] Subj", SettingsEmailSender.ApplySubjectPrefix("Subj", "Development", hosted: false));
        Assert.Equal("[Local] Subj", SettingsEmailSender.ApplySubjectPrefix("[Local] Subj", "Development", hosted: false));
    }

    [Fact]
    public void Hosted_production_mail_is_left_alone()
    {
        Assert.Equal("Subj", SettingsEmailSender.ApplySubjectPrefix("Subj", "Production", hosted: true));
    }

    [Fact]
    public async Task Missing_smtp_host_is_reported()
    {
        var ex = await Assert.ThrowsAsync<InvalidOperationException>(() => Send(TestConfiguration.Of()));

        Assert.Equal("The Email SMTP host has not been set.", ex.Message);
    }

    [Fact]
    public async Task Non_numeric_smtp_port_is_reported()
    {
        var config = TestConfiguration.Of((AppSecrets.EmailSmtpHost, "smtp.example.com"), (AppSecrets.EmailSmtpPort, "abc"));

        var ex = await Assert.ThrowsAsync<InvalidOperationException>(() => Send(config));

        Assert.Equal("The Email SMTP port is not a number.", ex.Message);
    }

    [Fact]
    public void Smtp_message_has_recipients_subject_and_the_attachment()
    {
        var message = SmtpEmailSender.BuildMessage("from@example.org", ["a@example.org", "b@example.org"], "Subj", "Body", "r.pdf", "application/pdf", [1, 2, 3]);

        Assert.Equal("from@example.org", message.From.Mailboxes.Single().Address);
        Assert.Equal(["a@example.org", "b@example.org"], message.To.Mailboxes.Select(m => m.Address));
        Assert.Equal("Subj", message.Subject);
        Assert.Equal("Body", message.TextBody);
        var attachment = Assert.IsAssignableFrom<MimeKit.MimePart>(Assert.Single(message.Attachments));
        Assert.Equal("r.pdf", attachment.FileName);
    }
}
