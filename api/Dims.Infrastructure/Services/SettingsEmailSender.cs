using Dims.Application.Abstractions;
using Dims.Domain.Secrets;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;

namespace Dims.Infrastructure.Services;

/// <summary>
/// The app's <see cref="IEmailSender"/> for SMTP (local development). The host, port, username and password all come from
/// configuration (Key Vault in Azure), read on every send. Mail from a local run gets a "[Local]" subject prefix and mail from
/// a hosted Test deployment gets "[Test]", so neither is mistaken for live mail.
/// </summary>
public sealed class SettingsEmailSender : IEmailSender
{
    private const int DefaultSmtpPort = 587;

    private readonly SmtpEmailSender _smtp;
    private readonly IConfiguration _configuration;
    private readonly IHostEnvironment _environment;

    public SettingsEmailSender(SmtpEmailSender smtp, IConfiguration configuration, IHostEnvironment environment)
    {
        _smtp = smtp;
        _configuration = configuration;
        _environment = environment;
    }

    public async Task SendAsync(string from, IReadOnlyList<string> to, string subject, string body,
        string attachmentName, string attachmentContentType, byte[] attachment, CancellationToken ct)
    {
        var host = AppSecrets.Usable(_configuration[AppSecrets.EmailSmtpHost]);
        if (host.Length == 0) throw new InvalidOperationException("The Email SMTP host has not been set.");

        var port = DefaultSmtpPort;
        if (AppSecrets.Usable(_configuration[AppSecrets.EmailSmtpPort]) is { Length: > 0 } rawPort && !int.TryParse(rawPort, out port))
            throw new InvalidOperationException("The Email SMTP port is not a number.");

        await _smtp.SendAsync(host, port,
            AppSecrets.Usable(_configuration[AppSecrets.EmailSmtpUsername]),
            AppSecrets.Usable(_configuration[AppSecrets.EmailSmtpPassword]),
            from, to, ApplySubjectPrefix(subject, _environment.EnvironmentName, hosted: _configuration["KeyVault:Uri"] is { Length: > 0 }), body, attachmentName, attachmentContentType, attachment, ct);
    }

    /// <summary>
    /// Adds a label to the subject, unless it is already there. Mail from a local run (no Key Vault configured, whatever the
    /// environment name) gets "[Local] ". Mail from a hosted Test deployment gets "[Test] ". Hosted Production is left unchanged.
    /// </summary>
    public static string ApplySubjectPrefix(string subject, string environmentName, bool hosted)
    {
        var label = !hosted ? "Local" : environmentName == "Test" ? "Test" : null;
        if (label is null) return subject;

        var prefix = $"[{label}] ";
        return subject.StartsWith(prefix, StringComparison.Ordinal) ? subject : prefix + subject;
    }
}
