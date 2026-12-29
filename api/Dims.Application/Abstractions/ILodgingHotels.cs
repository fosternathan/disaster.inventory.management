namespace Dims.Application.Abstractions;

/// <summary>A hotel as the Disaster Lodging Management System knows it.</summary>
public record LodgingHotel(int Id, string Name, string? AddressLine1, string? City, string? StateCode, string? Phone);

/// <summary>What came back: the hotels, or in <paramref name="Problem"/> why there are none, in words for the user.</summary>
public record LodgingHotelsResult(bool Enabled, List<LodgingHotel> Hotels, string? Problem = null);

/// <summary>Reads a Disaster Response's hotels from the Disaster Lodging Management System, when an Admin has turned that on.</summary>
public interface ILodgingHotels
{
    /// <summary>The hotels in use on the DR with this number (such as "466-22"). Never throws for a failed call: see Problem.</summary>
    Task<LodgingHotelsResult> ForDrAsync(string drNumber, CancellationToken ct = default);

    /// <summary>Calls the saved address with the key, whether or not the setting is on. Null when Lodging accepted the call, else why not.</summary>
    Task<string?> TestAsync(CancellationToken ct = default);

    /// <summary>Whether this installation holds a key to call Lodging with.</summary>
    bool HasKey { get; }
}
