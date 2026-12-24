using Dims.Api.Controllers;
using Dims.Application.Dtos;
using Dims.Domain.Enums;
using Dims.Infrastructure.Services;
using Dims.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;

namespace Dims.Tests;

// Scenarios 152 and 153 in docs/test-scenarios.md.
public class NationalControlTests
{
    private static int? StatusOf<T>(ActionResult<T> result) => (result.Result as ObjectResult)?.StatusCode ?? (result.Result as StatusCodeResult)?.StatusCode;

    private static async Task<(ApplicationDbContext Db, int Dr, int Warehouse, Domain.Entities.InventoryItem Item)> SeededAsync()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        var dr = await db.DisasterResponses.Where(d => d.DrNumber == SeedScenarios.TornadoDr).Select(d => d.Id).SingleAsync();
        var warehouse = await db.Locations.Where(l => l.IsLogisticsCenter).Select(l => l.Id).SingleAsync();
        var item = await db.InventoryItems.FirstAsync(i => i.DisasterResponseId == dr && i.Status == ItemStatus.InStock && i.ParentCaseId == null
            && !i.ItemType!.IsCase && !i.ItemType.NameRequiredForIssue && i.LocationId != warehouse);
        return (db, dr, warehouse, item);
    }

    private static IssuesController Issues(ApplicationDbContext db, AppRole role = AppRole.Admin)
    {
        var current = new TestCurrentUser(role);
        return new IssuesController(db, new DrAccessScope(db, current), current, NullLogger<IssuesController>.Instance);
    }

    private static InventoryController Inventory(ApplicationDbContext db)
    {
        var current = new TestCurrentUser(AppRole.Admin);
        return new InventoryController(db, new DrAccessScope(db, current), current, NullLogger<InventoryController>.Instance);
    }

    [Fact]
    public async Task Scenario_152_equipment_is_issued_at_the_warehouse_listed_there_and_returned_there()
    {
        var (db, dr, warehouse, item) = await SeededAsync();
        item.LocationId = warehouse;
        await db.SaveChangesAsync();

        var issued = (await Issues(db, AppRole.Logistics).Issue(dr, new IssueItemsDto([item.Id], warehouse, "DisasterServicesTechnology", ActivityCode: "Communications"), default)).Value!;
        var listed = (await Inventory(db).GetById(dr, item.Id, default)).Value!;
        Assert.Equal((ItemStatus.Issued, (await db.Locations.FindAsync(warehouse))!.Name), (listed.Status, listed.LocationName));
        var back = await Issues(db, AppRole.Logistics).Return(dr, new ReturnItemsDto([issued[0].Id], warehouse), default);

        Assert.NotNull(back.Value![0].ReturnedAtUtc);
        Assert.Equal((ItemStatus.InStock, (int?)warehouse), (item.Status, item.LocationId));
    }

    [Fact]
    public async Task Scenario_153_issued_equipment_moves_to_national_control_and_leaves_the_DRs_inventory()
    {
        var (db, dr, warehouse, item) = await SeededAsync();
        var hq = item.LocationId!.Value;
        var issued = (await Issues(db).Issue(dr, new IssueItemsDto([item.Id], hq, "DisasterServicesTechnology", ActivityCode: "Communications"), default)).Value!;
        var records = new ReturnItemsDto([issued[0].Id], warehouse);

        Assert.Equal(403, StatusOf(await Issues(db, AppRole.Viewer).ToNational(dr, records, default)));
        Assert.Equal(400, StatusOf(await Issues(db).ToNational(dr, records with { LocationId = hq }, default)));
        Assert.Equal(warehouse, (await Issues(db, AppRole.Logistics).ToNational(dr, records, default)).Value![0].LocationId);

        Assert.True(item.NationalControl);
        Assert.Equal(ItemStatus.Issued, item.Status);
        Assert.DoesNotContain((await Inventory(db).GetAll(dr, null, null, null, null, null, false, default)).Value!, i => i.Id == item.Id);
        Assert.Contains((await Inventory(db).GetAcrossDrs(null, null, null, false, default)).Value!, i => i.Id == item.Id);
    }
}
