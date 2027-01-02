using Dims.Application.Abstractions;
using Dims.Domain.Common;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Dims.Infrastructure.Persistence;

public class ApplicationDbContext : DbContext, IApplicationDbContext
{
    private readonly ICurrentUserService _currentUser;

    public ApplicationDbContext(DbContextOptions<ApplicationDbContext> options, ICurrentUserService currentUser)
        : base(options)
    {
        _currentUser = currentUser;
    }

    public DbSet<AuditLogEntry> AuditLog => Set<AuditLogEntry>();
    public DbSet<OutboundEmail> Outbox => Set<OutboundEmail>();
    public DbSet<ItemNote> ItemNotes => Set<ItemNote>();
    public DbSet<CaseSeal> CaseSeals => Set<CaseSeal>();
    public DbSet<Notification> Notifications => Set<Notification>();
    public DbSet<NotificationRead> NotificationReads => Set<NotificationRead>();
    public DbSet<ItemConfirmation> ItemConfirmations => Set<ItemConfirmation>();
    public DbSet<SecurityLogEntry> SecurityLog => Set<SecurityLogEntry>();
    public DbSet<RoleDefinition> RoleDefinitions => Set<RoleDefinition>();
    public DbSet<RoleScreenAccess> RoleScreenAccess => Set<RoleScreenAccess>();
    public DbSet<AppSetting> AppSettings => Set<AppSetting>();
    public DbSet<LookupValue> LookupValues => Set<LookupValue>();
    public DbSet<UserPreference> UserPreferences => Set<UserPreference>();
    public DbSet<AppUser> AppUsers => Set<AppUser>();
    public DbSet<UserSession> UserSessions => Set<UserSession>();
    public DbSet<EmailSignInCode> EmailSignInCodes => Set<EmailSignInCode>();

