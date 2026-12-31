using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Dims.Infrastructure.Persistence;

/// <summary>
/// Sample data for the Test environment and local development: three Disaster Responses and the equipment, shipments, issues, returns,
/// counts, staff, hotels, vehicles and SitReps that exercise every scenario in docs/test-scenarios.md (see ScenarioSeeder). Run via `dotnet run -- seed`. Idempotent: clears the feature tables first.
/// </summary>
public static class DatabaseSeeder
{
    /// <summary>Seeds a fresh test database once. Unlike SeedAsync (the explicit reset command), this never clears or overwrites existing application data.</summary>
    public static async Task<bool> SeedIfEmptyAsync(ApplicationDbContext db, CancellationToken ct = default)
    {
        if (await db.DisasterResponses.AnyAsync(ct))
            return false;

        await SeedAsync(db, ct);
        return true;
    }

    /// <summary>
    /// One sample person per role below Admin, so each can be signed in to (Test environment: the Users page or the test sign-in).
    /// The bootstrap administrator is always present too. Users are never removed by a data reset, and existing users keep their roles.
    /// </summary>
    public static readonly IReadOnlyList<(string Email, string DisplayName, AppRole Role)> SampleUsers =
    [
        ("fullaccess@example.org", "Sam Full Access", AppRole.FullAccess),
        ("viewer@example.org", "Vic Viewer", AppRole.Viewer),
        ("dr.user@example.org", "Dana DR User", AppRole.DrUser),
        ("logistics@example.org", "Lee Logistics", AppRole.Logistics),
    ];

    /// <summary>The sample person with an added role, and that role.</summary>
    public const string AddedRoleUser = "dr.reporter@example.org";
    public const string AddedRoleName = "DR Reporter";

    /// <summary>Adds the sample users when they are missing. Never changes an existing user's role. The bootstrap administrator is ensured at startup, not here.</summary>
    public static async Task SeedSampleUsersAsync(ApplicationDbContext db, CancellationToken ct = default)
    {
        var existing = await db.AppUsers.Select(u => u.Email).ToListAsync(ct);
        foreach (var (email, displayName, role) in SampleUsers.Where(u => !existing.Contains(u.Email)))
            db.AppUsers.Add(new AppUser { Email = email, DisplayName = displayName, Role = role, IsActive = true });

        // An added role with someone in it: reads one DR and nothing else.
        if (!existing.Contains(AddedRoleUser))
        {
            var reporter = await db.RoleDefinitions.FirstOrDefaultAsync(r => r.Name == AddedRoleName, ct);
            if (reporter is null)
            {
                reporter = new RoleDefinition { Name = AddedRoleName, Description = "Reads inventory and reports for the Disaster Responses they are on.", WorksLike = AppRole.Viewer, DrOnly = true };
                foreach (var screen in Screens.All)
                    reporter.ScreenAccess.Add(new RoleScreenAccess { ScreenKey = screen.Key, Access = screen.Key is "home" or "inventory" or "reports" ? AccessLevels.View : AccessLevels.None });
            }
            db.AppUsers.Add(new AppUser { Email = AddedRoleUser, DisplayName = "Riley Reporter", Role = reporter.WorksLike, AddedRole = reporter, IsActive = true });
        }
        await db.SaveChangesAsync(ct);
    }

    public static async Task SeedAsync(ApplicationDbContext db, CancellationToken ct = default)
    {
        await ClearAsync(db, ct);
        await SeedSampleUsersAsync(db, ct);

        // Two open DRs and one closed one. The scoped sample user is assigned to the first only.
        var tornado = new DisasterResponse
        {
            DrNumber = "466-22",
            Email = "dr466-22@example.org",
            SitRepEmails = "sitrep@example.org, leads@example.org",
            Name = "Sample Tornado Response",
            Status = DisasterResponseStatus.Open,
            StartDate = new DateOnly(2021, 12, 13),
            LocationCity = "Mayfield",
            LocationState = "KY",
        };
        var wildfire = new DisasterResponse
        {
            DrNumber = "512-27",
            Email = "dr512-27@example.org",
            Name = "Sample Wildfire Response",
            Status = DisasterResponseStatus.Open,
            StartDate = new DateOnly(2026, 8, 3),
            LocationCity = "Redding",
            LocationState = "CA",
        };
        var flood = new DisasterResponse
        {
            DrNumber = "301-26",
            Email = "dr301-26@example.org",
            Name = "Sample Flood Response",
            Status = DisasterResponseStatus.Closed,
            StartDate = new DateOnly(2025, 9, 1),
            CloseDate = new DateOnly(2025, 12, 15),
            LocationCity = "Houston",
            LocationState = "TX",
        };
        tornado.Users.Add(new DisasterResponseUser { UserEmail = SampleUsers.Single(u => u.Role == AppRole.DrUser).Email, IsLead = true });
        // Full Access reaches every DR, so this matters only while an Admin has made that role DR only.
        tornado.Users.Add(new DisasterResponseUser { UserEmail = SampleUsers.Single(u => u.Role == AppRole.FullAccess).Email });
        tornado.Users.Add(new DisasterResponseUser { UserEmail = AddedRoleUser });
        db.DisasterResponses.AddRange(tornado, wildfire, flood);
        await db.SaveChangesAsync(ct);

        // Equipment for every scenario in docs/test-scenarios.md (test only; production never seeds equipment).
        await ScenarioSeeder.SeedAsync(db, DateTime.UtcNow, ct);
    }

