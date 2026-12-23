namespace Dims.Application.Abstractions;

/// <summary>Sends outbound application email (e.g. the Reservation Report) from a configured mailbox.</summary>
public interface IEmailSender
{
    Task SendAsync(string from, IReadOnlyList<string> to, string subject, string body,
        string attachmentName, string attachmentContentType, byte[] attachment, CancellationToken ct);
}
