namespace Dims.Application.Dtos;

public record GapValueDto(string Code, string Name);

public record GapCombinationDto(string Group, string? Activity, string? Position);

/// <summary>The Group, Activity and Position of the person receiving equipment: the values and which go together.</summary>
public record GapDto(List<GapValueDto> Groups, List<GapValueDto> Activities, List<GapValueDto> Positions, List<GapCombinationDto> Combinations);

/// <summary>A person equipment can be issued to.</summary>
public record StaffDto(int Id, string FirstName, string LastName, string MemberNumber, string Email, string Phone,
    string GroupCode = "", string PositionCode = "");

/// <summary>Adds a person while issuing. The rest of their record arrives with the staffing screens.</summary>
public record CreateStaffDto(string FirstName, string LastName, string? MemberNumber = null, string? Email = null, string? Phone = null,
    string? GroupCode = null, string? PositionCode = null);

/// <summary>One item issued to a person or a function, and its return once it has come back.</summary>
public record IssueDto(
    int Id, int ItemId, string ItemNumber, string Description, string ItemType, string SerialNumber,
    int? StaffId, string StaffName, string MemberNumber, int LocationId, string LocationName, string ActivityCode,
    DateTime IssuedAtUtc, string IssuedBy, DateTime? ReturnedAtUtc, string ReturnedBy, string Accessories, string Comments,
    string GroupCode = "", string PositionCode = "", string AssetNumber = "", string StaffEmail = "");

/// <summary>
/// Issue items (a case brings its contents). <c>StaffId</c> is required when any of the items' types needs a name.
/// <c>RequestId</c> makes a replay from the offline queue harmless.
/// </summary>
public record IssueItemsDto(
    List<int> ItemIds, int LocationId, string GroupCode, string? ActivityCode = null, string? PositionCode = null, int? StaffId = null, string? Accessories = null, string? Comments = null,
    Guid? RequestId = null, Dictionary<int, List<string>>? ItemAccessories = null);

/// <summary>Take issued items back into stock at a location.</summary>
public record ReturnItemsDto(List<int> IssueIds, int LocationId, string? Comments = null);

/// <summary>Where the issue document was sent.</summary>
public record DocumentEmailedDto(string SentTo);
