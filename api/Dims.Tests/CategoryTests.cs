using Dims.Api.Auth;
using Dims.Api.Controllers;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Tests;

// Scenarios 290 to 295 in docs/test-scenarios.md.
public class CategoryTests
{
    private static async Task<(ApplicationDbContext Db, ItemGroupsController Groups)> SeededAsync()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        return (db, new ItemGroupsController(db));
    }

    private static async Task<int> IdAsync(ApplicationDbContext db, string name) => (await db.ItemGroups.SingleAsync(g => g.Name == name)).Id;

    private static async Task<List<string>> TypesInAsync(ApplicationDbContext db, string category) =>
        await db.ItemTypes.Where(t => t.ItemGroup!.Name == category).OrderBy(t => t.Name).Select(t => t.Name).ToListAsync();

    [Fact]
    public async Task Scenario_290_a_category_is_added_empty_and_without_a_tile()
    {
        var (db, groups) = await SeededAsync();

        var added = (await groups.Create(new NewItemGroupDto("  Weather stations "), default)).Value!;

        Assert.Equal(("Weather stations", false, false), (added.Name, added.ShowOnDashboard, added.ShowOnSitrep));
        Assert.Contains((await groups.GetAll(default)).Value!, g => g.Id == added.Id);
        Assert.Empty(await TypesInAsync(db, "Weather stations"));
        foreach (var bad in new[] { null, "", "  ", new string('x', 101) })
            Assert.IsType<BadRequestObjectResult>((await groups.Create(new NewItemGroupDto(bad), default)).Result);
        Assert.IsType<ConflictObjectResult>((await groups.Create(new NewItemGroupDto("weather STATIONS"), default)).Result);
    }

    [Fact]
    public async Task Scenario_291_adding_item_types_moves_them_and_the_tiles_follow()
    {
        var (db, groups) = await SeededAsync();
        var admin = new TestCurrentUser(AppRole.Admin);
        async Task<int?> TabletsInStockAsync() => (await new OverviewController(db, new DrAccessScope(db, admin), admin).Get(default)).Value!.DisasterResponses
            .Single(d => d.DrNumber == SeedScenarios.TornadoDr).Tiles!.SingleOrDefault(t => t.Name == "Tablets")?.InStock;
        var laptops = await TypesInAsync(db, "Laptops");
        var ids = await db.ItemTypes.Where(t => t.ItemGroup!.Name == "Laptops").Select(t => t.Id).ToListAsync();
        var before = (await TabletsInStockAsync(), await db.InventoryItems.CountAsync());

        Assert.IsType<NoContentResult>(await groups.AddItemTypes(await IdAsync(db, "Tablets"), new ItemGroupItemTypesDto(ids), default));

        Assert.Empty(await TypesInAsync(db, "Laptops"));
        Assert.Superset(laptops.ToHashSet(), (await TypesInAsync(db, "Tablets")).ToHashSet());
        Assert.True(await TabletsInStockAsync() > before.Item1);
        Assert.Equal(before.Item2, await db.InventoryItems.CountAsync());
    }

    [Fact]
    public async Task Scenario_291_bad_choices_are_refused_and_move_nothing()
    {
        var (db, groups) = await SeededAsync();
        var drones = await IdAsync(db, SeedScenarios.EmptyCategory);
        var projector = (await db.ItemTypes.SingleAsync(t => t.Name == SeedScenarios.AddedCategoryType)).Id;

        Assert.IsType<BadRequestObjectResult>(await groups.AddItemTypes(drones, new ItemGroupItemTypesDto(null), default));
        Assert.IsType<BadRequestObjectResult>(await groups.AddItemTypes(drones, new ItemGroupItemTypesDto([projector, -1]), default));
        Assert.IsType<NotFoundResult>(await groups.AddItemTypes(-1, new ItemGroupItemTypesDto([projector]), default));
        await groups.Remove(drones, null, default);
        Assert.IsType<NotFoundResult>(await groups.AddItemTypes(drones, new ItemGroupItemTypesDto([projector]), default));

        Assert.Equal([SeedScenarios.AddedCategoryType], await TypesInAsync(db, SeedScenarios.AddedCategory));
    }

    [Fact]
    public async Task Scenario_292_an_empty_category_is_removed_and_can_be_added_again()
    {
        var (db, groups) = await SeededAsync();
        var drones = await IdAsync(db, SeedScenarios.EmptyCategory);

        Assert.IsType<NoContentResult>(await groups.Remove(drones, null, default));

        Assert.DoesNotContain((await groups.GetAll(default)).Value!, g => g.Id == drones);
        Assert.IsType<NotFoundResult>(await groups.Remove(drones, null, default));
        Assert.IsType<NotFoundResult>(await groups.SetTile(drones, new ItemGroupTileDto(true, true, null), default));
        Assert.Equal(drones, (await groups.Create(new NewItemGroupDto("drones"), default)).Value!.Id);
        Assert.Contains((await groups.GetAll(default)).Value!, g => g.Name == "drones");
    }

    [Fact]
    public async Task Scenario_293_a_category_in_use_is_removed_only_by_moving_its_item_types_and_no_equipment_is_lost()
    {
        var (db, groups) = await SeededAsync();
        var (laptops, tablets) = (await IdAsync(db, "Laptops"), await IdAsync(db, "Tablets"));
        var types = await TypesInAsync(db, "Laptops");
        var items = await db.InventoryItems.OrderBy(i => i.Id).Select(i => new { i.Id, i.ItemTypeId, i.IsActive, i.Status }).ToListAsync();

        Assert.IsType<ConflictObjectResult>(await groups.Remove(laptops, null, default));
        Assert.IsType<BadRequestObjectResult>(await groups.Remove(laptops, laptops, default));
        Assert.IsType<BadRequestObjectResult>(await groups.Remove(laptops, -1, default));
        Assert.Equal(types, await TypesInAsync(db, "Laptops"));

        Assert.IsType<NoContentResult>(await groups.Remove(laptops, tablets, default));

        Assert.Superset(types.ToHashSet(), (await TypesInAsync(db, "Tablets")).ToHashSet());
        Assert.Equal(items, await db.InventoryItems.OrderBy(i => i.Id).Select(i => new { i.Id, i.ItemTypeId, i.IsActive, i.Status }).ToListAsync());
        Assert.False(await db.ItemGroupStockLevels.AnyAsync(l => l.ItemGroupId == laptops));
        Assert.False(await db.ItemTypes.AnyAsync(t => !t.ItemGroup!.IsActive));
    }

    [Fact]
    public async Task Scenario_294_a_restart_keeps_what_an_admin_changed_and_the_sample_data_puts_it_back()
    {
        var (db, groups) = await SeededAsync();
        var laptops = await IdAsync(db, "Laptops");
        await groups.Remove(laptops, await IdAsync(db, "Tablets"), default);

        await CatalogSeeder.EnsureDefaultsAsync(db);
        Assert.DoesNotContain((await groups.GetAll(default)).Value!, g => g.Name == "Laptops");
        Assert.Contains("LT-E5470", await TypesInAsync(db, "Tablets"));

        await DatabaseSeeder.SeedAsync(db);
        Assert.Contains((await groups.GetAll(default)).Value!, g => g.Name == "Laptops" && g.Levels.Count == 2);
        Assert.Contains("LT-E5470", await TypesInAsync(db, "Laptops"));
        Assert.Equal([SeedScenarios.AddedCategoryType], await TypesInAsync(db, SeedScenarios.AddedCategory));
        Assert.Empty(await TypesInAsync(db, SeedScenarios.EmptyCategory));
    }

    [Fact]
    public async Task Scenario_294_a_built_in_category_added_back_in_other_letters_is_not_added_twice()
    {
        var (db, groups) = await SeededAsync();
        await groups.Remove(await IdAsync(db, "Laptops"), await IdAsync(db, "Tablets"), default);
        await groups.Create(new NewItemGroupDto("laptops"), default);
        var count = await db.ItemGroups.CountAsync();

        await CatalogSeeder.EnsureDefaultsAsync(db);

        Assert.Equal(count, await db.ItemGroups.CountAsync());
    }

    [Fact]
    public async Task Scenario_294_an_item_type_new_to_the_catalog_brings_back_its_removed_category()
    {
        var (db, groups) = await SeededAsync();
        await groups.Remove(await IdAsync(db, "Networking"), await IdAsync(db, "Misc"), default);
        db.ItemTypes.Remove(await db.ItemTypes.SingleAsync(t => t.Name == "WAP")); // as if this release were the first to have it
        await db.SaveChangesAsync();

        await CatalogSeeder.EnsureDefaultsAsync(db);

        Assert.True((await db.ItemTypes.Include(t => t.ItemGroup).SingleAsync(t => t.Name == "WAP")).ItemGroup!.IsActive);
    }

    [Fact]
    public void Scenario_295_only_an_Admin_changes_categories()
    {
        foreach (var action in new[] { nameof(ItemGroupsController.Create), nameof(ItemGroupsController.AddItemTypes), nameof(ItemGroupsController.Remove) })
            Assert.Equal(Policies.Admin, PolicyAssert.PolicyOf(typeof(ItemGroupsController), action));
    }
}
