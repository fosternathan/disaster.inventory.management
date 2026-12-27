using Dims.Api.Controllers;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;

namespace Dims.Tests;

// Scenarios 198 and 199 in docs/test-scenarios.md.
public class CountSheetTests
{
    private static async Task<(ApplicationDbContext Db, int Tornado, int Wildfire, int Closet)> SeededAsync()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        var tornado = await db.DisasterResponses.Where(d => d.DrNumber == SeedScenarios.TornadoDr).Select(d => d.Id).SingleAsync();
        var wildfire = await db.DisasterResponses.Where(d => d.DrNumber == SeedScenarios.WildfireDr).Select(d => d.Id).SingleAsync();
        var closet = await db.Locations.Where(l => l.DisasterResponseId == tornado && l.Code == "CLOSET").Select(l => l.Id).SingleAsync();
        return (db, tornado, wildfire, closet);
    }

    private static CountsController Counts(ApplicationDbContext db, AppRole role = AppRole.DrUser)
    {
        var current = new TestCurrentUser(role, "dr.user@example.org");
        return new CountsController(db, new DrAccessScope(db, current), current, NullLogger<CountsController>.Instance);
    }

    [Fact]
    public async Task Scenario_198_the_sheet_lists_what_is_held_at_the_location_and_nothing_else()
    {
        var (db, tornado, _, closet) = await SeededAsync();
        var here = await db.InventoryItems.Where(i => i.LocationId == closet && i.Status == ItemStatus.InStock && i.IsActive).Select(i => i.ItemNumber).ToListAsync();
        var elsewhere = await db.InventoryItems.Where(i => i.DisasterResponseId == tornado && i.LocationId != closet).Select(i => i.ItemNumber).FirstAsync();

        var file = Assert.IsType<FileContentResult>(await Counts(db).Sheet(tornado, closet, default));
        var text = System.Text.Encoding.Latin1.GetString(file.FileContents);

        Assert.Equal("application/pdf", file.ContentType);
        Assert.NotEmpty(here);
        Assert.All(here, number => Assert.Contains($"({number})", text));
        Assert.DoesNotContain($"({elsewhere})", text);
        Assert.Contains("Found here but not listed", text);
    }

    [Fact]
    public async Task Scenario_199_a_location_of_another_DR_gives_no_sheet()
    {
        var (db, tornado, wildfire, closet) = await SeededAsync();

        Assert.IsType<NotFoundResult>(await Counts(db, AppRole.Admin).Sheet(wildfire, closet, default));
        Assert.IsType<NotFoundResult>(await Counts(db).Sheet(wildfire, closet, default));
        Assert.IsType<FileContentResult>(await Counts(db, AppRole.Viewer).Sheet(tornado, closet, default));
    }
}
