using Dims.Application.Dtos;
using Dims.Domain.Entities;

namespace Dims.Application.Mapping;

public static class EntityMappingExtensions
{
    /// <summary>The row version as the base64 text the browser sends back with its edit (null when the row has none yet).</summary>
    public static string? RowVersionOf(byte[]? rowVersion) => rowVersion is { Length: > 0 } ? Convert.ToBase64String(rowVersion) : null;

    public static DisasterResponseDto ToDto(this DisasterResponse d) => new(
        d.Id, d.DrNumber, d.Name, d.Status, d.StartDate, d.CloseDate,
        d.MailingAddress, d.MailingCity, d.MailingState, d.MailingZip,
        d.LocationAddress, d.LocationAddress2, d.LocationCity, d.LocationState, d.LocationZip, d.IncomingFax,
        d.Users.Count, d.CreatedAtUtc, d.CreatedBy, d.ModifiedAtUtc, d.ModifiedBy, RowVersionOf(d.RowVersion), d.Email, d.SitRepEmails, d.NoRestock, d.RestockStopDays);
}