    /// <summary>Fiscal year runs July 1 to June 30 and is named for the year it ends (July 2026 to June 2027 is FY 2027).</summary>
    public static int CurrentFiscalYear(DateOnly today) => today.Month >= 7 ? today.Year + 1 : today.Year;

    /// <summary>
    /// Training data: adds <paramref name="count"/> empty Disaster Responses numbered 99#-{FY} (991-27, 992-27, ...). Like SeedAsync it
    /// clears the feature tables first, so the database ends up holding only the training DRs. Returns how many were created.
    /// </summary>
    public static async Task<int> SeedTrainingAsync(ApplicationDbContext db, int count, DateOnly today, CancellationToken ct = default)
    {
        await ClearAsync(db, ct);

        // Lookups survive a reset; make sure every built-in one (states, carriers, return methods) exists.
        await LookupSeeder.EnsureDefaultsAsync(db, ct);

        var fiscalYear = CurrentFiscalYear(today) % 100;
        var training = new List<DisasterResponse>();
        for (var sequence = 1; sequence <= count; sequence++)
        {
            training.Add(new DisasterResponse
            {
                DrNumber = $"99{sequence}-{fiscalYear:D2}",
                Name = $"Training Disaster Response {sequence}",
                Status = DisasterResponseStatus.Open,
            });
        }
        db.DisasterResponses.AddRange(training);
        await db.SaveChangesAsync(ct);

        // The same training scenario as Lodging Ops: empty DRs for trainees to fill in. Each starts with only its headquarters location.
        await ScenarioSeeder.SeedTrainingAsync(db, training, ct);
        return count;
    }

    private static async Task ClearAsync(ApplicationDbContext db, CancellationToken ct)
    {
        // FK-dependency order: children before parents. The catalog (item groups, containers, item types) and lookups are reference data and stay.
        db.CountLines.RemoveRange(await db.CountLines.ToListAsync(ct));
        db.CountSessions.RemoveRange(await db.CountSessions.ToListAsync(ct));
        db.VendorReturns.RemoveRange(await db.VendorReturns.ToListAsync(ct));
        db.DrOutsidePlaces.RemoveRange(await db.DrOutsidePlaces.ToListAsync(ct));
        db.ItemNotes.RemoveRange(await db.ItemNotes.ToListAsync(ct));
        db.CaseSeals.RemoveRange(await db.CaseSeals.ToListAsync(ct));
        db.Notifications.RemoveRange(await db.Notifications.ToListAsync(ct));
        db.NotificationReads.RemoveRange(await db.NotificationReads.ToListAsync(ct));
        db.ImportMappings.RemoveRange(await db.ImportMappings.ToListAsync(ct));
        db.IssueRecords.RemoveRange(await db.IssueRecords.ToListAsync(ct));
        db.ShipmentCaseItems.RemoveRange(await db.ShipmentCaseItems.ToListAsync(ct));
        db.ShipmentCases.RemoveRange(await db.ShipmentCases.ToListAsync(ct));
        db.Shipments.RemoveRange(await db.Shipments.ToListAsync(ct));
        await db.SaveChangesAsync(ct);
        // Children before parents again: a case's items point at the case.
        db.InventoryItems.RemoveRange(await db.InventoryItems.Where(i => i.ParentCaseId != null).ToListAsync(ct));
        await db.SaveChangesAsync(ct);
        db.InventoryItems.RemoveRange(await db.InventoryItems.ToListAsync(ct));
        db.Staff.RemoveRange(await db.Staff.ToListAsync(ct));
        db.Hotels.RemoveRange(await db.Hotels.ToListAsync(ct));
        db.Vehicles.RemoveRange(await db.Vehicles.ToListAsync(ct));
        db.SitReps.RemoveRange(await db.SitReps.ToListAsync(ct));
        await db.SaveChangesAsync(ct);
        // A vendor points at the place equipment is sent to it.
        db.Vendors.RemoveRange(await db.Vendors.ToListAsync(ct));
        await db.SaveChangesAsync(ct);
        db.Locations.RemoveRange(await db.Locations.Where(l => l.ParentLocationId != null).ToListAsync(ct));
        await db.SaveChangesAsync(ct);
        db.Locations.RemoveRange(await db.Locations.ToListAsync(ct));
        await db.SaveChangesAsync(ct);
        db.DisasterResponses.RemoveRange(await db.DisasterResponses.ToListAsync(ct));
        db.AuditLog.RemoveRange(await db.AuditLog.ToListAsync(ct));
        await db.SaveChangesAsync(ct);
    }
}
