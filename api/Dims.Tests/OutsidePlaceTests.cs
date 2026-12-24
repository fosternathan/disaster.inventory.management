using Dims.Api.Controllers;
using Dims.Application.Abstractions;
using Dims.Application.Dtos;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;

namespace Dims.Tests;

// Scenarios 155 to 157 in docs/test-scenarios.md.
public class OutsidePlaceTests
{
    private static int? StatusOf(IActionResult? result) => (result as ObjectResult)?.StatusCode ?? (result as StatusCodeResult)?.StatusCode;

    private static async Task<(ApplicationDbContext Db, int Tornado, int Wildfire)> SeededAsync()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        var drs = await db.DisasterResponses.ToDictionaryAsync(d => d.DrNumber, d => d.Id);
        return (db, drs[SeedScenarios.TornadoDr], drs[SeedScenarios.WildfireDr]);
    }

    private static OutsidePlacesController Places(ApplicationDbContext db, AppRole role = AppRole.Admin) =>
        new(db, new TestCurrentUser(role), NullLogger<OutsidePlacesController>.Instance);

    private static ShipmentsController Shipments(ApplicationDbContext db, AppRole role = AppRole.Admin)
    {
        var current = new TestCurrentUser(role);
        return new ShipmentsController(db, new DrAccessScope(db, current), current, NullLogger<ShipmentsController>.Instance);
    }

    private static InventoryController Inventory(ApplicationDbContext db)
    {
        var current = new TestCurrentUser(AppRole.Admin);
        return new InventoryController(db, new DrAccessScope(db, current), current, NullLogger<InventoryController>.Instance);
    }

    [Fact]
    public async Task Scenario_155_a_DR_ships_only_to_places_listed_on_it_and_new_DRs_list_none()
    {
        var (db, tornado, wildfire) = await SeededAsync();
        var all = (await Places(db).GetAll(default)).Value!;
        var microsoft = all.Single(p => p.Code == SeedScenarios.OutsideVendorPlace);
        var chapter = all.Single(p => p.Code == SeedScenarios.OutsideChapterPlace);
        Assert.Equal([tornado], microsoft.DisasterResponseIds);
        Assert.Empty(chapter.DisasterResponseIds);
        Assert.Equal(SeedScenarios.SentOutsideItem, Assert.Single(microsoft.Items).ItemNumber);

        var listed = await db.Locations.Where(l => l.DisasterResponseId == null && !l.IsLogisticsCenter && db.DrOutsidePlaces.Any(p => p.LocationId == l.Id && p.DisasterResponseId == wildfire)).CountAsync();
        Assert.Equal(0, listed);

        Assert.Equal(204, StatusOf(await Places(db).SetListed(chapter.Id, wildfire, default)));
        Assert.Contains((await Places(db).GetAll(default)).Value!.Single(p => p.Id == chapter.Id).DisasterResponseIds, id => id == wildfire);
        Assert.Equal(403, StatusOf((await Places(db, AppRole.DrUser).GetAll(default)).Result));
        Assert.Equal(403, StatusOf(await Places(db, AppRole.Viewer).SetListed(chapter.Id, tornado, default)));
    }

    [Fact]
    public async Task Scenario_156_what_is_shipped_to_an_outside_place_leaves_the_DRs_inventory()
    {
        var (db, tornado, _) = await SeededAsync();
        var place = await db.Locations.SingleAsync(l => l.Code == SeedScenarios.OutsideVendorPlace);
        var box = await db.InventoryItems.FirstAsync(i => i.DisasterResponseId == tornado && i.ItemType!.IsCase && i.Status == ItemStatus.InStock && i.ParentCaseId == null
            && i.Location!.DisasterResponseId == tornado && db.InventoryItems.Any(c => c.ParentCaseId == i.Id && c.Status == ItemStatus.InStock)
            && !db.ShipmentCases.Any(s => s.CaseItemId == i.Id && !s.IsReceived));
        var create = new CreateShipmentDto(box.LocationId!.Value, place.Id, [new ShipCaseDto(box.Id, "1Z-OUT")]);
        var draft = ((await Shipments(db).Create(tornado, create, default)).Result as ObjectResult)!.Value as ShipmentDetailDto;
        var holds = draft!.Cases[0].Items.Select(i => i.ItemId).ToList();

        var sent = (await Shipments(db).Ship(tornado, draft.Shipment.Id, new ShipShipmentDto(null, [new ShipCaseContentsDto(draft.Cases[0].Id, holds)]), default)).Value!;

        Assert.Equal(ShipmentStatus.Received, sent.Shipment.Status);
        Assert.All(await db.InventoryItems.Where(i => holds.Contains(i.Id) || i.Id == box.Id).ToListAsync(),
            i => Assert.Equal((ItemStatus.ReturnedToVendor, (int?)place.Id), (i.Status, i.LocationId)));
        Assert.DoesNotContain((await Inventory(db).GetAll(tornado, null, null, null, null, null, false, default)).Value!, i => i.Id == box.Id || holds.Contains(i.Id));
    }

    [Fact]
    public async Task Scenario_157_only_the_center_brings_equipment_back_into_a_DR()
    {
        var (db, _, wildfire) = await SeededAsync();
        var item = await db.InventoryItems.SingleAsync(i => i.ItemNumber == SeedScenarios.SentOutsideItem);
        var place = item.LocationId!.Value;
        var shelf = await db.Locations.FirstAsync(l => l.DisasterResponseId == wildfire);
        var request = new OutsidePlacesController.ReturnToDrDto([item.Id], wildfire, shelf.Id);

        Assert.Equal(403, StatusOf(await Places(db, AppRole.DrUser).ReturnToDr(place, request, default)));
        Assert.Equal(204, StatusOf(await Places(db, AppRole.Logistics).ReturnToDr(place, request, default)));
        Assert.Equal((wildfire, ItemStatus.InStock, (int?)shelf.Id), (item.DisasterResponseId, item.Status, item.LocationId));
    }
}
