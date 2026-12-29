using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Dims.Application.Abstractions;
using Dims.Domain.Entities;
using Dims.Domain.Secrets;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace Dims.Infrastructure.Services;

/// <summary>
/// Calls the Disaster Lodging Management API from this server, never from the browser, with the shared key in the X-Api-Key header.
/// The address and the switch are settings; the key is <see cref="AppSecrets.LodgingApiKey"/> and is never shown or logged.
/// </summary>
public sealed class LodgingHotelsClient(HttpClient http, IApplicationDbContext db, IConfiguration configuration, ILogger<LodgingHotelsClient> logger) : ILodgingHotels
{
    public const string KeyHeader = "X-Api-Key";
    private const string Lodging = "Disaster Lodging Management";

    private sealed record Answer(bool DrFound, List<LodgingHotel>? Hotels);

    private string Key => AppSecrets.Usable(configuration[AppSecrets.LodgingApiKey]);

    public bool HasKey => Key.Length > 0;

    public async Task<LodgingHotelsResult> ForDrAsync(string drNumber, CancellationToken ct = default)
    {
        var (enabled, url) = await ReadAsync(db, ct);
        if (!enabled) return new(false, []);

        var (answer, problem) = await SendAsync(url, "integrations/hotels?drNumber=" + Uri.EscapeDataString(drNumber),
            response => response.Content.ReadFromJsonAsync<Answer>(ct), ct);
        if (problem is not null) return new(true, [], problem);
        if (answer is not { DrFound: true }) return new(true, [], $"{Lodging} has no Disaster Response {drNumber}.");
        return new(true, (answer.Hotels ?? []).Where(h => !string.IsNullOrWhiteSpace(h.Name)).ToList());
    }

    public async Task<string?> TestAsync(CancellationToken ct = default)
    {
        var (_, url) = await ReadAsync(db, ct);
        return (await SendAsync(url, "integrations/status", _ => Task.FromResult<object?>(null), ct)).Problem;
    }

    private async Task<(T? Value, string? Problem)> SendAsync<T>(string url, string path, Func<HttpResponseMessage, Task<T?>> read, CancellationToken ct) where T : class
    {
        if (url.Length == 0) return (null, $"The address of the {Lodging} API is not set. An Admin sets it in Settings.");
        if (!HasKey) return (null, $"The key for the {Lodging} API is not set on this server (LodgingApi--Key in Key Vault).");
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, $"{url}/{path}");
            request.Headers.TryAddWithoutValidation(KeyHeader, Key);
            using var response = await http.SendAsync(request, ct);
            if (response.IsSuccessStatusCode) return (await read(response), null);
            logger.LogWarning("The Lodging API answered {Status} to {Path}.", (int)response.StatusCode, path);
            return (null, response.StatusCode switch
            {
                HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden => $"{Lodging} refused this app's key. The same LodgingApi--Key must be set in both apps.",
                HttpStatusCode.NotFound => $"{Lodging} has no hotel lookup at that address. Check the API address, and that Lodging has been updated.",
                _ => $"{Lodging} answered with an error ({(int)response.StatusCode}).",
            });
        }
        // The caller going away is not a problem to report; a timeout (our own limit) is.
        catch (Exception ex) when (ex is HttpRequestException or JsonException or NotSupportedException || (ex is OperationCanceledException && !ct.IsCancellationRequested))
        {
            logger.LogWarning(ex, "The Lodging API could not be read at {Path}.", path);
            return (null, ex is JsonException or NotSupportedException ? $"{Lodging} sent an answer this app cannot read. Check the API address." : $"{Lodging} could not be reached.");
        }
    }

    /// <summary>The saved switch and address.</summary>
    public static async Task<(bool Enabled, string Url)> ReadAsync(IApplicationDbContext db, CancellationToken ct)
    {
        var saved = await db.AppSettings.AsNoTracking().Where(s => s.Key == AppSettingKeys.LodgingHotelsEnabled || s.Key == AppSettingKeys.LodgingApiUrl)
            .ToDictionaryAsync(s => s.Key, s => s.Value, ct);
        return (saved.GetValueOrDefault(AppSettingKeys.LodgingHotelsEnabled) == "true", saved.GetValueOrDefault(AppSettingKeys.LodgingApiUrl) ?? string.Empty);
    }

    /// <summary>
    /// Tidies an API address ("https://host" and "https://host/api/" both become "https://host/api"). The key travels to it, so it must
    /// be https, except on this computer.
    /// </summary>
    public static bool TryCleanUrl(string? text, out string url)
    {
        url = string.Empty;
        if (!Uri.TryCreate(text?.Trim(), UriKind.Absolute, out var uri)
            || !(uri.Scheme == Uri.UriSchemeHttps || (uri.Scheme == Uri.UriSchemeHttp && uri.IsLoopback))
            || uri.UserInfo.Length > 0 || uri.Query.Length > 0 || uri.Fragment.Length > 0) return false;
        var address = uri.GetLeftPart(UriPartial.Path).TrimEnd('/');
        url = address.EndsWith("/api", StringComparison.OrdinalIgnoreCase) ? address : address + "/api";
        return url.Length <= 500;
    }
}
