using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Dims.Api.Controllers;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using static Dims.Tests.Results;

namespace Dims.Tests;

/// <summary>The All DRs view: inventory and shipments across every DR the user can reach (scenarios 83 to 85).</summary>
public class AllDrsTests
{
    private static async Task<ApplicationDbContext> SeededAsync()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        return db;
    }

    private static (InventoryController Inventory, ShipmentsController Shipments) As(ApplicationDbContext db, AppRole role, string user)
    {
        var current = new TestCurrentUser(role, user);
        var scope = new DrAccessScope(db, current);
        return (new InventoryController(db, scope, current, NullLogger<InventoryController>.Instance),
            new ShipmentsController(db, scope, current, NullLogger<ShipmentsController>.Instance));
    }

    [Theory]
    [InlineData(AppRole.Admin)]
    [InlineData(AppRole.Logistics)]
    [InlineData(AppRole.Viewer)]
    public async Task Scenario_83_inventory_across_DRs_lists_every_DR_for_roles_that_see_all(AppRole role)
    {
        var db = await SeededAsync();
        var items = ValueOf(await As(db, role, "someone@example.org").Inventory.GetAcrossDrs(null, null, null, false, default));

        Assert.True(items.Select(i => i.DisasterResponseId).Distinct().Count() > 1);
        // Missing stock, and what has been sent to an outside place, is in no inventory.
        Assert.Equal(await db.InventoryItems.CountAsync(i => i.IsActive && i.Status != ItemStatus.Missing
            && !(i.Status == ItemStatus.ReturnedToVendor && i.LocationId != null)), items.Count);
    }

    [Fact]
    public async Task Scenario_218_equipment_back_at_the_warehouse_is_listed_only_with_every_DR_for_the_centers_staff()
    {
        var db = await SeededAsync();
        var radio = await db.InventoryItems.SingleAsync(i => i.ItemNumber == SeedScenarios.ReturnedToWarehouseRadio);
        async Task<bool> ListedAsync(AppRole role, bool includeWarehouse) =>
            ValueOf(await As(db, role, "dr.user@example.org").Inventory.GetAll(radio.DisasterResponseId, null, null, null, null, null, false, default, includeWarehouse)).Any(i => i.Id == radio.Id);

        Assert.False(await ListedAsync(AppRole.Admin, false));
        Assert.True(await ListedAsync(AppRole.Logistics, true)); // to issue from the warehouse
        Assert.False(await ListedAsync(AppRole.DrUser, true));
        Assert.True(ValueOf(await As(db, AppRole.Admin, "admin@example.org").Inventory.GetAcrossDrs(null, null, null, false, default)).Single(i => i.Id == radio.Id).InWarehouse);
        Assert.DoesNotContain(ValueOf(await As(db, AppRole.DrUser, "dr.user@example.org").Inventory.GetAcrossDrs(null, null, null, false, default)), i => i.Id == radio.Id);
    }

    [Fact]
    public async Task Scenario_84_a_DR_user_sees_only_the_DRs_they_are_on_in_the_all_view()
    {
        var db = await SeededAsync();
        var mine = await db.DisasterResponseUsers.Where(u => u.UserEmail == "dr.user@example.org").Select(u => u.DisasterResponseId).ToListAsync();
        var (inventory, shipments) = As(db, AppRole.DrUser, "dr.user@example.org");

        Assert.All(ValueOf(await inventory.GetAcrossDrs(null, null, null, false, default)), i => Assert.Contains(i.DisasterResponseId, mine));
        Assert.All(ValueOf(await shipments.GetAcrossDrs(null, default)), s => Assert.Contains(s.DisasterResponseId, mine));
        Assert.Empty(ValueOf(await As(db, AppRole.DrUser, "nobody@example.org").Inventory.GetAcrossDrs(null, null, null, false, default)));
    }

    [Fact]
    public async Task Scenario_85_shipments_across_DRs_carry_their_DR_and_filter_by_status_and_text()
    {
        var db = await SeededAsync();
        var (inventory, shipments) = As(db, AppRole.Admin, "admin@example.org");

        var all = ValueOf(await shipments.GetAcrossDrs(null, default));
        Assert.NotEmpty(all);
        Assert.All(all, s => Assert.True(s.DisasterResponseId > 0));
        Assert.All(ValueOf(await shipments.GetAcrossDrs(ShipmentStatus.InTransit, default)), s => Assert.Equal(ShipmentStatus.InTransit, s.Status));
        var first = ValueOf(await inventory.GetAcrossDrs(null, null, null, false, default)).First();
        Assert.Contains(ValueOf(await inventory.GetAcrossDrs(null, null, first.ItemNumber, false, default)), i => i.Id == first.Id);
    }
}
