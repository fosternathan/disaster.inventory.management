using Dims.Api.Controllers;
using Dims.Application.Dtos;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;

namespace Dims.Tests;

// Scenarios 206, 207, 208, 210, 211 and 217 in docs/test-scenarios.md.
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
    public async Task Scenario_206_every_open_DR_has_the_dashboard_tiles_colored_by_its_own_stock()
    {
        var db = await SeededAsync();

        var drs = await DashboardAsync(db);

        var tornado = drs.Single(d => d.DrNumber == SeedScenarios.TornadoDr);
        Assert.Equal(["Cell Phones", "Hotspots", "Laptops", "Printers", "Radios", "Tablets"], tornado.Tiles!.Select(t => t.Name));
        var laptops = tornado.Tiles!.Single(t => t.Name == "Laptops");
        Assert.Equal(await db.InventoryItems.CountAsync(i => i.DisasterResponseId == tornado.Id && i.ItemType!.ItemGroup!.Name == "Laptops"
            && i.IsActive && !i.NationalControl && i.Status == ItemStatus.InStock), laptops.InStock);
        Assert.Equal(await db.InventoryItems.CountAsync(i => i.DisasterResponseId == tornado.Id && i.ItemType!.ItemGroup!.Name == "Laptops"
            && i.IsActive && !i.NationalControl && i.Status == ItemStatus.Issued), laptops.Issued);
        Assert.Equal(("#d13438", (int?)100), (laptops.Color, laptops.Below)); // under both levels: the lowest wins
        Assert.Equal((StockTiles.Ample, (int?)null), (tornado.Tiles!.Single(t => t.Name == "Printers").Color, tornado.Tiles!.Single(t => t.Name == "Printers").Below));
        // No levels: green while there is any, red when there is none.
        Assert.Equal((StockTiles.Ample, (int?)null), (tornado.Tiles!.Single(t => t.Name == "Tablets").Color, tornado.Tiles!.Single(t => t.Name == "Tablets").Below));
        var radios = tornado.Tiles!.Single(t => t.Name == "Radios"); // its only radio went back to the warehouse
        Assert.Equal((0, "#d13438", (int?)1), (radios.InStock, radios.Color, radios.Below));
    }

    private static async Task ReceiveAsync(ApplicationDbContext db, string caseNumber)
    {
        var admin = new TestCurrentUser(AppRole.Admin);
        var coming = await db.ShipmentCases.Include(c => c.Shipment).Include(c => c.Items).SingleAsync(c => c.CaseItem!.ItemNumber == caseNumber && !c.IsReceived);
        var result = await new ShipmentsController(db, new DrAccessScope(db, admin), admin, NullLogger<ShipmentsController>.Instance)
            .Receive(coming.Shipment!.DisasterResponseId, coming.ShipmentId, coming.Id, new ReceiveCaseDto(coming.Items.Select(i => i.ItemId).ToList()), default);
        Assert.NotNull(result.Value);
    }

    [Fact]
    public async Task Scenario_217_equipment_sent_back_is_the_warehouses_stock_once_it_is_received_there()
    {
        var db = await SeededAsync();
        var admin = new TestCurrentUser(AppRole.Admin);
        async Task<(DrSummaryDto Dr, int Laptops, int Sitrep, int Warehouse)> NowAsync()
        {
            var overview = (await new OverviewController(db, new DrAccessScope(db, admin), admin).Get(default)).Value!;
            var dr = overview.DisasterResponses.Single(d => d.DrNumber == SeedScenarios.TornadoDr);
            return (dr, dr.Tiles!.Single(t => t.Name == "Laptops").InStock,
                (await SitReps(db, admin).Tiles(dr.Id, default)).Value!.Single(t => t.Name == "Laptops").InStock,
                overview.Warehouses[0].Tiles!.Single(t => t.Name == "Laptops").InStock);
        }
        var before = await NowAsync();
        Assert.Equal(before.Dr.InStock + before.Dr.Issued, before.Dr.Items); // nothing on its way is counted

        await ReceiveAsync(db, SeedScenarios.ReturnCase);

        var after = await NowAsync();
        Assert.Equal((before.Laptops, before.Sitrep, before.Warehouse + 2), (after.Laptops, after.Sitrep, after.Warehouse));
        Assert.Equal((before.Dr.InStock, before.Dr.Items), (after.Dr.InStock, after.Dr.Items));
        Assert.Equal(before.Dr.Types!.Select(t => t.InStock), after.Dr.Types!.Select(t => t.InStock));
    }

    [Fact]
    public async Task Scenario_217_a_kind_gets_a_tile_when_it_first_arrives_and_keeps_it_when_it_runs_out()
    {
        var db = await SeededAsync();
        var networking = await db.ItemGroups.SingleAsync(g => g.Name == "Networking"); // the routers in the kit on its way
        networking.ShowOnDashboard = true;
        await db.SaveChangesAsync();
        async Task<StockTileDto?> TileAsync(string dr) => (await DashboardAsync(db)).Single(d => d.DrNumber == dr).Tiles!.SingleOrDefault(t => t.Name == "Networking");

        Assert.Null(await TileAsync(SeedScenarios.TornadoDr)); // still on the truck
        await ReceiveAsync(db, SeedScenarios.PartialOnTruckCase);
        Assert.Equal(2, (await TileAsync(SeedScenarios.TornadoDr))!.InStock);
        Assert.Null(await TileAsync(SeedScenarios.WildfireDr));

        // The kit goes to the wildfire DR and is recorded there from then on; the tornado DR has run out.
        var wildfire = await db.DisasterResponses.SingleAsync(d => d.DrNumber == SeedScenarios.WildfireDr);
        var there = await db.Locations.FirstAsync(l => l.DisasterResponseId == wildfire.Id);
        var kit = await db.InventoryItems.SingleAsync(i => i.ItemNumber == SeedScenarios.PartialOnTruckCase);
        var routers = await db.InventoryItems.Where(i => i.ParentCaseId == kit.Id).ToListAsync();
        db.Shipments.Add(new Shipment
        {
            DisasterResponseId = wildfire.Id,
            FromDisasterResponseId = kit.DisasterResponseId,
            FromLocationId = kit.LocationId!.Value,
            ToLocationId = there.Id,
            ShippedAtUtc = DateTime.UtcNow,
            Cases = [new ShipmentCase { CaseItemId = kit.Id, IsShipped = true, Items = [.. routers.Select(r => new ShipmentCaseItem { ItemId = r.Id })] }],
        });
        foreach (var item in routers.Append(kit)) (item.DisasterResponseId, item.Status, item.LocationId) = (wildfire.Id, ItemStatus.InTransit, null);
        await db.SaveChangesAsync();

        Assert.Equal((0, (int?)1), ((await TileAsync(SeedScenarios.TornadoDr))!.InStock, (await TileAsync(SeedScenarios.TornadoDr))!.Below));
        Assert.Null(await TileAsync(SeedScenarios.WildfireDr));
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
        Assert.Equal(await db.ItemGroups.Where(g => g.ShowOnDashboard).OrderBy(g => g.Name).Select(g => g.Name).ToListAsync(), warehouse.Tiles!.Select(t => t.Name));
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
        var dr = (await DashboardAsync(db)).Single(d => d.DrNumber == SeedScenarios.TornadoDr);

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
        async Task<List<StockTileDto>> TilesAsync() => (await SitReps(db, new TestCurrentUser(AppRole.Admin)).Tiles(closed, default)).Value!;
        Assert.Empty(await TilesAsync()); // everything left is on the warehouse's shelf
        var laptop = await db.InventoryItems.FirstAsync(i => i.DisasterResponseId == closed && i.Location!.IsLogisticsCenter && i.ItemType!.ItemGroup!.Name == "Laptops");
        laptop.LocationId = await db.Locations.Where(l => l.DisasterResponseId == closed).Select(l => l.Id).FirstAsync();
        await db.SaveChangesAsync();
        var tile = Assert.Single(await TilesAsync());
        Assert.Equal(("Laptops", 1), (tile.Name, tile.InStock));
    }
}
