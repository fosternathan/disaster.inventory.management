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

    private static InventoryController Inventory(ApplicationDbContext db)
    {
        var current = new TestCurrentUser(AppRole.Admin);
        return new InventoryController(db, new DrAccessScope(db, current), current, NullLogger<InventoryController>.Instance);
    }

    private static IssuesController Issues(ApplicationDbContext db)
    {
        var current = new TestCurrentUser(AppRole.Admin);
        return new IssuesController(db, new DrAccessScope(db, current), current, NullLogger<IssuesController>.Instance);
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
        // A case type can be limited to some cases too.
        Assert.Equal(204, StatusOf(await types.SetCases(phoneCase.ItemTypeId, new ItemTypeCasesDto([]), default)));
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

    /// <summary>Packs the barcode scanner's box inside the phone case, so there are two levels.</summary>
    private static async Task<(InventoryItem Outer, InventoryItem Inner, List<int> Deep)> NestAsync(ApplicationDbContext db, int drId)
    {
        var outer = await ItemAsync(db, PhoneCase);
        var inner = await ItemAsync(db, MixedBox);
        inner.LocationId = outer.LocationId;
        var deep = await db.InventoryItems.Where(i => i.ParentCaseId == inner.Id).ToListAsync();
        foreach (var item in deep) item.LocationId = outer.LocationId;
        await db.SaveChangesAsync();
        var held = await db.InventoryItems.Where(i => i.ParentCaseId == outer.Id && i.Status == ItemStatus.InStock).Select(i => i.Id).ToListAsync();
        ValueOf(await Cases(db).SetContents(drId, outer.Id, new SetCaseContentsDto([.. held, inner.Id], Sealed: true), default));
        return (outer, inner, deep.Select(i => i.Id).ToList());
    }

    [Fact]
    public async Task Scenario_135_a_case_in_a_case_ships_and_arrives_with_everything_inside()
    {
        var (db, tornado, _) = await SeededAsync();
        var (outer, inner, deep) = await NestAsync(db, tornado);
        var shown = ValueOf(await Cases(db).Lookup(tornado, MixedBox, default));
        Assert.Equal(PhoneCase, shown.ParentCaseNumber);
        var lfc = await db.Locations.Where(l => l.IsLogisticsCenter).Select(l => l.Id).SingleAsync();
        var hq = outer.LocationId!.Value;

        Assert.Equal(400, StatusOf(await Shipments(db).Create(tornado, new CreateShipmentDto(hq, lfc, [new ShipCaseDto(inner.Id)]), default)));
        var draft = ValueOf(await Shipments(db).Create(tornado, new CreateShipmentDto(hq, lfc, [new ShipCaseDto(outer.Id, "794600009901", "FedEx")]), default));
        var direct = draft.Cases[0].Items.Select(i => i.ItemId).ToList();
        Assert.Contains(inner.Id, direct);
        Assert.DoesNotContain(deep[0], direct);

        var sent = ValueOf(await Shipments(db).Ship(tornado, draft.Shipment.Id, new ShipShipmentDto(null, [new ShipCaseContentsDto(draft.Cases[0].Id, direct)]), default));
        var lines = sent.Cases[0].Items.Select(i => i.ItemId).ToList();
        Assert.All(deep, id => Assert.Contains(id, lines));
        Assert.All(await db.InventoryItems.Where(i => deep.Contains(i.Id)).ToListAsync(), i => Assert.Equal(ItemStatus.InTransit, i.Status));

        ValueOf(await Shipments(db).Receive(tornado, sent.Shipment.Id, sent.Cases[0].Id, new ReceiveCaseDto(lines, null), default));
        Assert.All(await db.InventoryItems.Where(i => deep.Contains(i.Id)).ToListAsync(), i =>
        {
            Assert.Equal((ItemStatus.InStock, (int?)lfc, (int?)inner.Id), (i.Status, i.LocationId, i.ParentCaseId));
        });
    }

    [Fact]
    public async Task Scenario_136_what_is_deep_inside_moves_goes_missing_and_is_issued_with_the_outer_case()
    {
        var (db, tornado, _) = await SeededAsync();
        var (outer, inner, deep) = await NestAsync(db, tornado);
        var elsewhere = await db.Locations.Where(l => l.DisasterResponseId == tornado && l.Id != outer.LocationId && l.DateClosed == null).Select(l => l.Id).FirstAsync();
        async Task<List<InventoryItem>> Deep() => await db.InventoryItems.Where(i => deep.Contains(i.Id)).ToListAsync();

        ValueOf(await Inventory(db).Move(tornado, outer.Id, new MoveItemDto(elsewhere), default));
        Assert.All(await Deep(), i => Assert.Equal(elsewhere, i.LocationId));

        // Opening the outer case without finding the inner one loses it and what is in it; finding it brings them back.
        var held = await db.InventoryItems.Where(i => i.ParentCaseId == outer.Id && i.Id != inner.Id && i.Status == ItemStatus.InStock).Select(i => i.Id).ToListAsync();
        ValueOf(await Cases(db).SetContents(tornado, outer.Id, new SetCaseContentsDto([.. held], Sealed: false, UnfoundAreMissing: true), default));
        Assert.All(await Deep(), i => Assert.Equal(ItemStatus.Missing, i.Status));
        ValueOf(await Cases(db).SetContents(tornado, outer.Id, new SetCaseContentsDto([.. held, inner.Id], Sealed: false), default));
        Assert.All(await Deep(), i => Assert.Equal((ItemStatus.InStock, (int?)elsewhere), (i.Status, i.LocationId)));

        var issued = ValueOf(await Issues(db).Issue(tornado, new IssueItemsDto([outer.Id], elsewhere, "DisasterServicesTechnology", "Communications", "ServiceAssociate", await db.Staff.Where(s => s.DisasterResponseId == tornado && s.FirstName == "Alex").Select(s => s.Id).FirstAsync()), default));
        Assert.All(deep, id => Assert.Contains(issued, r => r.ItemId == id));
        Assert.All(await Deep(), i => Assert.Equal((ItemStatus.Issued, (int?)null), (i.Status, i.ParentCaseId)));
    }

    [Fact]
    public async Task Scenario_137_sizes_suggest_what_fits_and_are_checked()
    {
        var (db, tornado, _) = await SeededAsync();
        var phoneCase = await ItemAsync(db, PhoneCase);
        var scanner = await db.InventoryItems.SingleAsync(i => i.DisasterResponseId == tornado && i.ItemNumber == "BAR-0001");
        var types = new ItemTypesController(db);
        async Task<int?> Size(int type, decimal? l, decimal? w, decimal? h) => StatusOf(await types.SetSize(type, new ItemTypeSizeDto(l, w, h), default));

        Assert.Equal((int?)204, await Size(phoneCase.ItemTypeId, 12, 9, 4));
        Assert.Equal((int?)204, await Size(scanner.ItemTypeId, 3, 7, 10));
        Assert.Equal((int?)204, await types.SetCases(scanner.ItemTypeId, new ItemTypeCasesDto([]), default) is var cleared ? StatusOf(cleared) : null);
        CaseContentDto Offered(List<CaseContentDto> list) => list.Single(c => c.Id == scanner.Id);
        scanner.LocationId = phoneCase.LocationId;
        scanner.ParentCaseId = null;
        await db.SaveChangesAsync();

        // The case keeps its own 20 x 16 x 8. Turned on its side it goes in; 21 inches long it does not; with no size there is nothing to say.
        Assert.True(Offered(ValueOf(await Cases(db).Candidates(tornado, phoneCase.Id, default))).SizeFits);
        await Size(scanner.ItemTypeId, 21, 2, 2);
        Assert.False(Offered(ValueOf(await Cases(db).Candidates(tornado, phoneCase.Id, default))).SizeFits);
        await Size(scanner.ItemTypeId, null, null, null);
        Assert.Null(Offered(ValueOf(await Cases(db).Candidates(tornado, phoneCase.Id, default))).SizeFits);

        Assert.Equal((int?)400, await Size(scanner.ItemTypeId, 1, null, 1));
        Assert.Equal((int?)400, await Size(scanner.ItemTypeId, 0, 1, 1));
        Assert.Equal((int?)400, await Size(scanner.ItemTypeId, 501, 1, 1));
        Assert.Equal((int?)404, await Size(999999, 1, 1, 1));
    }

    [Fact]
    public async Task Scenario_138_a_case_is_read_by_its_id_only_by_those_who_may_see_it()
    {
        var (db, tornado, wildfire) = await SeededAsync();
        var box = await ItemAsync(db, PhoneCase);
        var warehouse = await ItemAsync(db, WarehouseLaptopCase);

        Assert.Equal(PhoneCase, ValueOf(await Cases(db).Get(tornado, box.Id, default)).ItemNumber);
        Assert.Equal(404, StatusOf(await Cases(db, AppRole.DrUser).Get(wildfire, box.Id, default)));
        Assert.Equal(404, StatusOf(await Cases(db, AppRole.DrUser).Get(tornado, warehouse.Id, default)));
        var scanner = await ItemAsync(db, "BAR-0001");
        Assert.Equal(404, StatusOf(await Cases(db).Get(tornado, scanner.Id, default)));
    }

    [Fact]
    public async Task Scenario_139_opening_a_case_takes_out_what_was_scanned_and_loses_the_rest()
    {
        var (db, tornado, _) = await SeededAsync();
        var box = await ItemAsync(db, MixedBox);
        var scanner = await ItemAsync(db, "BAR-0001");
        var inner = await ItemAsync(db, CaseInTheBox);

        Assert.Equal(400, StatusOf(await Cases(db).SetContents(tornado, box.Id, new SetCaseContentsDto([scanner.Id], Sealed: true, Unpack: true), default)));
        var opened = ValueOf(await Cases(db).SetContents(tornado, box.Id, new SetCaseContentsDto([scanner.Id, inner.Id], Sealed: false, UnfoundAreMissing: true, Unpack: true), default));

        Assert.Empty(opened.Items);
        Assert.All(new[] { scanner, inner }, i => Assert.Equal((ItemStatus.InStock, (int?)null, box.LocationId), (i.Status, i.ParentCaseId, i.LocationId)));
        Assert.Equal(ItemStatus.Missing, (await ItemAsync(db, "WEB-0001")).Status);
        // The case that came out still holds its phone.
        Assert.Equal((int?)inner.Id, (await ItemAsync(db, PhoneInTheInnerCase)).ParentCaseId);
    }

    [Fact]
    public async Task Scenario_140_a_packed_item_is_issued_only_after_it_is_taken_out()
    {
        var (db, tornado, _) = await SeededAsync();
        var box = await ItemAsync(db, MixedBox);
        var scanner = await ItemAsync(db, "BAR-0001");
        var person = await db.Staff.Where(s => s.DisasterResponseId == tornado && s.FirstName == "Alex").Select(s => s.Id).SingleAsync();
        var request = new IssueItemsDto([scanner.Id], box.LocationId!.Value, "DisasterServicesTechnology", "Communications", "ServiceAssociate", person);

        Assert.Equal(409, StatusOf(await Issues(db).Issue(tornado, request, default)));
        Assert.Equal(ItemStatus.InStock, scanner.Status);
        ValueOf(await Cases(db).SetContents(tornado, box.Id, new SetCaseContentsDto([scanner.Id], Sealed: false, Unpack: true), default));
        Assert.Single(ValueOf(await Issues(db).Issue(tornado, request, default)));
    }

    [Fact]
    public async Task Scenario_141_an_emptied_case_still_moves_but_does_not_ship()
    {
        var (db, tornado, _) = await SeededAsync();
        var box = await ItemAsync(db, MixedBox);
        var lfc = await db.Locations.Where(l => l.IsLogisticsCenter).Select(l => l.Id).SingleAsync();
        var elsewhere = await db.Locations.Where(l => l.DisasterResponseId == tornado && l.Id != box.LocationId && l.DateClosed == null).Select(l => l.Id).FirstAsync();
        var held = await db.InventoryItems.Where(i => i.ParentCaseId == box.Id).Select(i => i.Id).ToListAsync();
        ValueOf(await Cases(db).SetContents(tornado, box.Id, new SetCaseContentsDto(held, Sealed: false, Unpack: true), default));

        Assert.Equal(elsewhere, ValueOf(await Inventory(db).Move(tornado, box.Id, new MoveItemDto(elsewhere), default)).LocationId);
        var draft = ValueOf(await Shipments(db).Create(tornado, new CreateShipmentDto(elsewhere, lfc, [new ShipCaseDto(box.Id, "794600009902", "FedEx")]), default));
        var refused = await Shipments(db).Ship(tornado, draft.Shipment.Id, new ShipShipmentDto(null, [new ShipCaseContentsDto(draft.Cases[0].Id, [])]), default);
        Assert.Equal(400, StatusOf(refused));
        Assert.Equal(ItemStatus.InStock, box.Status);
        Assert.Equal(400, StatusOf(await Cases(db).SetContents(tornado, box.Id, new SetCaseContentsDto([], Sealed: true), default)));
    }

    [Fact]
    public async Task Scenario_146_every_case_type_in_the_sample_data_has_a_size_and_a_case_says_what_it_holds()
    {
        var (db, tornado, _) = await SeededAsync();
        Assert.False(await db.ItemTypes.AnyAsync(t => t.IsCase && t.LengthInches == null));

        var laptops = ValueOf(await Cases(db).Lookup(tornado, SeedScenarios.ReadyToReturnCase, default));
        Assert.Equal(6, laptops.Capacity);
        Assert.All(laptops.Items, i => Assert.NotEmpty(i.TypeName));
    }

    [Fact]
    public async Task Scenario_142_a_DR_user_retires_only_what_belongs_to_the_DR_alone()
    {
        var (db, tornado, _) = await SeededAsync();
        var national = await db.InventoryItems.SingleAsync(i => i.DisasterResponseId == tornado && i.ItemNumber == "RTV-0001");
        national.ParentCaseId = null;
        var own = await db.InventoryItems.SingleAsync(i => i.DisasterResponseId == tornado && i.ItemNumber == LaptopWithSerial);
        own.VendorId = await db.Vendors.Where(v => v.DisasterResponseId == tornado).Select(v => v.Id).FirstAsync();
        await db.SaveChangesAsync();
        var current = new TestCurrentUser(AppRole.DrUser, "dr.user@example.org");
        var drUser = new InventoryController(db, new DrAccessScope(db, current), current, NullLogger<InventoryController>.Instance);

        Assert.Equal(403, StatusOf(await drUser.Retire(tornado, national.Id, default)));
        Assert.True(national.IsActive);
        Assert.False(ValueOf(await drUser.GetById(tornado, national.Id, default)).CanRetire);
        var edit = new UpsertInventoryItemDto(national.ItemNumber, national.ItemTypeId, Description: "Changed", LocationId: national.LocationId);
        Assert.Equal(403, StatusOf(await drUser.Update(tornado, national.Id, edit, default)));
        // Its history is theirs to read, though.
        var history = new ItemHistoryController(db, new DrAccessScope(db, current), current);
        Assert.NotEmpty(ValueOf(await history.Get(tornado, national.Id, default)));
        Assert.False(ValueOf(await drUser.Retire(tornado, own.Id, default)).IsActive);
        Assert.False(ValueOf(await Inventory(db).Retire(tornado, national.Id, default)).IsActive);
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
    public async Task Scenario_125_a_case_takes_only_stock_on_its_own_shelf_and_never_itself()
    {
        var (db, tornado, wildfire) = await SeededAsync();
        var box = await ItemAsync(db, PhoneCase);
        var issued = await db.InventoryItems.FirstAsync(i => i.DisasterResponseId == tornado && i.Status == ItemStatus.Issued);
        var elsewhere = await db.InventoryItems.FirstAsync(i => i.DisasterResponseId == wildfire);
        async Task<int?> Put(int item) => StatusOf(await Cases(db).SetContents(tornado, box.Id, new SetCaseContentsDto([item], Sealed: false), default));

        Assert.Equal((int?)409, await Put(box.Id));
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
