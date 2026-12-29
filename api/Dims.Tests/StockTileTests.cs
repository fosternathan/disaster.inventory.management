using Dims.Api.Controllers;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Tests;

// Scenarios 206, 207, 208, 210 and 211 in docs/test-scenarios.md.
public class StockTileTests
{
    private static async Task<ApplicationDbContext> SeededAsync()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        return db;
    }

    private static async Task<List<DrSummaryDto>> DashboardAsync(ApplicationDbContext db, TestCurrentUser? user = null)
    {
        user ??= new TestCurrentUser(AppRole.Admin);
        return (await new OverviewController(db, new DrAccessScope(db, user), user).Get(default)).Value!.DisasterResponses;
    }

    private static SitRepsController SitReps(ApplicationDbContext db, TestCurrentUser user) => new(db, new DrAccessScope(db, user), user);

    [Fact]
    public async Task Scenario_206_every_open_DR_has_the_dashboard_tiles_coloured_by_its_own_stock()
    {
        var db = await SeededAsync();

        var drs = await DashboardAsync(db);

        var expected = await db.ItemGroups.Where(g => g.ShowOnDashboard).OrderBy(g => g.Name).Select(g => g.Name).ToListAsync();
        Assert.All(drs, d => Assert.Equal(expected, d.Tiles!.Select(t => t.Name)));
        var tornado = drs.Single(d => d.DrNumber == SeedScenarios.TornadoDr);
        var laptops = tornado.Tiles!.Single(t => t.Name == "Laptops");
        Assert.Equal(await db.InventoryItems.CountAsync(i => i.DisasterResponseId == tornado.Id && i.ItemType!.ItemGroup!.Name == "Laptops"
            && i.IsActive && !i.NationalControl && i.Status == ItemStatus.InStock), laptops.InStock);
        Assert.Equal(await db.InventoryItems.CountAsync(i => i.DisasterResponseId == tornado.Id && i.ItemType!.ItemGroup!.Name == "Laptops"
            && i.IsActive && !i.NationalControl && i.Status == ItemStatus.Issued), laptops.Issued);
        Assert.Equal(("#d13438", (int?)100), (laptops.Color, laptops.Below)); // under both levels: the lowest wins
        Assert.Equal((StockTiles.Ample, (int?)null), (tornado.Tiles!.Single(t => t.Name == "Printers").Color, tornado.Tiles!.Single(t => t.Name == "Printers").Below));
        // No levels: green while there is any, red when there is none.
        Assert.Equal((StockTiles.Ample, (int?)null), (tornado.Tiles!.Single(t => t.Name == "Tablets").Color, tornado.Tiles!.Single(t => t.Name == "Tablets").Below));
        var satellites = tornado.Tiles!.Single(t => t.Name == "Satellites");
        Assert.Equal((0, "#d13438", (int?)1), (satellites.InStock, satellites.Color, satellites.Below));
    }

    [Fact]
    public async Task Scenario_206_stock_equal_to_a_level_is_not_below_it()
    {
        var db = await SeededAsync();
        async Task<StockTileDto> LaptopsAsync() => (await DashboardAsync(db)).Single(d => d.DrNumber == SeedScenarios.TornadoDr).Tiles!.Single(t => t.Name == "Laptops");
        var (id, stock) = ((await LaptopsAsync()).ItemGroupId, (await LaptopsAsync()).InStock);
        var groups = new ItemGroupsController(db);

        await groups.SetTile(id, new ItemGroupTileDto(true, true, [new(stock, "#D13438"), new(stock + 1, "#ffb900")]), default);
        Assert.Equal(("#ffb900", (int?)stock + 1), ((await LaptopsAsync()).Color, (await LaptopsAsync()).Below));
        await groups.SetTile(id, new ItemGroupTileDto(true, true, [new(stock, "#D13438")]), default);
        Assert.Equal(StockTiles.Ample, (await LaptopsAsync()).Color);
    }

    [Fact]
    public async Task Scenario_211_a_warehouse_has_the_dashboard_tiles_for_what_is_on_its_shelves()
    {
        var db = await SeededAsync();
        var admin = new TestCurrentUser(AppRole.Admin);

        var overview = (await new OverviewController(db, new DrAccessScope(db, admin), admin).Get(default)).Value!;

        var warehouse = Assert.Single(overview.Warehouses);
        Assert.Equal(overview.DisasterResponses[0].Tiles!.Select(t => t.Name), warehouse.Tiles!.Select(t => t.Name));
        foreach (var tile in warehouse.Tiles!)
            Assert.Equal((await db.InventoryItems.CountAsync(i => i.LocationId == warehouse.Id && i.ItemType!.ItemGroupId == tile.ItemGroupId
                && i.IsActive && i.Status == ItemStatus.InStock), (int?)null), (tile.InStock, tile.Issued));
        // The sample cases LFC-C01 and LFC-C02: laptops under both levels, hot spots with no levels.
        Assert.Equal((3, "#d13438"), (warehouse.Tiles!.Single(t => t.Name == "Laptops").InStock, warehouse.Tiles!.Single(t => t.Name == "Laptops").Color));
        Assert.Equal((5, StockTiles.Ample), (warehouse.Tiles!.Single(t => t.Name == "Hotspots").InStock, warehouse.Tiles!.Single(t => t.Name == "Hotspots").Color));
    }

    [Fact]
    public async Task Scenario_207_the_SitRep_has_its_own_tiles_for_that_DR()
    {
        var db = await SeededAsync();
        var admin = new TestCurrentUser(AppRole.Admin);
        var dr = (await DashboardAsync(db)).Single(d => d.DrNumber == SeedScenarios.WildfireDr);

        var sitrep = (await SitReps(db, admin).Tiles(dr.Id, default)).Value!;

        Assert.Contains(sitrep, t => t.Name == "GPS");
        Assert.DoesNotContain(sitrep, t => t.Name == "Radios");
        Assert.Contains(dr.Tiles!, t => t.Name == "Radios");
        Assert.DoesNotContain(dr.Tiles!, t => t.Name == "GPS");
        Assert.Equal(dr.Tiles!.Single(t => t.Name == "Laptops"), sitrep.Single(t => t.Name == "Laptops"));
    }

    [Fact]
    public async Task Scenario_208_bad_levels_are_refused_and_a_tile_can_be_taken_off()
    {
        var db = await SeededAsync();
        var groups = new ItemGroupsController(db);
        var laptops = (await groups.GetAll(default)).Value!.Single(g => g.Name == "Laptops");
        Assert.Equal([200, 100], laptops.Levels.Select(l => l.Below));

        foreach (List<StockLevelDto> bad in new List<StockLevelDto>[]
                 { [new(0, "#ffb900")], [new(10001, "#ffb900")], [new(5, "red")], [new(5, null)], [new(5, "#ffb900"), new(5, "#d13438")],
                   [.. Enumerable.Range(1, 3).Select(n => new StockLevelDto(n, "#ffb900"))] })
            Assert.IsType<BadRequestObjectResult>(await groups.SetTile(laptops.Id, new ItemGroupTileDto(true, true, bad), default));
        Assert.IsType<NotFoundResult>(await groups.SetTile(-1, new ItemGroupTileDto(true, true, null), default));

        Assert.IsType<NoContentResult>(await groups.SetTile(laptops.Id, new ItemGroupTileDto(false, true, null), default));
        Assert.All(await DashboardAsync(db), d => Assert.DoesNotContain(d.Tiles!, t => t.Name == "Laptops"));
        Assert.Empty((await groups.GetAll(default)).Value!.Single(g => g.Name == "Laptops").Levels);
        foreach (var action in new[] { nameof(ItemGroupsController.GetAll), nameof(ItemGroupsController.SetTile) })
            Assert.Equal(Dims.Api.Auth.Policies.Admin, PolicyAssert.PolicyOf(typeof(ItemGroupsController), action));
    }

    [Fact]
    public async Task Scenario_210_a_DR_user_sees_only_their_own_tiles_and_none_of_the_SitReps()
    {
        var db = await SeededAsync();
        var user = new TestCurrentUser(AppRole.DrUser, "dr.user@example.org");
        var mine = await db.DisasterResponseUsers.Where(u => u.UserEmail == "dr.user@example.org" && u.DisasterResponse!.Status == DisasterResponseStatus.Open).Select(u => u.DisasterResponseId).ToListAsync();

        Assert.Equal(mine.Order(), (await DashboardAsync(db, user)).Select(d => d.Id).Order());
        Assert.Equal(403, ((ObjectResult)(await SitReps(db, user).Tiles(mine[0], default)).Result!).StatusCode);
        var other = await db.DisasterResponses.Where(d => !mine.Contains(d.Id)).Select(d => d.Id).FirstAsync();
        Assert.IsType<NotFoundResult>((await SitReps(db, user).Tiles(other, default)).Result);
    }

    [Fact]
    public async Task Scenario_210_a_closed_DR_is_off_the_dashboard_and_its_SitRep_shows_only_what_it_still_has()
    {
        var db = await SeededAsync();

        var closed = await db.DisasterResponses.Where(d => d.Status == DisasterResponseStatus.Closed).Select(d => d.Id).FirstAsync();

        Assert.DoesNotContain(await DashboardAsync(db), d => d.Id == closed);
        var tiles = (await SitReps(db, new TestCurrentUser(AppRole.Admin)).Tiles(closed, default)).Value!;
        Assert.NotEmpty(tiles);
        Assert.All(tiles, t => Assert.True(t.InStock + t.Issued > 0));
    }
}
