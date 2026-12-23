using MailKit;
using MailKit.Net.Smtp;
using MailKit.Security;
using MimeKit;

namespace Dims.Infrastructure.Services;

/// <summary>Sends mail over SMTP. Port 465 uses implicit TLS; anything else negotiates STARTTLS.</summary>
public sealed class SmtpEmailSender
{
    public async Task SendAsync(string host, int port, string? username, string? password, string from, IReadOnlyList<string> to,
        string subject, string body, string attachmentName, string attachmentContentType, byte[] attachment, CancellationToken ct)
    {
        var message = BuildMessage(from, to, subject, body, attachmentName, attachmentContentType, attachment);

        using var client = new SmtpClient { Timeout = 60_000 }; // milliseconds: a stalled server fails the send instead of hanging the request
        var security = port == 465 ? SecureSocketOptions.SslOnConnect : SecureSocketOptions.StartTls;
        await client.ConnectAsync(host, port, security, ct);
        if (!string.IsNullOrEmpty(username))
        {
            await client.AuthenticateAsync(username, password ?? string.Empty, ct);
        }
        await client.SendAsync(message, ct);
        await client.DisconnectAsync(true, ct);
    }

    public static MimeMessage BuildMessage(string from, IReadOnlyList<string> to, string subject, string body,
        string attachmentName, string attachmentContentType, byte[] attachment)
    {
        var message = new MimeMessage();
        message.From.Add(MailboxAddress.Parse(from));
        foreach (var address in to) message.To.Add(MailboxAddress.Parse(address));
        message.Subject = subject;

        var builder = new BodyBuilder { TextBody = body };
        // A message with no attachment (for example a sign-in code) passes an empty array.
        if (attachment.Length > 0) builder.Attachments.Add(attachmentName, attachment, ContentType.Parse(attachmentContentType));
        message.Body = builder.ToMessageBody();
        return message;
    }
}
