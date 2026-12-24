using Dims.Api.Controllers;
using Dims.Application.Dtos;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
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
    [InlineData(AppRole.DrUser)]
    [InlineData(AppRole.Viewer)]
    [InlineData(AppRole.FullAccess)]
    public async Task Scenario_111_history_is_refused_to_other_roles(AppRole role)
    {
        var db = await SeededAsync();
        var item = await db.InventoryItems.FirstAsync();

        var result = await As(db, role, "dr.user@example.org").Get(item.DisasterResponseId, item.Id, default);

        Assert.Equal(StatusCodes.Status403Forbidden, Assert.IsType<StatusCodeResult>(result.Result).StatusCode);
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