    public DbSet<DisasterResponse> DisasterResponses => Set<DisasterResponse>();
    public DbSet<DisasterResponseUser> DisasterResponseUsers => Set<DisasterResponseUser>();
    public DbSet<ItemGroup> ItemGroups => Set<ItemGroup>();
    public DbSet<ItemGroupStockLevel> ItemGroupStockLevels => Set<ItemGroupStockLevel>();
    public DbSet<Container> Containers => Set<Container>();
    public DbSet<ItemType> ItemTypes => Set<ItemType>();
    public DbSet<ItemTypeValidCase> ItemTypeValidCases => Set<ItemTypeValidCase>();
    public DbSet<Location> Locations => Set<Location>();
    public DbSet<Vendor> Vendors => Set<Vendor>();
    public DbSet<Staff> Staff => Set<Staff>();
    public DbSet<InventoryItem> InventoryItems => Set<InventoryItem>();
    public DbSet<Shipment> Shipments => Set<Shipment>();
    public DbSet<ShipmentCase> ShipmentCases => Set<ShipmentCase>();
    public DbSet<ShipmentCaseItem> ShipmentCaseItems => Set<ShipmentCaseItem>();
    public DbSet<IssueRecord> IssueRecords => Set<IssueRecord>();
    public DbSet<VendorReturn> VendorReturns => Set<VendorReturn>();
    public DbSet<DrOutsidePlace> DrOutsidePlaces => Set<DrOutsidePlace>();
    public DbSet<ImportMapping> ImportMappings => Set<ImportMapping>();
    public DbSet<CountSession> CountSessions => Set<CountSession>();
    public DbSet<CountLine> CountLines => Set<CountLine>();
    public DbSet<Hotel> Hotels => Set<Hotel>();
    public DbSet<Vehicle> Vehicles => Set<Vehicle>();
    public DbSet<SitRep> SitReps => Set<SitRep>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(ApplicationDbContext).Assembly);
    }

    public override async Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
    {
        await RecordSealsAsync(cancellationToken);

        // Added entities don't have a real (identity) Id until after the insert,
        // so audit capture happens in two phases: Modified/Deleted before save
        // (their Id is already known), Added after save (once Id is assigned).
        var tracked = ChangeTracker.Entries<AuditableEntity>()
            .Where(e => e.State is EntityState.Added or EntityState.Modified or EntityState.Deleted)
            .ToList();

        StampTimestamps(tracked);
        await QueueMissingStockEmailsAsync(cancellationToken);
        QueueNotifications();

        var addedEntries = tracked.Where(e => e.State == EntityState.Added).ToList();
        var modifiedOrDeletedEntries = tracked.Where(e => e.State != EntityState.Added).ToList();

        var preSaveAudits = BuildAuditEntries(modifiedOrDeletedEntries);
        if (preSaveAudits.Count > 0)
        {
            await AuditLog.AddRangeAsync(preSaveAudits, cancellationToken);
        }

        // Inserts need two saves (the audit rows need the new identity values), so run them in one transaction:
        // either the data and all of its audit rows are saved, or none are. Providers without transactions
        // (the in-memory test provider) just save twice.
        await using var transaction = addedEntries.Count > 0 && Database.IsRelational() && Database.CurrentTransaction is null
            ? await Database.BeginTransactionAsync(cancellationToken)
            : null;

        var result = await base.SaveChangesAsync(cancellationToken);

        if (addedEntries.Count > 0)
        {
            var postSaveAudits = BuildAuditEntries(addedEntries, treatAsAdded: true);
            if (postSaveAudits.Count > 0)
            {
                await AuditLog.AddRangeAsync(postSaveAudits, cancellationToken);
                result += await base.SaveChangesAsync(cancellationToken);
            }
        }

        if (transaction is not null) await transaction.CommitAsync(cancellationToken);
        return result;
    }

    /// <summary>
    /// Keeps the history of each case's seals. A case is opened in many ways (packing, issuing, opening after it arrives, going missing),
    /// so this looks at what is being saved instead of trusting each of them to say so.
    /// </summary>
    private async Task RecordSealsAsync(CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        foreach (var entry in ChangeTracker.Entries<InventoryItem>().Where(e => e.State is not (EntityState.Deleted or EntityState.Detached)).ToList())
        {
            var item = entry.Entity;
            if (!item.IsSealed && item.SealNumber.Length > 0) item.SealNumber = string.Empty;
            var was = entry.State != EntityState.Added && entry.OriginalValues.GetValue<bool>(nameof(InventoryItem.IsSealed));
            var put = item.IsSealed && (!was || item.NewSeal || entry.OriginalValues.GetValue<string>(nameof(InventoryItem.SealNumber)) != item.SealNumber);
            if (was && (put || !item.IsSealed))
                foreach (var broken in await CaseSeals.Where(s => s.CaseId == item.Id && s.BrokenAtUtc == null).ToListAsync(ct))
                    (broken.BrokenAtUtc, broken.BrokenBy) = (now, _currentUser.UserName);
            if (put) CaseSeals.Add(new CaseSeal { Case = item, Number = item.SealNumber, SealedAtUtc = now, SealedBy = _currentUser.UserName });
            item.SealRecorded();
        }
    }

    /// <summary>
    /// However an item comes to be Missing (a count, a receipt, opening a case), the Logistics Fulfillment Center is told. Doing it
    /// here means no path can forget to.
    /// </summary>
    private async Task QueueMissingStockEmailsAsync(CancellationToken ct)
    {
        var gone = ChangeTracker.Entries<InventoryItem>()
            .Where(e => e.State == EntityState.Modified && e.Entity.Status == ItemStatus.Missing
                && !Equals(e.OriginalValues[nameof(InventoryItem.Status)], ItemStatus.Missing))
            .Select(e => e.Entity).ToList();
        if (gone.Count == 0) return;
        var contacts = await Locations.AsNoTracking().Where(l => l.IsLogisticsCenter && l.ContactEmail != "").Select(l => l.ContactEmail).Distinct().ToListAsync(ct);
        if (contacts.Count == 0) return;
        var drIds = gone.Select(i => i.DisasterResponseId).Distinct().ToList();
        var drs = await DisasterResponses.AsNoTracking().Where(d => drIds.Contains(d.Id)).ToDictionaryAsync(d => d.Id, d => d.DrNumber, ct);
        var lines = gone.OrderBy(i => i.ItemNumber).Select(i => $"- {i.ItemNumber} {i.Description} (DR {drs.GetValueOrDefault(i.DisasterResponseId, "")})".Replace("  ", " "));
        var body = "These items have been recorded as missing:\n\n" + string.Join("\n", lines)
            + "\n\nWhen one turns up, record where it is on the Missing Stock screen.";
        foreach (var to in contacts)
            Outbox.Add(new OutboundEmail { To = to, Subject = $"Missing stock: {gone.Count} item(s)", Body = body, CreatedAtUtc = DateTime.UtcNow });
    }

    /// <summary>Tells a DR's people what happened to their equipment. Here so that no path can forget to.</summary>
    private void QueueNotifications()
    {
        void Tell(int drId, string title, string body, string link) => Notifications.Add(new Notification
        {
            DisasterResponseId = drId,
            Title = title,
            Body = body.Length > 1000 ? body[..997] + "..." : body,
            Link = link,
            CreatedAtUtc = DateTime.UtcNow,
            CreatedBy = _currentUser.UserName,
        });

        foreach (var gone in ChangeTracker.Entries<InventoryItem>()
            .Where(e => e.State == EntityState.Modified && e.Entity.Status == ItemStatus.Missing
                && !Equals(e.OriginalValues[nameof(InventoryItem.Status)], ItemStatus.Missing))
            .Select(e => e.Entity).GroupBy(i => i.DisasterResponseId).ToList())
            Tell(gone.Key, $"{gone.Count()} item(s) recorded as missing", string.Join(", ", gone.Select(i => i.ItemNumber).Order()), "/inventory");

        foreach (var drId in ChangeTracker.Entries<ItemConfirmation>().Where(e => e.State == EntityState.Added)
            .Select(e => e.Entity.DisasterResponseId).Distinct().ToList())
            Tell(drId, "Found equipment to confirm", "Equipment was recorded at one of your locations. Confirm it is there.", "/inventory");

        foreach (var shipment in ChangeTracker.Entries<Shipment>().Where(e => e.State is EntityState.Added or EntityState.Modified
                && e.Entity.ShippedAtUtc != null && (e.State == EntityState.Added || e.OriginalValues[nameof(Shipment.ShippedAtUtc)] is null))
            .Select(e => e.Entity).ToList())
            Tell(shipment.DisasterResponseId, "A shipment is on the way", "Open Shipping and Receiving to see its cases.", "/shipping-receiving");
    }

    private static readonly HashSet<string> StampFieldNames =
    [
        nameof(AuditableEntity.CreatedAtUtc),
        nameof(AuditableEntity.CreatedBy),
        nameof(AuditableEntity.ModifiedAtUtc),
        nameof(AuditableEntity.ModifiedBy),
    ];

    /// <summary>Sets Created/Modified stamps; these are metadata, not business fields, so they're excluded from the audit diff itself.</summary>
    private void StampTimestamps(IEnumerable<Microsoft.EntityFrameworkCore.ChangeTracking.EntityEntry<AuditableEntity>> trackedEntries)
    {
        var now = DateTime.UtcNow;
        var user = _currentUser.UserName;

        foreach (var entry in trackedEntries)
        {
            if (entry.State == EntityState.Added)
            {
                entry.Entity.CreatedAtUtc = now;
                entry.Entity.CreatedBy = user;
            }

            if (entry.State is EntityState.Added or EntityState.Modified)
            {
                entry.Entity.ModifiedAtUtc = now;
                entry.Entity.ModifiedBy = user;
            }
        }
    }

    /// <summary>
    /// Field-level audit capture: for every tracked AuditableEntity that's being
    /// added/modified/deleted, record one AuditLogEntry per changed scalar property.
    /// This is what gives parity with SharePoint's per-field version history.
    /// </summary>
    private List<AuditLogEntry> BuildAuditEntries(
        IEnumerable<Microsoft.EntityFrameworkCore.ChangeTracking.EntityEntry<AuditableEntity>> trackedEntries,
        bool treatAsAdded = false)
    {
        var now = DateTime.UtcNow;
        var changedBy = _currentUser.UserName;
        var entries = new List<AuditLogEntry>();

        foreach (var entry in trackedEntries)
        {
            // After the first SaveChanges, an Added entity's state flips to Unchanged,
            // so treatAsAdded carries the original intent through for the second pass.
            var effectiveState = treatAsAdded ? EntityState.Added : entry.State;
            var entityName = entry.Entity.GetType().Name;

            foreach (var property in entry.Properties)
            {
                if (property.Metadata.Name == nameof(AuditableEntity.Id) || property.Metadata.Name == "RowVersion" || StampFieldNames.Contains(property.Metadata.Name))
                    continue;

                string? oldValue = null;
                string? newValue = null;

                switch (effectiveState)
                {
                    case EntityState.Added:
                        newValue = property.CurrentValue?.ToString();
                        if (newValue is null)
                            continue;
                        break;
                    case EntityState.Deleted:
                        oldValue = property.OriginalValue?.ToString();
                        break;
                    case EntityState.Modified:
                        if (!property.IsModified)
                            continue;
                        oldValue = property.OriginalValue?.ToString();
                        newValue = property.CurrentValue?.ToString();
                        if (oldValue == newValue)
                            continue;
                        break;
                    default:
                        continue;
                }

                // A report's saved figures are a block of JSON with people's names; the log says only that they were taken.
                if (entry.Entity is SitRep && property.Metadata.Name == nameof(SitRep.FiguresJson))
                {
                    oldValue = string.IsNullOrEmpty(oldValue) ? oldValue : "(figures)";
                    newValue = string.IsNullOrEmpty(newValue) ? newValue : "(figures)";
                }

                // Secret settings (SMTP password, API token) and the logo image are audited without their values.
                if (entry.Entity is AppSetting setting && property.Metadata.Name == nameof(AppSetting.Value) && AppSettingKeys.IsValueHidden(setting.Key))
                {
                    oldValue = oldValue is null ? null : "(hidden)";
                    newValue = newValue is null ? null : "(hidden)";
                }

                entries.Add(new AuditLogEntry
                {
                    EntityName = entityName,
                    EntityId = entry.Entity.Id,
                    FieldName = property.Metadata.Name,
                    OldValue = oldValue,
                    NewValue = newValue,
                    ChangeType = effectiveState.ToString(),
                    ChangedBy = changedBy,
                    ChangedAtUtc = now,
                });
            }
        }

        return entries;
    }
}
