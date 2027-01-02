using Dims.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;

namespace Dims.Application.Abstractions;

/// <summary>
/// What the API and its services need from the database: the tables, saving, and change tracking. Code outside Infrastructure depends on this
/// instead of the concrete context, so a service can be tested against a fake and the EF context stays an Infrastructure detail.
/// </summary>
public interface IApplicationDbContext
{
    DbSet<AuditLogEntry> AuditLog { get; }
    DbSet<SecurityLogEntry> SecurityLog { get; }
    DbSet<RoleDefinition> RoleDefinitions { get; }
    DbSet<RoleScreenAccess> RoleScreenAccess { get; }
    DbSet<AppSetting> AppSettings { get; }
    DbSet<LookupValue> LookupValues { get; }
    DbSet<UserPreference> UserPreferences { get; }
    DbSet<AppUser> AppUsers { get; }
    DbSet<UserSession> UserSessions { get; }
    DbSet<EmailSignInCode> EmailSignInCodes { get; }
    DbSet<DisasterResponse> DisasterResponses { get; }
    DbSet<DisasterResponseUser> DisasterResponseUsers { get; }
    DbSet<ItemGroup> ItemGroups { get; }
    DbSet<ItemGroupStockLevel> ItemGroupStockLevels { get; }
    DbSet<Container> Containers { get; }
    DbSet<ItemType> ItemTypes { get; }
    DbSet<ItemTypeValidCase> ItemTypeValidCases { get; }
    DbSet<Location> Locations { get; }
    DbSet<Vendor> Vendors { get; }
    DbSet<Staff> Staff { get; }
    DbSet<InventoryItem> InventoryItems { get; }
    DbSet<Shipment> Shipments { get; }
    DbSet<ShipmentCase> ShipmentCases { get; }
    DbSet<ShipmentCaseItem> ShipmentCaseItems { get; }
    DbSet<IssueRecord> IssueRecords { get; }
    DbSet<VendorReturn> VendorReturns { get; }
    DbSet<DrOutsidePlace> DrOutsidePlaces { get; }
    DbSet<ImportMapping> ImportMappings { get; }
    DbSet<CountSession> CountSessions { get; }
    DbSet<CountLine> CountLines { get; }
    DbSet<OutboundEmail> Outbox { get; }
    DbSet<ItemNote> ItemNotes { get; }
    DbSet<CaseSeal> CaseSeals { get; }
    DbSet<Notification> Notifications { get; }
    DbSet<NotificationRead> NotificationReads { get; }
    DbSet<ItemConfirmation> ItemConfirmations { get; }
    DbSet<Hotel> Hotels { get; }
    DbSet<Vehicle> Vehicles { get; }
    DbSet<SitRep> SitReps { get; }

    ChangeTracker ChangeTracker { get; }

    EntityEntry Entry(object entity);

    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
}
