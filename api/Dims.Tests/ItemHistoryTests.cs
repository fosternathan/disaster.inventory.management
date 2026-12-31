using Dims.Api.Controllers;
using Dims.Application.Dtos;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Infrastructure;
using Microsoft.EntityFrameworkCore;
using static Dims.Tests.Results;

namespace Dims.Tests;

/// <summary>An item's history (scenarios 110 and 111).</summary>
public class ItemHistoryTests
{
    private static async Task<ApplicationDbContext> SeededAsync()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        return db;
    }

    private static ItemHistoryController As(ApplicationDbContext db, AppRole role, string user)
    {
        var current = new TestCurrentUser(role, user);
        return new ItemHistoryController(db, new DrAccessScope(db, current), current);
    }

    [Theory]
    [InlineData(AppRole.Admin)]
    [InlineData(AppRole.Logistics)]
    public async Task Scenario_110_history_shows_changes_and_issues_with_names(AppRole role)
    {
        var db = await SeededAsync();
        var item = await db.InventoryItems.FirstAsync(i => i.LocationId != null);
        var place = new Location { DisasterResponseId = item.DisasterResponseId, Code = "STG", Name = "Staging area" };
        db.Locations.Add(place);
        await db.SaveChangesAsync();
        var before = (await db.Locations.FindAsync(item.LocationId))!.Name;
        item.LocationId = place.Id;
        await db.SaveChangesAsync();
        db.IssueRecords.Add(new IssueRecord
        {
            DisasterResponseId = item.DisasterResponseId,
            ItemId = item.Id,
            LocationId = place.Id,
            IssuedAtUtc = DateTime.UtcNow.AddMinutes(1),
            IssuedBy = "lead@example.org",
        });
        await db.SaveChangesAsync();

        var events = ValueOf(await As(db, role, "someone@example.org").Get(item.DisasterResponseId, item.Id, default));

        Assert.Equal("Issued", events[0].What);
        Assert.Contains(events, e => e.What == "Changed" && e.Details.Contains($"Location: {before} → {place.Name}"));
        Assert.Contains(events, e => e.What == "Added");
    }

    [Theory]
    [InlineData(AppRole.Viewer)]
    [InlineData(AppRole.FullAccess)]
    public async Task Scenario_111_history_is_refused_to_other_roles(AppRole role)
    {
        var db = await SeededAsync();
        var item = await db.InventoryItems.FirstAsync();

        var result = await As(db, role, "dr.user@example.org").Get(item.DisasterResponseId, item.Id, default);

        Assert.Equal(StatusCodes.Status403Forbidden, Assert.IsType<StatusCodeResult>(result.Result).StatusCode);
    }

    private static async Task<(ApplicationDbContext Db, InventoryItem Item)> LaptopWithAPastAsync()
    {
        var db = await SeededAsync();
        return (db, await db.InventoryItems.SingleAsync(i => i.ItemNumber == SeedScenarios.LaptopIssuedAndReturned));
    }

    [Fact]
    public async Task Scenario_240_the_location_history_says_when_who_and_what_came_next()
    {
        var (db, item) = await LaptopWithAPastAsync();

        var places = ValueOf(await As(db, AppRole.Admin, "admin@example.org").Places(item.DisasterResponseId, item.Id, default));

        Assert.Equal([SeedScenarios.HqCode, SeedScenarios.HqCode, SeedScenarios.LfcCode, SeedScenarios.HqCode], places.Select(p => p.Code));
        Assert.Equal([SeedScenarios.TornadoDr, SeedScenarios.TornadoDr, "", SeedScenarios.FloodDr], places.Select(p => p.DrNumber));
        Assert.Equal(["", "Issued", "In transit", "In transit"], places.Select(p => p.Then));
        Assert.Null(places[0].UntilUtc);
        Assert.All(places.Skip(1), p => Assert.True(p.UntilUtc > p.AtUtc));
        Assert.Equal("seed", places[0].By);
    }

    [Fact]
    public async Task Scenario_240_a_move_from_one_location_to_another_starts_a_new_stay()
    {
        var db = await SeededAsync();
        var item = await db.InventoryItems.FirstAsync(i => i.ItemNumber == SeedScenarios.LaptopAssetOnly);
        var place = new Location { DisasterResponseId = item.DisasterResponseId, Code = "STG", Name = "Staging area" };
        db.Locations.Add(place);
        await db.SaveChangesAsync();
        item.LocationId = place.Id;
        await db.SaveChangesAsync();
        item.Description = "Not a move";
        await db.SaveChangesAsync();

        var places = ValueOf(await As(db, AppRole.Admin, "admin@example.org").Places(item.DisasterResponseId, item.Id, default));

        Assert.Equal(["STG", SeedScenarios.HqCode], places.Select(p => p.Code));
        Assert.Equal((places[0].AtUtc, ""), (places[1].UntilUtc!.Value, places[1].Then));
    }

    [Fact]
    public async Task Scenario_241_the_DR_history_leaves_out_the_time_in_the_warehouse()
    {
        var (db, item) = await LaptopWithAPastAsync();

        var drs = ValueOf(await As(db, AppRole.Admin, "admin@example.org").Drs(item.DisasterResponseId, item.Id, default));

        Assert.Equal([SeedScenarios.TornadoDr, SeedScenarios.FloodDr], drs.Select(d => d.DrNumber));
        Assert.Equal((null, ""), (drs[0].UntilUtc, drs[0].Ended));
        Assert.Equal("Back at Logistics Fulfillment Center", drs[1].Ended);
        Assert.True(drs[1].UntilUtc < drs[0].AtUtc);
    }

    [Fact]
    public async Task Scenario_241_the_same_DR_twice_is_two_stays_and_each_ending_is_named()
    {
        var db = await SeededAsync();
        var item = await db.InventoryItems.FirstAsync(i => i.ItemNumber == SeedScenarios.LaptopAssetOnly);
        var (tornado, hq) = (item.DisasterResponseId, item.LocationId);
        var wildfire = await db.DisasterResponses.FirstAsync(d => d.DrNumber == SeedScenarios.WildfireDr);
        var lfc = await db.Locations.FirstAsync(l => l.IsLogisticsCenter);
        async Task Set(Action<InventoryItem> change) { change(item); await db.SaveChangesAsync(); }

        await Set(i => (i.Status, i.LocationId) = (ItemStatus.InTransit, null));      // on its way back is still the DR's
        await Set(i => (i.Status, i.LocationId) = (ItemStatus.InStock, lfc.Id));
        await Set(i => (i.Status, i.LocationId) = (ItemStatus.Missing, null));        // lost in the warehouse is not back on the DR
        await Set(i => (i.Status, i.LocationId) = (ItemStatus.InStock, lfc.Id));
        await Set(i => (i.Status, i.LocationId) = (ItemStatus.InTransit, null));      // sent to the same DR again
        await Set(i => (i.Status, i.LocationId) = (ItemStatus.InStock, hq));
        await Set(i => (i.DisasterResponseId, i.Status, i.LocationId) = (wildfire.Id, ItemStatus.InTransit, null));
        await Set(i => i.NationalControl = true);
        await Set(i => i.NationalControl = false);
        await Set(i => i.IsActive = false);
        await Set(i => i.IsActive = true);
        await Set(i => i.Status = ItemStatus.ReturnedToVendor);

        var drs = ValueOf(await As(db, AppRole.Logistics, "logistics@example.org").Drs(wildfire.Id, item.Id, default));

        Assert.Equal(["Returned to its vendor", "Retired", "Went to national control", $"Went to DR {SeedScenarios.WildfireDr}", "Back at Logistics Fulfillment Center"], drs.Select(d => d.Ended));
        Assert.Equal(2, drs.Count(d => d.DrNumber == SeedScenarios.TornadoDr));
    }

    [Fact]
    public async Task Scenario_241_equipment_sent_between_warehouses_was_not_on_a_DR()
    {
        var db = await SeededAsync();
        var item = await db.InventoryItems.FirstAsync(i => i.ItemNumber == SeedScenarios.WarehouseLaptopCase);
        var second = new Location { Code = "LFC2", Name = "Second warehouse", IsLogisticsCenter = true };
        db.Locations.Add(second);
        await db.SaveChangesAsync();
        (item.Status, item.LocationId) = (ItemStatus.InTransit, null);
        await db.SaveChangesAsync();
        (item.Status, item.LocationId) = (ItemStatus.InStock, second.Id);
        await db.SaveChangesAsync();

        Assert.Empty(ValueOf(await As(db, AppRole.Admin, "admin@example.org").Drs(item.DisasterResponseId, item.Id, default)));
    }

    [Fact]
    public async Task Scenario_242_the_maintenance_history_has_notes_and_what_was_typed_while_packing()
    {
        var (db, item) = await LaptopWithAPastAsync();

        var found = ValueOf(await As(db, AppRole.Admin, "admin@example.org").Maintenance(item.DisasterResponseId, item.Id, default));

        Assert.Equal([SeedScenarios.PastMaintenanceNoted, SeedScenarios.PastMaintenanceTyped], found.Select(m => m.Problem));
        Assert.Equal(["Fixed", "Cleared"], found.Select(m => m.Ended));
        Assert.Equal([SeedScenarios.PastMaintenanceDone, ""], found.Select(m => m.Done));
        Assert.Equal([SeedScenarios.TornadoDr, SeedScenarios.FloodDr], found.Select(m => m.DrNumber));
        Assert.NotNull(found[0].NoteId);
        Assert.Null(found[1].NoteId);
        Assert.Equal("seed", found[1].EndedBy);
    }

    [Fact]
    public async Task Scenario_243_a_problem_typed_while_packing_can_be_marked_fixed_and_a_note_in_between_does_not_end_it()
    {
        var db = await SeededAsync();
        var item = await db.InventoryItems.FirstAsync(i => i.ItemNumber == SeedScenarios.LaptopAssetOnly);
        var current = new TestCurrentUser(AppRole.Admin, "admin@example.org");
        var notes = new ItemNotesController(db, new DrAccessScope(db, current), current);
        async Task<List<ItemMaintenanceDto>> Problems() => ValueOf(await As(db, AppRole.Admin, "admin@example.org").Maintenance(item.DisasterResponseId, item.Id, default));

        await notes.Add(item.DisasterResponseId, item.Id, new NewItemNoteDto("Key missing", true), default);
        item.MaintenanceNote = "Lid is bent";
        await db.SaveChangesAsync();
        await notes.Add(item.DisasterResponseId, item.Id, new NewItemNoteDto("Fan is loud", true), default);
        Assert.Equal(3, (await Problems()).Count(m => m.Ended == ""));
        // The current issue has a note, so the note is what gets marked fixed.
        Assert.IsType<ConflictObjectResult>(await notes.CurrentFixed(item.DisasterResponseId, item.Id, null, default));

        item.MaintenanceNote = "Lid is off";
        await db.SaveChangesAsync();
        Assert.Equal("Replaced", (await Problems()).Single(m => m.Problem == "Lid is bent").Ended);
        Assert.IsType<NoContentResult>(await notes.CurrentFixed(item.DisasterResponseId, item.Id, new(" Glued the lid "), default));

        var after = await Problems();
        Assert.Equal("Fan is loud", item.MaintenanceNote);
        // One entry, dated when it was typed, which keeps what was done.
        var lid = after.Single(m => m.Problem == "Lid is off");
        Assert.Equal(("Fixed", "Glued the lid", "admin@example.org"), (lid.Ended, lid.Done, lid.EndedBy));
        Assert.True(lid.AtUtc < lid.EndedAtUtc);
        Assert.Equal(after.Single(m => m.Problem == "Lid is bent").EndedAtUtc, lid.AtUtc);
        Assert.Equal(2, after.Count(m => m.Ended == ""));
    }

    [Fact]
    public async Task Scenario_248_what_was_done_is_kept_with_the_note_and_may_be_left_out()
    {
        var db = await SeededAsync();
        var item = await db.InventoryItems.FirstAsync(i => i.ItemNumber == SeedScenarios.LaptopAssetOnly);
        var current = new TestCurrentUser(AppRole.Admin, "admin@example.org");
        var notes = new ItemNotesController(db, new DrAccessScope(db, current), current);
        var dr = item.DisasterResponseId;
        await notes.Add(dr, item.Id, new NewItemNoteDto("Key missing", true), default);
        await notes.Add(dr, item.Id, new NewItemNoteDto("Fan is loud", true), default);
        var ids = await db.ItemNotes.Where(n => n.ItemId == item.Id).OrderBy(n => n.Id).Select(n => n.Id).ToListAsync();

        Assert.IsType<BadRequestObjectResult>(await notes.Fixed(dr, item.Id, ids[^2], new(new string('x', 501)), default));
        Assert.Null((await db.ItemNotes.FindAsync(ids[^2]))!.ResolvedAtUtc);
        await notes.Fixed(dr, item.Id, ids[^2], new(" Replaced the key "), default);
        await notes.Fixed(dr, item.Id, ids[^1], null, default);

        var found = ValueOf(await As(db, AppRole.Admin, "admin@example.org").Maintenance(dr, item.Id, default));
        Assert.Equal("Replaced the key", found.Single(m => m.Problem == "Key missing").Done);
        Assert.Equal("", found.Single(m => m.Problem == "Fan is loud").Done);
        Assert.Contains(ValueOf(await notes.Get(dr, item.Id, default)), n => n.Resolution == "Replaced the key");
    }

    [Fact]
    public async Task Scenario_244_clearing_the_problem_while_packing_closes_its_note()
    {
        var db = await SeededAsync();
        var item = await db.InventoryItems.FirstAsync(i => i.ItemNumber == "RTV-0002");
        var current = new TestCurrentUser(AppRole.Admin, "admin@example.org");
        var scope = new DrAccessScope(db, current);
        await new ItemNotesController(db, scope, current).Add(item.DisasterResponseId, item.Id, new NewItemNoteDto("Key missing", true), default);
        var held = await db.InventoryItems.Where(i => i.ParentCaseId == item.ParentCaseId).Select(i => i.Id).ToListAsync();
        var cases = new CasesController(db, scope, current, Microsoft.Extensions.Logging.Abstractions.NullLogger<CasesController>.Instance);

        ValueOf(await cases.SetContents(item.DisasterResponseId, item.ParentCaseId!.Value, new SetCaseContentsDto(held, Sealed: true, Maintenance: new() { [item.Id] = "" }), default));

        var problem = Assert.Single(ValueOf(await As(db, AppRole.Admin, "admin@example.org").Maintenance(item.DisasterResponseId, item.Id, default)));
        Assert.Equal(("Fixed", "admin@example.org"), (problem.Ended, problem.EndedBy));
    }

    [Fact]
    public async Task Scenario_245_the_issue_history_has_the_accessories_and_comments()
    {
        var (db, item) = await LaptopWithAPastAsync();
        var record = await db.IssueRecords.SingleAsync(r => r.ItemId == item.Id);
        (record.Accessories, record.Comments) = ("Mouse", "Return: scuffed lid");
        await db.SaveChangesAsync();

        var issue = Assert.Single(ValueOf(await As(db, AppRole.Admin, "admin@example.org").Issues(item.DisasterResponseId, item.Id, default)));

        Assert.Equal(("Mouse", "Return: scuffed lid"), (issue.Accessories, issue.Comments));
        Assert.NotNull(issue.ReturnedAtUtc);
    }

    [Fact]
    public async Task Scenario_246_every_item_has_every_history()
    {
        var db = await SeededAsync();
        var history = As(db, AppRole.Admin, "admin@example.org");

        foreach (var item in await db.InventoryItems.AsNoTracking().ToListAsync())
        {
            Assert.NotEmpty(ValueOf(await history.Get(item.DisasterResponseId, item.Id, default)));
            var places = ValueOf(await history.Places(item.DisasterResponseId, item.Id, default));
            Assert.Equal(item.LocationId is not null, places.Count > 0 && places[0].UntilUtc is null);
            Assert.NotNull(ValueOf(await history.Drs(item.DisasterResponseId, item.Id, default)));
            var open = ValueOf(await history.Maintenance(item.DisasterResponseId, item.Id, default)).Where(m => m.Ended == "").Select(m => m.Problem);
            Assert.Equal(item.MaintenanceNote.Length > 0, open.Contains(item.MaintenanceNote));
        }
    }

    [Theory]
    [InlineData(AppRole.Viewer, SeedScenarios.TornadoDr, true)]
    [InlineData(AppRole.FullAccess, SeedScenarios.TornadoDr, true)]
    [InlineData(AppRole.DrUser, SeedScenarios.WildfireDr, false)]
    public async Task Scenario_247_the_DR_and_maintenance_histories_are_refused_like_the_rest(AppRole role, string dr, bool forbidden)
    {
        var db = await SeededAsync();
        var item = await db.InventoryItems.FirstAsync(i => i.DisasterResponse!.DrNumber == dr);
        var history = As(db, role, "dr.user@example.org");

        foreach (var result in new[] { (await history.Drs(item.DisasterResponseId, item.Id, default)).Result, (await history.Maintenance(item.DisasterResponseId, item.Id, default)).Result })
            Assert.Equal(forbidden ? StatusCodes.Status403Forbidden : StatusCodes.Status404NotFound, Assert.IsType<IStatusCodeActionResult>(result, exactMatch: false).StatusCode);
    }

    [Fact]
    public async Task Scenario_111_an_item_is_not_found_under_another_DR()
    {
        var db = await SeededAsync();
        var item = await db.InventoryItems.FirstAsync();
        var other = await db.DisasterResponses.FirstAsync(d => d.Id != item.DisasterResponseId);

        Assert.IsType<NotFoundResult>((await As(db, AppRole.Admin, "admin@example.org").Get(other.Id, item.Id, default)).Result);
    }
}
