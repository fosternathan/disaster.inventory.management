using Dims.Domain.Enums;

namespace Dims.Application.Dtos;

public record ShipmentDto(
    int Id, int FromLocationId, string FromName, int ToLocationId, string ToName, ShipmentStatus Status, bool IsInbound,
    DateTime? ShippedAtUtc, DateTime? ReceivedAtUtc, string ImportFileName, int CaseCount, int ReceivedCaseCount, int ItemCount,
    string TrackingNumbers, DateTime CreatedAtUtc, string CreatedBy, bool CanReceive, int DisasterResponseId = 0, bool CanSend = true);

public record ShipmentCaseItemDto(int Id, int ItemId, string ItemNumber, string Description, bool IsReceived);

public record ShipmentCaseDto(
    int Id, int CaseItemId, string CaseItemNumber, string Description, string TrackingNumber, string CarrierCode,
    bool IsShipped, bool IsReceived, string ReceivingNote, List<ShipmentCaseItemDto> Items);

public record ShipmentDetailDto(ShipmentDto Shipment, List<ShipmentCaseDto> Cases);

/// <summary>A case on the shelf at the Logistics Fulfillment Center, and the Disaster Response it last belonged to.</summary>
public record WarehouseCaseDto(int Id, int LocationId, string ItemNumber, string Description, string DrNumber, int ItemCount);

/// <summary>Points a scanned tracking number at its shipment and case.</summary>
public record ShipmentCaseRefDto(int ShipmentId, int ShipmentCaseId, bool IsReceived);

/// <summary>An existing case in stock to send out. Tracking and carrier can be filled in later but are required to ship.</summary>
public record ShipCaseDto(int CaseItemId, string? TrackingNumber = null, string? CarrierCode = null);

/// <summary>A case the national center has already shipped to us (the shipper's packing list): it is created in transit.</summary>
public record ExpectedCaseDto(
    string ItemNumber, int ItemTypeId, string? TrackingNumber = null, string? CarrierCode = null, List<ExpectedItemDto>? Items = null);

public record ExpectedItemDto(string ItemNumber, int ItemTypeId, string? SerialNumber = null);

/// <summary>Start a shipment. Sending out from a DR location: list <c>Cases</c>. Receiving from the national center: list <c>ExpectedCases</c>.</summary>
public record CreateShipmentDto(int FromLocationId, int ToLocationId, List<ShipCaseDto>? Cases = null, List<ExpectedCaseDto>? ExpectedCases = null,
    DateOnly? ShipDate = null, string? ImportFileName = null);

public record CaseTrackingDto(string TrackingNumber, string CarrierCode);

/// <summary>Receive one case. Every item ticked is in the case; items not listed did not arrive and become Missing.</summary>
public record ReceiveCaseDto(List<int> ReceivedItemIds, string? Note = null);

/// <summary>What was checked into one case before it was sealed: the items in it, and any that are not and so stay behind.</summary>
public record ShipCaseContentsDto(int CaseId, List<int> ItemIds, List<int>? LeftOutIds = null);

/// <summary>Send a packed shipment: the day it actually left (today when not given) and the checked contents of each case.</summary>
public record ShipShipmentDto(DateOnly? ShipDate = null, List<ShipCaseContentsDto>? Cases = null);

/// <summary>Correct the day a shipment left.</summary>
public record ShipDateDto(DateOnly ShipDate);
