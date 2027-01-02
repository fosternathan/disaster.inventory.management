using Dims.Domain.Common;
using Dims.Domain.Enums;

namespace Dims.Domain.Entities;

// The equipment model. Catalog tables (ItemGroup, Container, ItemType) are shared by every Disaster Response. Everything else belongs to
// one Disaster Response (DisasterResponseId): the API scopes every query to the DRs the user may work with (IDrAccessScope).

/// <summary>A family of item types shown together on the dashboard and SitRep (Cell Phones, Laptops, Radios...). Legacy: `Group`/ItemGroups.</summary>
public class ItemGroup : AuditableEntity
{
    public string Name { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public bool IsActive { get; set; } = true;
    /// <summary>The Home dashboard has a tile for this kind of equipment on every Disaster Response.</summary>
    public bool ShowOnDashboard { get; set; }
    /// <summary>The SitReps screen has a tile for this kind of equipment.</summary>
    public bool ShowOnSitrep { get; set; }
    /// <summary>The colors its tile turns as stock runs down. The same for every Disaster Response. At or above all of them, stock is ample. At most two; with none, only an empty shelf is low.</summary>
    public List<ItemGroupStockLevel> StockLevels { get; set; } = [];
}

/// <summary>With fewer than <see cref="Below"/> in stock, an item group's tile has this color. The lowest level that applies wins.</summary>
public class ItemGroupStockLevel
{
    public int Id { get; set; }
    public int ItemGroupId { get; set; }
    public ItemGroup? ItemGroup { get; set; }
    public int Below { get; set; }
    /// <summary>#rrggbb</summary>
    public string Color { get; set; } = string.Empty;
}

/// <summary>A shipping case container (Pelican 1520, Hardigg...), with its size in inches.</summary>
public class Container : AuditableEntity
{
    public string Name { get; set; } = string.Empty;
    public double? Length { get; set; }
    public double? Width { get; set; }
    public double? Depth { get; set; }
    public bool IsActive { get; set; } = true;
}

/// <summary>Something with a size in inches; for a case or a case type, the space inside.</summary>
public interface ISized
{
    decimal? LengthInches { get; }
    decimal? WidthInches { get; }
    decimal? HeightInches { get; }
}

/// <summary>What an item is (a Samsung Galaxy phone, an AT&amp;T smartphone kit). A case type holds other items.</summary>
public class ItemType : AuditableEntity, ISized
{
    public string Name { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    /// <summary>True for a case type: an item of this type can hold other items (its children).</summary>
    public bool IsCase { get; set; }
    public int ItemGroupId { get; set; }
    public ItemGroup? ItemGroup { get; set; }
    public int? ContainerId { get; set; }
    public Container? Container { get; set; }
    /// <summary>Prefix of the item numbers generated for this type (for example AUB for ANT-AUB).</summary>
    public string Prefix { get; set; } = string.Empty;
    public bool NameRequiredForIssue { get; set; }
    /// <summary>Legacy `Type.Orphanable`: an item of this type leaves its case when it is issued (phones, hotspots, laptops). Others stay packed.</summary>
    public bool Orphanable { get; set; }
    public double? Weight { get; set; }
    public bool IsActive { get; set; } = true;
    /// <summary>The case types an item of this type may be packed in. Empty: any case.</summary>
    public List<ItemTypeValidCase> ValidCases { get; set; } = [];
    /// <summary>An admin has set this type's valid cases, so the catalog's defaults are no longer added to it.</summary>
    public bool ValidCasesCustomized { get; set; }

    /// <summary>Size in inches, the inside for a case type. Suggests what fits, and each new case of the type starts with it.</summary>
    public decimal? LengthInches { get; set; }
    public decimal? WidthInches { get; set; }
    public decimal? HeightInches { get; set; }

    /// <summary>For a case type, how many items it holds when full. Null: not known, so packing fewer is never questioned.</summary>
    public int? Capacity { get; set; }

    /// <summary>The color this type is shown in on the Home dashboard (#rrggbb); empty when it has none.</summary>
    public string DashboardColor { get; set; } = string.Empty;
    /// <summary>A DR with fewer than this many in stock is flagged to restock. Null: never flagged.</summary>
    public int? RestockBelow { get; set; }

    /// <summary>What usually goes with an item of this type (charger, mouse...), comma separated. A new item starts with these and can then differ.</summary>
    public string DefaultAccessories { get; set; } = string.Empty;
}

/// <summary>An item type may be packed in this case type.</summary>
public class ItemTypeValidCase
{
    public int Id { get; set; }
    public int ItemTypeId { get; set; }
    public ItemType? ItemType { get; set; }
    public int CaseItemTypeId { get; set; }
    public ItemType? CaseItemType { get; set; }
}

/// <summary>A place equipment is kept: a DR's headquarters, a shelter, a kitchen, or the national logistics fulfillment center (no DR).</summary>
public class Location : AuditableEntity
{
    /// <summary>Other Disaster Responses that may use a DR's own location.</summary>
    public ICollection<DrOutsidePlace> AlsoOn { get; set; } = [];
    /// <summary>The Disaster Response this location belongs to; null for a national location such as the Logistics Fulfillment Center.</summary>
    public int? DisasterResponseId { get; set; }
    public DisasterResponse? DisasterResponse { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string AddressLine1 { get; set; } = string.Empty;
    public string AddressLine2 { get; set; } = string.Empty;
    public string City { get; set; } = string.Empty;
    public string State { get; set; } = string.Empty;
    public string ZipCode { get; set; } = string.Empty;
    public int? ParentLocationId { get; set; }
    public Location? ParentLocation { get; set; }
    /// <summary>A site (a place staff work from) as opposed to a storage spot inside one.</summary>
    public bool IsSite { get; set; }
    /// <summary>The national Logistics Fulfillment Center, which ships to and receives from every DR.</summary>
    public bool IsLogisticsCenter { get; set; }
    /// <summary>Where the Logistics Fulfillment Center is emailed about missing stock. Only used on a warehouse.</summary>
    public string ContactEmail { get; set; } = string.Empty;
    /// <summary>Who to reach at an outside place, such as a vendor.</summary>
    public string ContactName { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public DateOnly? DateOpened { get; set; }
    public DateOnly? DateClosed { get; set; }
    public string Notes { get; set; } = string.Empty;
}

/// <summary>
/// Who equipment is bought from, and where it can be sent back: a company, a chapter, or anywhere else outside the Disaster Responses.
/// An internal vendor is on no DR and every DR uses it; an external one belongs to the DR that added it, and no other DR sees it.
/// </summary>
public class Vendor : AuditableEntity
{
    /// <summary>Null for an internal vendor; the one DR it is for when it is external.</summary>
    public int? DisasterResponseId { get; set; }
    public DisasterResponse? DisasterResponse { get; set; }
    public string Code { get; set; } = string.Empty;
    public string CompanyName { get; set; } = string.Empty;
    public string AddressLine1 { get; set; } = string.Empty;
    public string City { get; set; } = string.Empty;
    public string State { get; set; } = string.Empty;
    public string ZipCode { get; set; } = string.Empty;
    public string ContactName { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string ContactEmail { get; set; } = string.Empty;
    public bool IsActive { get; set; } = true;
    /// <summary>Equipment can be shipped to it.</summary>
    public bool CanShipTo { get; set; }
    /// <summary>
    /// The place that shipments and the equipment sent there are recorded against, made the first time it can be shipped to and kept
    /// after that, so the history still says where things went. Its name and address follow the vendor's.
    /// </summary>
    public int? LocationId { get; set; }
    public Location? Location { get; set; }
}

/// <summary>A person equipment is issued to. Legacy: `Personnel`.</summary>
public class Staff : AuditableEntity
{
    public int DisasterResponseId { get; set; }
    public DisasterResponse? DisasterResponse { get; set; }
    public string FirstName { get; set; } = string.Empty;
    public string LastName { get; set; } = string.Empty;
    /// <summary>The organization member number (legacy `DSHR Number`), used to find a person when equipment comes back.</summary>
    public string MemberNumber { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    /// <summary>Lookup codes: StaffPosition, PersonnelClass, StaffingCategory, FunctionalGroup.</summary>
    public string PositionCode { get; set; } = string.Empty;
    public string PersonnelClassCode { get; set; } = string.Empty;
    public string StaffingCategoryCode { get; set; } = string.Empty;
    public string FunctionalGroupCode { get; set; } = string.Empty;
    public DateOnly? ArrivedOn { get; set; }
    public DateOnly? DepartedOn { get; set; }
    /// <summary>The Activity part of their GAP (group, activity, position) assignment.</summary>
    public string ActivityCode { get; set; } = string.Empty;
    /// <summary>Where they are lodged and what they drive. No foreign key: deleting a hotel or vehicle clears these.</summary>
    public int? HotelId { get; set; }
    public int? VehicleId { get; set; }
    public bool IsActive { get; set; } = true;
}

/// <summary>
/// One seal that was put on a case, and when it was broken or replaced. Written when an item is saved (ApplicationDbContext), so
/// every way of sealing or opening a case is in it.
/// </summary>
public class CaseSeal
{
    public int Id { get; set; }
    public int CaseId { get; set; }
    public InventoryItem? Case { get; set; }
    /// <summary>What is printed on the seal; empty when nobody recorded it.</summary>
    public string Number { get; set; } = string.Empty;
    /// <summary>Null for a case that was already sealed when this history began.</summary>
    public DateTime? SealedAtUtc { get; set; }
    public string SealedBy { get; set; } = string.Empty;
    public DateTime? BrokenAtUtc { get; set; }
    public string BrokenBy { get; set; } = string.Empty;
}

/// <summary>One physical thing: a phone, a laptop, or a case holding other things. Legacy: `Inventory`.</summary>
public class InventoryItem : AuditableEntity, ISized
{
    /// <summary>
    /// Handed back to Logistics Fulfillment (national) control, still issued or on the warehouse shelf: it is no longer part of the
    /// DR's inventory. Cleared when it ships to a DR again.
    /// </summary>
    public bool NationalControl { get; set; }

    /// <summary>A case only: its seal has not been broken since it was packed, so its contents have not been looked at.</summary>
    public bool IsSealed { get; set; }
    /// <summary>The number on the seal it has now; empty when it has none, or nobody recorded it. Every seal it has had is a <see cref="CaseSeal"/>.</summary>
    public string SealNumber { get; set; } = string.Empty;
    /// <summary>Not stored: a seal was put on since this was read, so saving records it even when the case was sealed before.</summary>
    public bool NewSeal { get; private set; }

    public void PutSeal(string number) => (IsSealed, SealNumber, NewSeal) = (true, number, true);
    public void SealRecorded() => NewSeal = false;

    /// <summary>A case only: its own size inside, in inches. Starts as its item type's and can then differ from it.</summary>
    public decimal? LengthInches { get; set; }
    public decimal? WidthInches { get; set; }
    public decimal? HeightInches { get; set; }
    /// <summary>What is wrong with it and needs maintenance; empty when nothing is.</summary>
    public string MaintenanceNote { get; set; } = string.Empty;
    public byte[] RowVersion { get; set; } = [];
    public int DisasterResponseId { get; set; }
    public DisasterResponse? DisasterResponse { get; set; }
    /// <summary>What staff and barcodes call it. Unique within the Disaster Response.</summary>
    public string ItemNumber { get; set; } = string.Empty;
    public string AssetNumber { get; set; } = string.Empty;
    public string SerialNumber { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public int ItemTypeId { get; set; }
    public ItemType? ItemType { get; set; }
    public string Manufacturer { get; set; } = string.Empty;
    public string ModelNumber { get; set; } = string.Empty;
    /// <summary>The case this item is packed in; null for a loose item or a case itself.</summary>
    public int? ParentCaseId { get; set; }
    public InventoryItem? ParentCase { get; set; }
    public ItemStatus Status { get; set; } = ItemStatus.InStock;
    /// <summary>Where the item is now; null while in transit or returned to the vendor.</summary>
    public int? LocationId { get; set; }
    public Location? Location { get; set; }
    public int? VendorId { get; set; }
    public Vendor? Vendor { get; set; }
    public decimal? PurchasePrice { get; set; }
    public string ReceivedVia { get; set; } = string.Empty;
    public DateTime? DateInStockUtc { get; set; }
    /// <summary>What goes with this item (charger, mouse, case...), comma separated. Offered as ticks when it is issued.</summary>
    public string Accessories { get; set; } = string.Empty;
    public bool IsActive { get; set; } = true;

    /// <summary>Gives a case the size of its item type; anything else has no size of its own.</summary>
    public void TakeSizeFrom(ItemType type) =>
        (LengthInches, WidthInches, HeightInches) = type.IsCase ? (type.LengthInches, type.WidthInches, type.HeightInches) : (null, null, null);
}

/// <summary>A movement of cases from one location to another (LFC to a DR, DR back to the LFC, or one DR to another).</summary>
public class Shipment : AuditableEntity
{
    public int DisasterResponseId { get; set; }
    public DisasterResponse? DisasterResponse { get; set; }
    public int FromLocationId { get; set; }
    public Location? FromLocation { get; set; }
    public int ToLocationId { get; set; }
    public Location? ToLocation { get; set; }
    public DateTime? ShippedAtUtc { get; set; }
    public DateTime? ReceivedAtUtc { get; set; }
    /// <summary>
    /// Set when one DR ships straight to another: the sender. The shipment and its equipment belong to the receiving DR from the
    /// moment it ships, and the sender can still see it.
    /// </summary>
    public int? FromDisasterResponseId { get; set; }
    /// <summary>The shipper's import file this shipment was created from, if any.</summary>
    public string ImportFileName { get; set; } = string.Empty;
    public List<ShipmentCase> Cases { get; set; } = [];
}

/// <summary>Another Disaster Response that uses a DR's own location.</summary>
public class DrOutsidePlace : AuditableEntity
{
    public int DisasterResponseId { get; set; }
    public DisasterResponse? DisasterResponse { get; set; }
    public int LocationId { get; set; }
    public Location? Location { get; set; }
}

/// <summary>What a line of a shipper's file means, by its description. Legacy: `IF_Items` and `IF_DoNotImport`.</summary>
public class ImportMapping : AuditableEntity
{
    public string Description { get; set; } = string.Empty;
    /// <summary>The type such a line is created as; null to leave the line out.</summary>
    public int? ItemTypeId { get; set; }
    public ItemType? ItemType { get; set; }
}

/// <summary>One case on a shipment. Each case travels with its own carrier tracking number.</summary>
public class ShipmentCase : AuditableEntity
{
    public int ShipmentId { get; set; }
    public Shipment? Shipment { get; set; }
    public int CaseItemId { get; set; }
    public InventoryItem? CaseItem { get; set; }
    public string TrackingNumber { get; set; } = string.Empty;
    public string CarrierCode { get; set; } = string.Empty;
    public bool IsShipped { get; set; }
    public bool IsReceived { get; set; }
    public string ReceivingNote { get; set; } = string.Empty;
    public List<ShipmentCaseItem> Items { get; set; } = [];
}

/// <summary>An item packed in a shipped case. The receiver ticks each one off.</summary>
public class ShipmentCaseItem : AuditableEntity
{
    public int ShipmentCaseId { get; set; }
    public ShipmentCase? ShipmentCase { get; set; }
    public int ItemId { get; set; }
    public InventoryItem? Item { get; set; }
    public bool IsReceived { get; set; }
}

/// <summary>An item handed to a staff member, and (when it comes back) the return. Legacy: `History`.</summary>
public class IssueRecord : AuditableEntity
{
    public int DisasterResponseId { get; set; }
    public DisasterResponse? DisasterResponse { get; set; }
    public int ItemId { get; set; }
    public InventoryItem? Item { get; set; }
    /// <summary>The person it was issued to. Null when it went to a function only, which types that require a name do not allow.</summary>
    public int? StaffId { get; set; }
    public Staff? Staff { get; set; }
    public int LocationId { get; set; }
    public Location? Location { get; set; }
    public string ActivityCode { get; set; } = string.Empty;
    public string FunctionalGroupCode { get; set; } = string.Empty;
    public string PositionCode { get; set; } = string.Empty;
    public DateTime IssuedAtUtc { get; set; }
    public string IssuedBy { get; set; } = string.Empty;
    public DateTime? ReturnedAtUtc { get; set; }
    public string ReturnedBy { get; set; } = string.Empty;
    public string Accessories { get; set; } = string.Empty;
    public string Comments { get; set; } = string.Empty;
    /// <summary>Set by the device that issued, so a replayed offline request does not issue twice.</summary>
    public Guid? ClientRequestId { get; set; }
}

/// <summary>An item sent back to its vendor. Legacy: `Returned To Vendor`.</summary>
public class VendorReturn : AuditableEntity
{
    public int DisasterResponseId { get; set; }
    public DisasterResponse? DisasterResponse { get; set; }
    public int ItemId { get; set; }
    public InventoryItem? Item { get; set; }
    public int VendorId { get; set; }
    public Vendor? Vendor { get; set; }
    public DateTime ReturnedAtUtc { get; set; }
    /// <summary>ReturnMethod lookup code.</summary>
    public string MethodCode { get; set; } = string.Empty;
    public string TrackingNumber { get; set; } = string.Empty;
    public string Reason { get; set; } = string.Empty;
}

/// <summary>A physical count of one location, comparing what is on the shelf with what the system says.</summary>
public class CountSession : AuditableEntity
{
    public int DisasterResponseId { get; set; }
    public DisasterResponse? DisasterResponse { get; set; }
    public int LocationId { get; set; }
    public Location? Location { get; set; }
    public string Name { get; set; } = string.Empty;
    public DateTime StartedAtUtc { get; set; }
    public DateTime? CompletedAtUtc { get; set; }
    public List<CountLine> Lines { get; set; } = [];
}

public class CountLine : AuditableEntity
{
    public int CountSessionId { get; set; }
    public CountSession? CountSession { get; set; }
    /// <summary>The item, when the scanned number matched one.</summary>
    public int? ItemId { get; set; }
    public InventoryItem? Item { get; set; }
    /// <summary>What was scanned or typed (kept even when it matched nothing).</summary>
    public string ScannedNumber { get; set; } = string.Empty;
    public CountOutcome Outcome { get; set; }
}

public class Hotel : AuditableEntity
{
    public int DisasterResponseId { get; set; }
    public DisasterResponse? DisasterResponse { get; set; }
    public string Name { get; set; } = string.Empty;
    public string AddressLine1 { get; set; } = string.Empty;
    public string City { get; set; } = string.Empty;
    public string State { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    /// <summary>The hotel's id in Disaster Lodging Management when it was picked from there; null when it was typed in here.</summary>
    public int? LodgingHotelId { get; set; }
}

public class Vehicle : AuditableEntity
{
    public int DisasterResponseId { get; set; }
    public DisasterResponse? DisasterResponse { get; set; }
    public string Make { get; set; } = string.Empty;
    public string Model { get; set; } = string.Empty;
    public string ColorCode { get; set; } = string.Empty;
    public string PlateNumber { get; set; } = string.Empty;
    public string PlateState { get; set; } = string.Empty;
    public string KeyNumber { get; set; } = string.Empty;
    public bool HasGasCard { get; set; }
    public bool IsRedCross { get; set; }
    public string RentalLocation { get; set; } = string.Empty;
}

/// <summary>A situation report: the day's narrative for the Disaster Response, with its staff and equipment as they were then.</summary>
public class SitRep : AuditableEntity
{
    public int DisasterResponseId { get; set; }
    public DisasterResponse? DisasterResponse { get; set; }
    public DateOnly ReportDate { get; set; }
    /// <summary>What happened since the last report.</summary>
    public string Summary { get; set; } = string.Empty;
    public string Planned { get; set; } = string.Empty;
    public string Problems { get; set; } = string.Empty;
    public string StaffNotes { get; set; } = string.Empty;
    public string StaffingNeeds { get; set; } = string.Empty;
    public string InventoryNeeds { get; set; } = string.Empty;
    /// <summary>The staff and equipment figures as filed (SitRepFigures as JSON); empty on a report from before they were kept.</summary>
    public string FiguresJson { get; set; } = string.Empty;
}
