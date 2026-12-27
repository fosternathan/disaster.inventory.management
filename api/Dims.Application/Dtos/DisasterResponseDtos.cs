using Dims.Domain.Enums;

namespace Dims.Application.Dtos;

public record DisasterResponseDto(
    int Id, string DrNumber, string Name, DisasterResponseStatus Status, DateOnly? StartDate, DateOnly? CloseDate,
    string MailingAddress, string MailingCity, string MailingState, string MailingZip,
    string LocationAddress, string LocationAddress2, string LocationCity, string LocationState, string LocationZip, string IncomingFax,
    int UserCount, DateTime CreatedAtUtc, string CreatedBy, DateTime ModifiedAtUtc, string ModifiedBy, string? RowVersion, string Email = "", string SitRepEmails = "", bool NoRestock = false, int RestockStopDays = 0);

/// <summary>Create or edit a Disaster Response. <see cref="RowVersion"/> is the value read with the record; a stale one is refused with a 409.</summary>
public record UpsertDisasterResponseDto(
    string DrNumber, string Name, DisasterResponseStatus Status, DateOnly? StartDate, DateOnly? CloseDate,
    string? MailingAddress = null, string? MailingCity = null, string? MailingState = null, string? MailingZip = null,
    string? LocationAddress = null, string? LocationAddress2 = null, string? LocationCity = null, string? LocationState = null,
    string? LocationZip = null, string? IncomingFax = null, string? RowVersion = null, string? Email = null, string? SitRepEmails = null, bool? NoRestock = null, int? RestockStopDays = null);

/// <summary>One person on a Disaster Response: their sign-in email, whether they are the DR Lead, and what they may do on it.</summary>
public record DrMemberDto(string Email, bool IsLead, bool CanInventory, bool CanShip, bool CanReceive, bool CanIssue, string Name = "");

/// <summary>The people assigned to a Disaster Response, with their permissions.</summary>
public record DisasterResponseUsersDto(List<DrMemberDto> Members);

/// <summary>The full list of people on the DR; anyone left out is removed. A flag left out is on.</summary>
public record SetDisasterResponseUsersDto(List<SetDrMemberDto>? Members);

public record SetDrMemberDto(string Email, bool IsLead = false, bool CanInventory = true, bool CanShip = true, bool CanReceive = true, bool CanIssue = true, string? Name = null);

/// <summary>What the signed-in user may do on one Disaster Response. <see cref="CanManageUsers"/> is true for an Admin and for the DR Lead.</summary>
public record DrAccessDto(bool Inventory, bool Shipping, bool Receiving, bool Issuing, bool IsLead, bool CanManageUsers);
