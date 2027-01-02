namespace Dims.Application.Dtos;

/// <summary>The size of one case inside, in inches. With all three left out it takes its item type's size.</summary>
public record CaseSizeDto(decimal? LengthInches = null, decimal? WidthInches = null, decimal? HeightInches = null);

public record NewBoxDto(int LocationId);

public record NewAccessoryDto(string? Name);

public record ItemTypeSizeDto(decimal? LengthInches, decimal? WidthInches, decimal? HeightInches, int? Capacity = null);

/// <summary>The case types an item type may ship in; none means any case.</summary>
public record ItemTypeCasesDto(List<int> CaseTypeIds);

/// <summary>The accessories a new item of a type starts with; empty for none.</summary>
public record ItemTypeAccessoriesDto(List<string>? Accessories);

public record CaseContentDto(int Id, string ItemNumber, string Description, string SerialNumber, string AssetNumber, string Status, string MaintenanceNote,
    bool IsCase = false, bool? SizeFits = null, string TypeName = "", bool Loose = false);

/// <summary>A case and what is recorded as being in it.</summary>
public record CaseDto(int Id, string ItemNumber, string Description, string SerialNumber, string Status, int? LocationId, string LocationName,
    bool AtLogisticsCenter, bool IsSealed, string DrNumber, List<CaseContentDto> Items,
    int? ParentCaseId = null, string? ParentCaseNumber = null, bool IsBox = false, int? Capacity = null, int SpareCases = 0,
    decimal? LengthInches = null, decimal? WidthInches = null, decimal? HeightInches = null, bool CanResize = true, string SealNumber = "");

/// <summary>One seal a case has had. <c>SealedAtUtc</c> is null for a case already sealed when the history began.</summary>
public record CaseSealDto(string Number, DateTime? SealedAtUtc, string SealedBy, DateTime? BrokenAtUtc, string BrokenBy);

/// <summary>
/// What was found in a case. <c>ItemIds</c> is everything now in it: others are taken out, and any listed that were not in it are
/// put in. <c>Sealed</c> closes the case again for shipping; otherwise it is left open. With <c>UnfoundAreMissing</c> (opening a
/// case that arrived) what is not found is Missing; without it (packing) it stays in stock. Maintenance notes are replaced for the
/// items listed. With `Unpack` (opening) the items listed are then taken out of the case and stay in stock on the same shelf.
/// <c>SealNumber</c> (with <c>Sealed</c>) says a new seal was put on, empty when it has no number to record; left out, a case that is
/// still sealed and holds the same things keeps the seal it has.
/// </summary>
public record SetCaseContentsDto(List<int> ItemIds, bool Sealed, bool UnfoundAreMissing = false, Dictionary<int, string>? Maintenance = null,
    bool Unpack = false, string? SealNumber = null);
