using Dims.Api.Controllers;
using Dims.Application.Dtos;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using static Dims.Infrastructure.Persistence.SeedScenarios;
using static Dims.Tests.Results;

namespace Dims.Tests;

/// <summary>The accessories a new item takes from its type, against the sample data (docs/test-scenarios.md, scenarios 296 to 301).</summary>
public class DefaultAccessoryTests
{
    private const string LaptopType = "LT-E5470";
    private const string LaptopDefaults = "Power Supply, Mouse, Cable Lock";

    private static async Task<(ApplicationDbContext Db, int Tornado)> SeededAsync()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        return (db, await db.DisasterResponses.Where(d => d.DrNumber == TornadoDr).Select(d => d.Id).SingleAsync());
    }

    private static InventoryController Inventory(ApplicationDbContext db, AppRole role = AppRole.Admin)
    {
        var current = new TestCurrentUser(role, DatabaseSeederUsers.DrUser);
        return new InventoryController(db, new DrAccessScope(db, current), current, NullLogger<InventoryController>.Instance);
    }

    private static Task<ItemType> TypeAsync(ApplicationDbContext db, string name) => db.ItemTypes.SingleAsync(t => t.Name == name);
    private static Task<InventoryItem> ItemAsync(ApplicationDbContext db, int dr, string number) =>
        db.InventoryItems.SingleAsync(i => i.DisasterResponseId == dr && i.ItemNumber == number);

    private static async Task SetAsync(ApplicationDbContext db, string type, params string[] accessories) =>
        Assert.Equal(204, StatusOf(await new ItemTypesController(db).SetAccessories((await TypeAsync(db, type)).Id, new ItemTypeAccessoriesDto([.. accessories]), default)));

    [Fact]
    public async Task Scenario_296_an_admin_sets_a_types_default_accessories_and_the_catalog_lists_them()
    {
        var (db, _) = await SeededAsync();
        var types = new ItemTypesController(db);

        await SetAsync(db, "BAR", " Battery ", "USB Cable", "battery", "");
        Assert.Equal("Battery, USB Cable", ValueOf(await types.GetAll(default)).Single(t => t.Name == "BAR").DefaultAccessories);
        // Starting the app again does not undo it.
        await CatalogSeeder.EnsureDefaultsAsync(db);
        Assert.Equal("Battery, USB Cable", (await TypeAsync(db, "BAR")).DefaultAccessories);
        await SetAsync(db, "BAR");
        Assert.Equal("", (await TypeAsync(db, "BAR")).DefaultAccessories);

        var id = (await TypeAsync(db, "BAR")).Id;
        Assert.Equal(400, StatusOf(await types.SetAccessories(id, new ItemTypeAccessoriesDto([new string('x', 501)]), default)));
        Assert.Equal(404, StatusOf(await types.SetAccessories(999999, new ItemTypeAccessoriesDto([]), default)));
        foreach (var role in new[] { AppRole.FullAccess, AppRole.DrUser, AppRole.Viewer })
            await PolicyAssert.Forbids(role, typeof(ItemTypesController), nameof(ItemTypesController.SetAccessories));
    }

    [Fact]
    public async Task Scenario_297_a_new_item_starts_with_its_types_accessories_or_is_given_its_own()
    {
        var (db, tornado) = await SeededAsync();
        var type = await TypeAsync(db, LaptopType);
        var hq = (await ItemAsync(db, tornado, MixedBox)).LocationId;
        async Task<string> NewAsync(string number, string? accessories) =>
            ValueOf(await Inventory(db, AppRole.DrUser).Create(tornado, new UpsertInventoryItemDto(number, type.Id, LocationId: hq, Accessories: accessories), default)).Accessories;

        Assert.Equal(LaptopDefaults, await NewAsync("ACC-1", null));
        Assert.Equal("Keyboard", await NewAsync("ACC-2", "Keyboard"));
        Assert.Equal("", await NewAsync("ACC-3", ""));
        // An item's own list is not its type's.
        Assert.Equal(LaptopDefaults, (await TypeAsync(db, LaptopType)).DefaultAccessories);
    }

    [Fact]
    public async Task Scenario_298_changing_a_types_accessories_leaves_the_items_there_already_as_they_are()
    {
        var (db, tornado) = await SeededAsync();
        var before = await db.InventoryItems.AsNoTracking().ToDictionaryAsync(i => i.Id, i => i.Accessories);

        await SetAsync(db, LaptopType, "Keyboard");

        Assert.All(await db.InventoryItems.AsNoTracking().ToListAsync(), i => Assert.Equal(before[i.Id], i.Accessories));
        // Nor does saving one without saying anything about its accessories, even as another type.
        var laptop = await ItemAsync(db, tornado, LaptopWithSerial);
        var phone = await TypeAsync(db, "CELL-VS");
        Assert.Equal(LaptopDefaults, ValueOf(await Inventory(db).Update(tornado, laptop.Id, new UpsertInventoryItemDto(laptop.ItemNumber, phone.Id), default)).Accessories);
    }

    [Fact]
    public async Task Scenario_299_a_new_box_and_expected_equipment_start_with_their_types_accessories()
    {
        var (db, tornado) = await SeededAsync();
        await SetAsync(db, CaseFit.BoxTypeName, "Packing Tape");
        await SetAsync(db, "CASE-VZN", "Case");
        var current = new TestCurrentUser(AppRole.Admin);
        var scope = new DrAccessScope(db, current);
        var hq = (await ItemAsync(db, tornado, MixedBox)).LocationId!.Value;
        var lfc = await db.Locations.Where(l => l.IsLogisticsCenter).Select(l => l.Id).SingleAsync();

        var box = ValueOf(await new CasesController(db, scope, current, NullLogger<CasesController>.Instance).NewBox(tornado, new NewBoxDto(hq), default));
        Assert.Equal("Packing Tape", (await ItemAsync(db, tornado, box.ItemNumber)).Accessories);

        var expected = new ExpectedCaseDto("ACC-C1", (await TypeAsync(db, "CASE-VZN")).Id, "794600009901", "FedEx", [new ExpectedItemDto("ACC-P1", (await TypeAsync(db, "CELL-VS")).Id)]);
        ValueOf(await new ShipmentsController(db, scope, current, NullLogger<ShipmentsController>.Instance).Create(tornado, new CreateShipmentDto(lfc, hq, ExpectedCases: [expected]), default));
        Assert.Equal("Case", (await ItemAsync(db, tornado, "ACC-C1")).Accessories);
        Assert.Equal("A/C Charger, Car Charger", (await ItemAsync(db, tornado, "ACC-P1")).Accessories);
    }

    [Fact]
    public async Task Scenario_301_the_sample_data_has_types_with_default_accessories_and_a_laptop_that_differs()
    {
        var (db, tornado) = await SeededAsync();

        foreach (var (type, accessories) in SampleAccessories)
        {
            Assert.Equal(accessories, (await TypeAsync(db, type)).DefaultAccessories);
            Assert.Contains(await db.InventoryItems.Where(i => i.ItemType!.Name == type).ToListAsync(), i => i.Accessories == accessories);
        }
        var own = await ItemAsync(db, tornado, LaptopWithItsOwnAccessories);
        Assert.Equal((ItsOwnAccessories, (await TypeAsync(db, LaptopType)).Id), (own.Accessories, own.ItemTypeId));
    }
}
