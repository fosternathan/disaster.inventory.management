using Dims.Api.Controllers;
using Dims.Application.Dtos;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using static Dims.Infrastructure.Persistence.SeedScenarios;
using static Dims.Tests.Results;

namespace Dims.Tests;

/// <summary>Cases, opening them and the packing list, against the sample data (docs/test-scenarios.md, scenarios 122 to 129).</summary>
public class CaseControllerTests
{
    private static async Task<(ApplicationDbContext Db, int Tornado, int Wildfire)> SeededAsync()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        var drs = await db.DisasterResponses.ToDictionaryAsync(d => d.DrNumber, d => d.Id);
        return (db, drs[TornadoDr], drs[WildfireDr]);
    }

    private static CasesController Cases(ApplicationDbContext db, AppRole role = AppRole.Admin)
    {
        var current = new TestCurrentUser(role);
        return new CasesController(db, new DrAccessScope(db, current), current, NullLogger<CasesController>.Instance);
    }

    private static ShipmentsController Shipments(ApplicationDbContext db)
    {
        var current = new TestCurrentUser(AppRole.Admin);
        return new ShipmentsController(db, new DrAccessScope(db, current), current, NullLogger<ShipmentsController>.Instance);
    }

    [Fact]
    public async Task Scenario_130_a_new_box_takes_the_next_number_and_holds_anything()
    {
        var (db, tornado, wildfire) = await SeededAsync();
        var hq = (await ItemAsync(db, MixedBox)).LocationId!.Value;

        var box = ValueOf(await Cases(db).NewBox(tornado, new NewBoxDto(hq), default));

        Assert.Equal(("BOX-0002", 0), (box.ItemNumber, box.Items.Count));
        var scanner = await ItemAsync(db, "BAR-0001");
        Assert.Contains(ValueOf(await Cases(db).Candidates(tornado, box.Id, default)), c => c.Id == scanner.Id);
        Assert.Single(ValueOf(await Cases(db).SetContents(tornado, box.Id, new SetCaseContentsDto([scanner.Id], Sealed: true), default)).Items);
        Assert.Equal(400, StatusOf(await Cases(db).NewBox(wildfire, new NewBoxDto(hq), default)));
    }

    [Fact]
    public async Task Scenario_131_an_item_goes_only_in_the_cases_its_type_allows_until_an_admin_changes_them()
    {
        var (db, tornado, _) = await SeededAsync();
        var phoneCase = await ItemAsync(db, PhoneCase);
        var scanner = await ItemAsync(db, "BAR-0001");
        var held = ValueOf(await Cases(db).Lookup(tornado, PhoneCase, default)).Items.Select(i => i.Id).ToList();
        async Task<int?> Put() => StatusOf(await Cases(db).SetContents(tornado, phoneCase.Id, new SetCaseContentsDto([.. held, scanner.Id], Sealed: false), default));

        Assert.DoesNotContain(ValueOf(await Cases(db).Candidates(tornado, phoneCase.Id, default)), c => c.Id == scanner.Id);
        Assert.Equal((int?)409, await Put());

        var types = new ItemTypesController(db);
        Assert.Equal(204, StatusOf(await types.SetCases(scanner.ItemTypeId, new ItemTypeCasesDto([phoneCase.ItemTypeId]), default)));
        Assert.Contains(ValueOf(await Cases(db).Candidates(tornado, phoneCase.Id, default)), c => c.Id == scanner.Id);
        // The catalog's defaults do not come back over an admin's choice.
        await CatalogSeeder.EnsureDefaultsAsync(db);
        Assert.Equal(phoneCase.ItemTypeId, (await db.ItemTypeValidCases.SingleAsync(v => v.ItemTypeId == scanner.ItemTypeId)).CaseItemTypeId);
        // Only item types go in cases, and only case types hold them.
        Assert.Equal(400, StatusOf(await types.SetCases(phoneCase.ItemTypeId, new ItemTypeCasesDto([]), default)));
        Assert.Equal(400, StatusOf(await types.SetCases(scanner.ItemTypeId, new ItemTypeCasesDto([scanner.ItemTypeId]), default)));
        Assert.Equal(404, StatusOf(await types.SetCases(999999, new ItemTypeCasesDto([]), default)));
    }

    [Fact]
    public async Task Scenario_132_an_added_accessory_joins_the_shared_list_once()
    {
        var (db, _, _) = await SeededAsync();
        var list = new AccessoriesController(db);
        Assert.Contains("Mouse", ValueOf(await list.GetAll(default)));

        Assert.Equal("Docking Station", ValueOf(await list.Add(new NewAccessoryDto(" Docking Station "), default)));
        Assert.Equal("Docking Station", ValueOf(await list.Add(new NewAccessoryDto("docking station"), default)));
        Assert.Single(ValueOf(await list.GetAll(default)), n => n == "Docking Station");
        foreach (var bad in new[] { " ", "a, b", new string('x', 51) })
            Assert.Equal(400, StatusOf(await list.Add(new NewAccessoryDto(bad), default)));
        (await db.LookupValues.SingleAsync(l => l.Name == "Docking Station")).IsActive = false;
        await db.SaveChangesAsync();
        Assert.Equal(409, StatusOf(await list.Add(new NewAccessoryDto("Docking Station"), default)));
    }

    private static Task<InventoryItem> ItemAsync(ApplicationDbContext db, string number) => db.InventoryItems.SingleAsync(i => i.ItemNumber == number);

    [Fact]
    public async Task Scenario_122_a_scanned_case_number_shows_what_is_in_it_and_whether_it_is_sealed()
    {
        var (db, tornado, _) = await SeededAsync();

        var found = ValueOf(await Cases(db).Lookup(tornado, WarehouseLaptopCase, default));

        Assert.True(found.IsSealed);
        Assert.True(found.AtLogisticsCenter);
        Assert.Equal(3, found.Items.Count);
        Assert.Equal(404, StatusOf(await Cases(db).Lookup(tornado, "NOPE", default)));
        Assert.Equal(400, StatusOf(await Cases(db).Lookup(tornado, " ", default)));
        Assert.Contains(ValueOf(await Cases(db).GetAll(tornado, default)), c => c.ItemNumber == PhoneCase && c.Items.Count == 7);
    }

    [Fact]
    public async Task Scenario_123_opening_a_case_takes_out_what_is_not_there_as_missing_and_breaks_the_seal()
    {
        var (db, tornado, _) = await SeededAsync();
        var box = await ItemAsync(db, PhoneCase);
        var held = ValueOf(await Cases(db).Lookup(tornado, PhoneCase, default)).Items;
        var kept = held.Skip(1).Select(i => i.Id).ToList();

        var opened = ValueOf(await Cases(db).SetContents(tornado, box.Id,
            new SetCaseContentsDto(kept, Sealed: false, UnfoundAreMissing: true, new() { [kept[0]] = " Will not charge " }), default));

        Assert.False(opened.IsSealed);
        Assert.Equal(6, opened.Items.Count);
        Assert.Equal("Will not charge", opened.Items.Single(i => i.Id == kept[0]).MaintenanceNote);
        var gone = await db.InventoryItems.SingleAsync(i => i.Id == held[0].Id);
        Assert.Equal((ItemStatus.Missing, (int?)null, (int?)null), (gone.Status, gone.LocationId, gone.ParentCaseId));
        // Finding it in the box again puts it back in stock in the case.
        var again = ValueOf(await Cases(db).SetContents(tornado, box.Id, new SetCaseContentsDto([.. kept, gone.Id], Sealed: false), default));
        Assert.Equal(7, again.Items.Count);
        Assert.All(again.Items, i => Assert.Equal("InStock", i.Status));
    }

    [Fact]
    public async Task Scenario_124_packing_a_case_adds_a_loose_item_and_leaves_a_removed_one_in_stock()
    {
        var (db, tornado, _) = await SeededAsync();
        var box = await ItemAsync(db, PhoneCase);
        var held = ValueOf(await Cases(db).Lookup(tornado, PhoneCase, default)).Items;
        var loose = new InventoryItem
        {
            DisasterResponseId = tornado,
            ItemNumber = "VZN-LOOSE",
            ItemTypeId = await db.ItemTypes.Where(t => t.Name == "CELL-VS").Select(t => t.Id).SingleAsync(),
            Status = ItemStatus.InStock,
            LocationId = box.LocationId,
        };
        db.InventoryItems.Add(loose);
        await db.SaveChangesAsync();
        var candidates = ValueOf(await Cases(db).Candidates(tornado, box.Id, default));
        Assert.DoesNotContain(candidates, c => held.Any(h => h.Id == c.Id));

        var packed = ValueOf(await Cases(db).SetContents(tornado, box.Id,
            new SetCaseContentsDto([.. held.Skip(1).Select(i => i.Id), loose.Id], Sealed: true), default));

        Assert.Contains(candidates, c => c.Id == loose.Id);
        Assert.True(packed.IsSealed);
        Assert.Contains(packed.Items, i => i.Id == loose.Id);
        var removed = await db.InventoryItems.SingleAsync(i => i.Id == held[0].Id);
        Assert.Equal((ItemStatus.InStock, box.LocationId, (int?)null), (removed.Status, removed.LocationId, removed.ParentCaseId));
    }

    [Fact]
    public async Task Scenario_125_a_case_takes_only_stock_on_its_own_shelf_and_never_another_case()
    {
        var (db, tornado, wildfire) = await SeededAsync();
        var box = await ItemAsync(db, PhoneCase);
        var otherCase = await ItemAsync(db, ReadyToReturnCase);
        var issued = await db.InventoryItems.FirstAsync(i => i.DisasterResponseId == tornado && i.Status == ItemStatus.Issued);
        var elsewhere = await db.InventoryItems.FirstAsync(i => i.DisasterResponseId == wildfire);
        async Task<int?> Put(int item) => StatusOf(await Cases(db).SetContents(tornado, box.Id, new SetCaseContentsDto([item], Sealed: false), default));

        Assert.Equal((int?)409, await Put(otherCase.Id));
        Assert.Equal((int?)409, await Put(issued.Id));
        Assert.Equal((int?)400, await Put(elsewhere.Id));
        Assert.Equal(404, StatusOf(await Cases(db).SetContents(wildfire, box.Id, new SetCaseContentsDto([], Sealed: false), default)));
    }

    [Fact]
    public async Task Scenario_126_a_DR_user_sees_no_other_DR_and_no_warehouse_case()
    {
        var (db, tornado, wildfire) = await SeededAsync();

        Assert.Equal(404, StatusOf(await Cases(db, AppRole.DrUser).GetAll(wildfire, default)));
        Assert.Equal(404, StatusOf(await Cases(db, AppRole.DrUser).Lookup(tornado, WarehouseLaptopCase, default)));
    }

    [Fact]
    public async Task Scenario_127_the_list_from_a_DR_shows_maintenance_issues_and_the_one_from_the_warehouse_does_not()
    {
        var (db, tornado, _) = await SeededAsync();
        var item = await db.InventoryItems.SingleAsync(i => i.DisasterResponseId == tornado && i.ItemNumber == "RTV-0001");
        var hq = item.LocationId!.Value;
        var box = await ItemAsync(db, ReadyToReturnCase);
        var lfc = await db.Locations.Where(l => l.IsLogisticsCenter).Select(l => l.Id).SingleAsync();

        async Task<string> Pdf(int from, int to, int caseId)
        {
            var draft = ValueOf(await Shipments(db).Create(tornado, new CreateShipmentDto(from, to, [new ShipCaseDto(caseId)]), default));
            var file = Assert.IsType<FileContentResult>(await Shipments(db).PackingList(tornado, draft.Shipment.Id, default));
            return System.Text.Encoding.Latin1.GetString(file.FileContents);
        }

        var fromDr = await Pdf(hq, lfc, box.Id);
        Assert.Contains("MAINTENANCE REPORT", fromDr);
        Assert.Contains("RTV-0001", fromDr);
        Assert.Contains(MaintenanceIssue, fromDr);

        var warehouse = await ItemAsync(db, WarehouseLaptopCase);
        var fromLfc = await Pdf(lfc, hq, warehouse.Id);
        Assert.Contains("INVENTORY LIST", fromLfc);
        Assert.DoesNotContain("Maintenance", fromLfc);
    }
}
