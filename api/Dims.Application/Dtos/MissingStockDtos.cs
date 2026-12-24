namespace Dims.Application.Dtos;

public record MissingItemDto(int Id, string ItemNumber, string Description, string SerialNumber, string ItemTypeName, int DisasterResponseId, string DrNumber, DateTime MissingSinceUtc);

/// <summary>A place a missing item can turn out to be: a location of any open DR, or a national one (no DR).</summary>
public record FoundPlaceDto(int Id, string Code, string Name, string DrNumber);

public record FoundItemDto(int LocationId);

public record ConfirmationDto(int Id, int ItemId, string ItemNumber, string Description, string ItemTypeName, string LocationName, DateTime AddedAtUtc, string AddedBy);

public record ConfirmItemDto(bool Present);
