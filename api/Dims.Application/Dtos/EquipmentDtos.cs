using Dims.Domain.Enums;

namespace Dims.Application.Dtos;

public record LocationDto(
    int Id, int? DisasterResponseId, string Code, string Name, string AddressLine1, string AddressLine2, string City, string State, string ZipCode,
    int? ParentLocationId, string? ParentName, bool IsSite, bool IsLogisticsCenter, DateOnly? DateOpened, DateOnly? DateClosed, string Notes, int ItemCount, string? DrNumber = null, string ContactEmail = "", List<int>? AlsoOnDrIds = null);

public record UpsertLocationDto(
    string Code, string Name, string? AddressLine1 = null, string? AddressLine2 = null, string? City = null, string? State = null, string? ZipCode = null,
    int? ParentLocationId = null, bool IsSite = true, DateOnly? DateOpened = null, DateOnly? DateClosed = null, string? Notes = null,
    bool IsNational = false, bool IsWarehouse = false, string? ContactEmail = null, List<int>? AlsoOnDrIds = null);

/// <summary>An internal vendor has no DR and every DR uses it; an external one belongs to the DR named.</summary>
public record VendorDto(int Id, int? DisasterResponseId, string? DrNumber, bool IsInternal, string Code, string CompanyName, string AddressLine1, string City, string State, string ZipCode,
    string ContactName, string Phone, string Email, bool IsActive, bool CanShipTo);

/// <summary>Null for <c>IsInternal</c> or <c>CanShipTo</c> leaves it as it is; a new vendor is then external and not shipped to.</summary>
public record UpsertVendorDto(string Code, string CompanyName, string? AddressLine1 = null, string? City = null, string? State = null, string? ZipCode = null, bool IsActive = true,
    string? ContactName = null, string? Phone = null, string? Email = null, bool? IsInternal = null, bool? CanShipTo = null);

public record ItemTypeDto(
    int Id, string Name, string Description, bool IsCase, int ItemGroupId, string ItemGroupName, string? ContainerName, string Prefix,
    bool NameRequiredForIssue, bool IsActive, List<int> ValidCaseTypeIds,
    decimal? LengthInches = null, decimal? WidthInches = null, decimal? HeightInches = null, int? Capacity = null, string DashboardColor = "", int? RestockBelow = null,
    string DefaultAccessories = "");

public record ItemTypeDashboardDto(string? Color = null, int? RestockBelow = null);

public record InventoryItemDto(
    int Id, int DisasterResponseId, string ItemNumber, string AssetNumber, string SerialNumber, string Description,
    int ItemTypeId, string ItemTypeName, bool IsCase, string Manufacturer, string ModelNumber,
    int? ParentCaseId, string? ParentCaseNumber, ItemStatus Status, int? LocationId, string? LocationName, int? VendorId, string? VendorName,
    decimal? PurchasePrice, string ReceivedVia, DateTime? DateInStockUtc, bool IsActive, int ChildCount,
    DateTime CreatedAtUtc, string CreatedBy, DateTime ModifiedAtUtc, string ModifiedBy, string? RowVersion,
    bool InWarehouse = false, bool CanModify = true, string Accessories = "", bool CanRetire = true, string MaintenanceNote = "",
    decimal? LengthInches = null, decimal? WidthInches = null, decimal? HeightInches = null, bool IsSealed = false, string SealNumber = "");

/// <summary>Create or edit an item. A new item is in stock: give a location, or a case to pack it in (it then takes the case's location).
/// <c>Accessories</c> left out gives a new item its type's default ones, and leaves an existing item's as they are; empty means none.
/// <c>CaseSize</c> is for a case: left out, a new case takes its type's size and an existing one keeps what it has.</summary>
public record UpsertInventoryItemDto(
    string ItemNumber, int ItemTypeId, string? AssetNumber = null, string? SerialNumber = null, string? Description = null,
    string? Manufacturer = null, string? ModelNumber = null, int? ParentCaseId = null, int? LocationId = null, int? VendorId = null,
    decimal? PurchasePrice = null, string? ReceivedVia = null, string? RowVersion = null, string? Accessories = null, CaseSizeDto? CaseSize = null);

public record MoveItemDto(int LocationId);

public record CountSessionDto(
    int Id, int LocationId, string LocationName, string Name, DateTime StartedAtUtc, DateTime? CompletedAtUtc,
    int ExpectedCount, int FoundCount, int NotFoundCount, int UnexpectedCount);

public record CountLineDto(int Id, int? ItemId, string? ItemNumber, string? Description, string ScannedNumber, CountOutcome Outcome);

public record CountSessionDetailDto(CountSessionDto Session, List<CountLineDto> Lines);

public record StartCountDto(int LocationId, string? Name = null);

public record ScanDto(string Number);
