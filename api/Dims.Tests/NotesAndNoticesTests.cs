using Dims.Api.Controllers;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Tests;

// Scenarios 189 to 191 in docs/test-scenarios.md.
public class NotesAndNoticesTests
{
    private static async Task<(ApplicationDbContext Db, int Tornado, int Wildfire)> SeededAsync()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        var drs = await db.DisasterResponses.ToDictionaryAsync(d => d.DrNumber, d => d.Id);
        return (db, drs[SeedScenarios.TornadoDr], drs[SeedScenarios.WildfireDr]);
    }

    private static T Make<T>(ApplicationDbContext db, AppRole role, string user, Func<IDrAccessScopeFor, T> build)
    {
        var current = new TestCurrentUser(role, user);
        return build(new IDrAccessScopeFor(new DrAccessScope(db, current), current));
    }

    private sealed record IDrAccessScopeFor(DrAccessScope Scope, TestCurrentUser User);

    private static ItemNotesController Notes(ApplicationDbContext db, AppRole role = AppRole.Admin, string user = "admin@example.org") =>
        Make(db, role, user, a => new ItemNotesController(db, a.Scope, a.User));

    private static NotificationsController Notices(ApplicationDbContext db, AppRole role = AppRole.Admin, string user = "admin@example.org") =>
        Make(db, role, user, a => new NotificationsController(db, a.Scope, a.User));

    [Fact]
    public async Task Scenario_189_a_maintenance_note_marks_the_item_until_it_is_fixed()
    {
        var (db, tornado, _) = await SeededAsync();
        var item = await db.InventoryItems.FirstAsync(i => i.DisasterResponseId == tornado && i.MaintenanceNote == "");

        await Notes(db).Add(tornado, item.Id, new NewItemNoteDto("Battery swells", true), default);
        Assert.Equal("Battery swells", (await db.InventoryItems.AsNoTracking().SingleAsync(i => i.Id == item.Id)).MaintenanceNote);

        var note = Assert.Single((await Notes(db).Get(tornado, item.Id, default)).Value!);
        await Notes(db).Fixed(tornado, item.Id, note.Id, null, default);
        Assert.Equal("", (await db.InventoryItems.AsNoTracking().SingleAsync(i => i.Id == item.Id)).MaintenanceNote);
        Assert.NotNull(Assert.Single((await Notes(db).Get(tornado, item.Id, default)).Value!).ResolvedAtUtc);
    }

    [Fact]
    public async Task Scenario_190_a_DR_user_sees_only_their_DRs_notes_and_notifications_and_reading_clears_the_count()
    {
        var (db, tornado, wildfire) = await SeededAsync();
        var theirs = await db.InventoryItems.FirstAsync(i => i.DisasterResponseId == wildfire);
        await Notes(db).Add(wildfire, theirs.Id, new NewItemNoteDto("Secret to 512-27", true), default);

        Assert.IsType<NotFoundResult>((await Notes(db, AppRole.DrUser, "dr.user@example.org").Get(wildfire, theirs.Id, default)).Result);
        var mine = (await Notices(db, AppRole.DrUser, "dr.user@example.org").Get(default)).Value!;
        Assert.DoesNotContain(mine.Items, n => n.DisasterResponseId == wildfire);
        Assert.True(mine.Unread > 0);

        await Notices(db, AppRole.DrUser, "dr.user@example.org").Read(new ReadUpToDto(mine.Items.Max(n => n.Id)), default);
        Assert.Equal(0, (await Notices(db, AppRole.DrUser, "dr.user@example.org").Get(default)).Value!.Unread);
    }

    [Fact]
    public async Task Scenario_191_missing_equipment_raises_a_notification_and_places_are_listed()
    {
        var (db, tornado, _) = await SeededAsync();
        var item = await db.InventoryItems.FirstAsync(i => i.DisasterResponseId == tornado && i.Status == ItemStatus.InStock && i.LocationId != null);
        var was = item.LocationId;
        (item.Status, item.LocationId) = (ItemStatus.Missing, null);
        await db.SaveChangesAsync();

        Assert.Contains((await Notices(db).Get(default)).Value!.Items, n => n.Title.Contains("missing") && n.Body.Contains(item.ItemNumber));
        var current = new TestCurrentUser(AppRole.Admin);
        var places = (await new ItemHistoryController(db, new DrAccessScope(db, current), current).Places(tornado, item.Id, default)).Value!;
        Assert.Equal((await db.Locations.FindAsync(was))!.Name, places[0].Name);
    }
}
