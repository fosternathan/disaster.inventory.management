namespace Dims.Application.Dtos;

/// <summary>One item sent back to its vendor.</summary>
public record VendorReturnDto(
    int Id, int ItemId, string ItemNumber, string Description, string ItemType, string SerialNumber, int VendorId, string VendorName,
    DateTime ReturnedAtUtc, string MethodCode, string TrackingNumber, string Reason, string CaseNumber);

public record ReturnMethodDto(string Code, string Name);

/// <summary>An item or case on the shelf that could go back. <c>Blocker</c> says why it cannot yet; empty when it can.</summary>
public record ReturnableDto(int Id, string ItemNumber, string Description, string SerialNumber, int? VendorId, bool IsCase, int ContentCount, string Blocker);

/// <summary>The choices for a return, here so a DR user can make one without access to the lookup lists.</summary>
public record VendorReturnOptionsDto(List<ReturnMethodDto> Methods, List<ReturnableDto> Items);

/// <summary>One thing being returned; a case takes its contents. Each case has its own tracking number.</summary>
public record ReturnLineDto(int ItemId, string? TrackingNumber = null);

public record CreateVendorReturnDto(int VendorId, string MethodCode, List<ReturnLineDto> Lines, DateOnly? ShipDate = null, string? Reason = null);

public record SetReturnTrackingDto(string? TrackingNumber);
