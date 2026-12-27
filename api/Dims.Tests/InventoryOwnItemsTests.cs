using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Dims.Api.Controllers;
using Dims.Application.Dtos;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using static Dims.Infrastructure.Persistence.SeedScenarios;
using static Dims.Tests.Results;

namespace Dims.Tests;

/// <summary>Everyone can view inventory; anyone on the DR can change its items; items in a warehouse need warehouse access (scenarios 70 to 72).</summary>
public class InventoryWarehouseAccessTests
{
    private static async Task<(ApplicationDbContext Db, int Tornado)> SeededAsync()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        return (db, await db.DisasterResponses.Where(d => d.DrNumber == TornadoDr).Select(d => d.Id).SingleAsync());
    }

    private static InventoryController Inventory(ApplicationDbContext db, AppRole role, string user = "dr.user@example.org")
    {
        var current = new TestCurrentUser(role, user);
        return new InventoryController(db, new DrAccessScope(db, current), current, NullLogger<InventoryController>.Instance);
    }

    private static Task<InventoryItem> LooseItemAsync(ApplicationDbContext db, int dr) => db.InventoryItems
        .Where(i => i.DisasterResponseId == dr && i.Status == ItemStatus.InStock && i.IsActive && i.ParentCaseId == null && !i.ItemType!.IsCase && i.LocationId != null)
        .OrderBy(i => i.Id).FirstAsync();

    private static UpsertInventoryItemDto Edited(InventoryItem i) =>
        new(i.ItemNumber, i.ItemTypeId, Description: "Edited in a test", ParentCaseId: i.ParentCaseId, LocationId: i.LocationId);

    private static async Task AtWarehouseAsync(ApplicationDbContext db, InventoryItem item)
    {
        item.LocationId = (await db.Locations.SingleAsync(l => l.IsLogisticsCenter)).Id;
        await db.SaveChangesAsync();
    }

    [Fact]
    public async Task Scenario_70_a_DR_user_can_edit_retire_and_bring_back_the_DRs_own_items()
    {
        var (db, tornado) = await SeededAsync();
        var item = await LooseItemAsync(db, tornado);
        // Not from a national vendor, so it belongs to this DR alone.
        item.VendorId = null;
        await db.SaveChangesAsync();
        var drUser = Inventory(db, AppRole.DrUser);

        Assert.True(ValueOf(await drUser.GetById(tornado, item.Id, default)).CanModify);
        Assert.Equal("Edited in a test", ValueOf(await drUser.Update(tornado, item.Id, Edited(item), default)).Description);
        Assert.False(ValueOf(await drUser.Retire(tornado, item.Id, default)).IsActive);
        Assert.True(ValueOf(await drUser.Reactivate(tornado, item.Id, default)).IsActive);
    }

    [Fact]
    public async Task Scenario_71_a_DR_user_cannot_edit_retire_or_bring_back_an_item_in_a_warehouse()
    {
        var (db, tornado) = await SeededAsync();
        var item = await LooseItemAsync(db, tornado);
        await AtWarehouseAsync(db, item);
        var drUser = Inventory(db, AppRole.DrUser);

        var dto = ValueOf(await drUser.GetById(tornado, item.Id, default));
        Assert.True(dto.InWarehouse);
        Assert.False(dto.CanModify);
        Assert.Equal(403, StatusOf(await drUser.Update(tornado, item.Id, Edited(item), default)));
        Assert.Equal(403, StatusOf(await drUser.Retire(tornado, item.Id, default)));
        Assert.Equal(403, StatusOf(await drUser.Reactivate(tornado, item.Id, default)));
        Assert.True((await db.InventoryItems.AsNoTracking().SingleAsync(i => i.Id == item.Id)).IsActive);
    }

    [Theory]
    [InlineData(AppRole.Logistics)]
    [InlineData(AppRole.FullAccess)]
    [InlineData(AppRole.Admin)]
    public async Task Scenario_72_users_with_warehouse_access_can_change_items_in_the_warehouse(AppRole role)
    {
        var (db, tornado) = await SeededAsync();
        var item = await LooseItemAsync(db, tornado);
        await AtWarehouseAsync(db, item);
        var controller = Inventory(db, role);

        Assert.True(ValueOf(await controller.GetById(tornado, item.Id, default)).CanModify);
        Assert.Equal("Edited in a test", ValueOf(await controller.Update(tornado, item.Id, Edited(item), default)).Description);
        Assert.False(ValueOf(await controller.Retire(tornado, item.Id, default)).IsActive);
        Assert.True(ValueOf(await controller.Reactivate(tornado, item.Id, default)).IsActive);
    }

    [Theory]
    [InlineData(AppRole.Viewer)]
    [InlineData(AppRole.DrUser)]
    [InlineData(AppRole.Logistics)]
    [InlineData(AppRole.FullAccess)]
    [InlineData(AppRole.Admin)]
    public async Task Everyone_who_reaches_the_DR_can_view_its_inventory(AppRole role)
    {
        var (db, tornado) = await SeededAsync();
        var list = ValueOf(await Inventory(db, role).GetAll(tornado, null, null, null, null, null, false, default));
        Assert.NotEmpty(list);
    }
}
