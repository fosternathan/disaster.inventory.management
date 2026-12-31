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

/// <summary>Each case's own size, and sealing a case again (docs/test-scenarios.md, scenarios 257 to 264, 269 and 270).</summary>
public class CaseDimensionTests
{
    private static async Task<(ApplicationDbContext Db, int Tornado, int Wildfire)> SeededAsync()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        var drs = await db.DisasterResponses.ToDictionaryAsync(d => d.DrNumber, d => d.Id);
        return (db, drs[TornadoDr], drs[WildfireDr]);
    }

    private static TestCurrentUser DrUser => new(AppRole.DrUser, "dr.user@example.org");

    private static CasesController Cases(ApplicationDbContext db, TestCurrentUser? user = null)
    {
        user ??= new TestCurrentUser(AppRole.Admin);
        return new CasesController(db, new DrAccessScope(db, user), user, NullLogger<CasesController>.Instance);
    }

    private static InventoryController Inventory(ApplicationDbContext db)
    {
        var user = new TestCurrentUser(AppRole.Admin);
        return new InventoryController(db, new DrAccessScope(db, user), user, NullLogger<InventoryController>.Instance);
    }

    private static ShipmentsController Shipments(ApplicationDbContext db)
    {
        var user = new TestCurrentUser(AppRole.Admin);
        return new ShipmentsController(db, new DrAccessScope(db, user), user, NullLogger<ShipmentsController>.Instance);
    }

    private static Task<InventoryItem> ItemAsync(ApplicationDbContext db, int dr, string number) =>
        db.InventoryItems.SingleAsync(i => i.DisasterResponseId == dr && i.ItemNumber == number);

    private static Task<ItemType> TypeAsync(ApplicationDbContext db, string name) => db.ItemTypes.SingleAsync(t => t.Name == name);

    private static (decimal?, decimal?, decimal?) Size(ISized s) => (s.LengthInches, s.WidthInches, s.HeightInches);
    private static (decimal?, decimal?, decimal?) Size(CaseDto s) => (s.LengthInches, s.WidthInches, s.HeightInches);
    private static (decimal?, decimal?, decimal?) Size(InventoryItemDto s) => (s.LengthInches, s.WidthInches, s.HeightInches);

    [Fact]
    public async Task Scenario_257_a_new_case_takes_the_size_of_its_type_unless_it_is_given_its_own()
    {
        var (db, tornado, _) = await SeededAsync();
        var type = await TypeAsync(db, "CASE-VZN");
        var hq = (await ItemAsync(db, tornado, PhoneCase)).LocationId;

        var plain = ValueOf(await Inventory(db).Create(tornado, new UpsertInventoryItemDto("NEW-C1", type.Id, LocationId: hq), default));
        var own = ValueOf(await Inventory(db).Create(tornado, new UpsertInventoryItemDto("NEW-C2", type.Id, LocationId: hq, CaseSize: new CaseSizeDto(30, 20.5m, 10)), default));
        var box = ValueOf(await Cases(db).NewBox(tornado, new NewBoxDto(hq!.Value), default));
        var phone = ValueOf(await Inventory(db).Create(tornado, new UpsertInventoryItemDto("NEW-P1", (await TypeAsync(db, "CELL-VS")).Id, LocationId: hq, CaseSize: new CaseSizeDto(1, 1, 1)), default));

        Assert.Equal((20m, 16m, 8m), Size(plain));
        Assert.Equal((30m, 20.5m, 10m), Size(own));
        Assert.Equal((18m, 14m, 12m), Size(box));
        // Only a case has a size of its own, and giving a case one leaves its type alone.
        Assert.Equal((null, null, null), Size(phone));
        Assert.Equal((20m, 16m, 8m), Size(type));
    }

    [Fact]
    public async Task Scenario_257_a_case_expected_from_the_center_takes_the_size_of_its_type()
    {
        var (db, _, wildfire) = await SeededAsync();
        var lfc = await db.Locations.Where(l => l.IsLogisticsCenter).Select(l => l.Id).SingleAsync();
        var hq = await db.Locations.Where(l => l.DisasterResponseId == wildfire && l.Code == HqCode).Select(l => l.Id).SingleAsync();

        ValueOf(await Shipments(db).Create(wildfire, new CreateShipmentDto(lfc, hq, ExpectedCases:
            [new ExpectedCaseDto("WF-C09", (await TypeAsync(db, "CASE-VZN")).Id, "794600009109", "FedEx", [new ExpectedItemDto("WF-P09", (await TypeAsync(db, "CELL-VS")).Id)])]), default));

        Assert.Equal((20m, 16m, 8m), Size(await ItemAsync(db, wildfire, "WF-C09")));
        Assert.Equal((null, null, null), Size(await ItemAsync(db, wildfire, "WF-P09")));
    }

    [Fact]
    public async Task Scenario_258_changing_one_case_leaves_its_type_and_the_other_cases_alone()
    {
        var (db, tornado, _) = await SeededAsync();
        var box = await ItemAsync(db, tornado, PhoneCase);
        var other = await ItemAsync(db, tornado, CaseInTheBox);

        Assert.Equal((22m, 17m, 9.5m), Size(ValueOf(await Cases(db).SetSize(tornado, box.Id, new CaseSizeDto(22, 17, 9.5m), default))));
        Assert.Equal((20m, 16m, 8m), Size(other));
        Assert.Equal((20m, 16m, 8m), Size(await TypeAsync(db, "CASE-VZN")));

        // Saved from the item form without a size it keeps the one it has; left empty it goes back to its type's.
        ValueOf(await Inventory(db).Update(tornado, box.Id, new UpsertInventoryItemDto(box.ItemNumber, box.ItemTypeId), default));
        Assert.Equal((22m, 17m, 9.5m), Size(box));
        ValueOf(await Cases(db).SetSize(tornado, box.Id, new CaseSizeDto(), default));
        Assert.Equal((20m, 16m, 8m), Size(box));
    }

    [Fact]
    public async Task Scenario_258_a_case_whose_type_changes_takes_the_size_of_the_new_type()
    {
        var (db, tornado, _) = await SeededAsync();
        var hq = (await ItemAsync(db, tornado, PhoneCase)).LocationId;
        var empty = ValueOf(await Inventory(db).Create(tornado, new UpsertInventoryItemDto("NEW-C3", (await TypeAsync(db, "CASE-VZN")).Id, LocationId: hq), default));

        var changed = ValueOf(await Inventory(db).Update(tornado, empty.Id, new UpsertInventoryItemDto("NEW-C3", (await TypeAsync(db, "CASE-LE548")).Id), default));
        Assert.Equal((25m, 20m, 8m), Size(changed));
        var noCase = ValueOf(await Inventory(db).Update(tornado, empty.Id, new UpsertInventoryItemDto("NEW-C3", (await TypeAsync(db, "BAR")).Id), default));
        Assert.Equal((null, null, null), Size(noCase));
    }

    [Theory]
    [InlineData(10, null, 5, "Give all three measurements, or none.")]
    [InlineData(null, 4, null, "Give all three measurements, or none.")]
    [InlineData(0, 4, 5, "A measurement is more than 0 and at most 500 inches.")]
    [InlineData(10, 4, 501, "A measurement is more than 0 and at most 500 inches.")]
    public async Task Scenario_259_a_size_is_all_three_measurements_within_reason(int? l, int? w, int? h, string message)
    {
        var (db, tornado, _) = await SeededAsync();
        var box = await ItemAsync(db, tornado, PhoneCase);
        var size = new CaseSizeDto(l, w, h);

        var direct = await Cases(db).SetSize(tornado, box.Id, size, default);
        var form = await Inventory(db).Update(tornado, box.Id, new UpsertInventoryItemDto(box.ItemNumber, box.ItemTypeId, CaseSize: size), default);

        Assert.Equal((400, message), (StatusOf(direct), MessageOf(direct)));
        Assert.Equal((400, message), (StatusOf(form), MessageOf(form)));
        Assert.Equal((20m, 16m, 8m), Size(box));
    }

    [Fact]
    public async Task Scenario_260_a_DR_user_resizes_only_the_cases_of_their_own_DR()
    {
        var (db, tornado, wildfire) = await SeededAsync();
        var own = await ItemAsync(db, tornado, MixedBox);
        var national = await ItemAsync(db, tornado, ReadyToReturnCase);
        var theirs = new InventoryItem { DisasterResponseId = wildfire, ItemTypeId = own.ItemTypeId, ItemNumber = "BOX-0001", Description = "Box", LocationId = await db.Locations.Where(l => l.DisasterResponseId == wildfire).Select(l => l.Id).FirstAsync() };
        db.InventoryItems.Add(theirs);
        await db.SaveChangesAsync();
        var size = new CaseSizeDto(9, 9, 9);

        Assert.Equal(404, StatusOf(await Cases(db, DrUser).SetSize(wildfire, theirs.Id, size, default)));
        Assert.Equal(404, StatusOf(await Cases(db, DrUser).SetSize(tornado, theirs.Id, size, default)));
        Assert.Equal(403, StatusOf(await Cases(db, DrUser).SetSize(tornado, national.Id, size, default)));
        Assert.False(ValueOf(await Cases(db, DrUser).Get(tornado, national.Id, default)).CanResize);
        Assert.Null(theirs.LengthInches);
        Assert.Equal((9m, 9m, 9m), Size(ValueOf(await Cases(db, DrUser).SetSize(tornado, own.Id, size, default))));
    }

    [Fact]
    public void Scenario_260_changing_a_size_needs_someone_who_can_edit_equipment()
    {
        var policy = typeof(CasesController).GetMethod(nameof(CasesController.SetSize))!.GetCustomAttributes(typeof(Microsoft.AspNetCore.Authorization.AuthorizeAttribute), false);
        Assert.Equal(Dims.Api.Auth.Policies.CanEditEquipment, ((Microsoft.AspNetCore.Authorization.AuthorizeAttribute)Assert.Single(policy)).Policy);
    }

    [Fact]
    public async Task Scenario_261_sizing_a_type_fills_in_only_the_cases_that_have_none()
    {
        var (db, tornado, _) = await SeededAsync();
        var measured = await ItemAsync(db, tornado, PhoneCase);
        var blank = await ItemAsync(db, tornado, CaseInTheBox);
        (blank.LengthInches, blank.WidthInches, blank.HeightInches) = (null, null, null);
        await db.SaveChangesAsync();

        await new ItemTypesController(db).SetSize(blank.ItemTypeId, new ItemTypeSizeDto(12, 9, 4), default);

        Assert.Equal((12m, 9m, 4m), Size(blank));
        Assert.Equal((20m, 16m, 8m), Size(measured));
    }

    [Fact]
    public async Task Scenario_261_every_case_in_the_sample_data_has_a_size_and_one_box_has_its_own()
    {
        var (db, tornado, _) = await SeededAsync();

        Assert.False(await db.InventoryItems.AnyAsync(i => i.ItemType!.IsCase && i.LengthInches == null));
        Assert.False(await db.InventoryItems.AnyAsync(i => !i.ItemType!.IsCase && i.LengthInches != null));
        Assert.Equal((24m, 18m, 16m), Size(await ItemAsync(db, tornado, MixedBox)));
    }

    [Fact]
    public async Task Scenario_262_what_fits_goes_by_the_size_of_the_case_itself()
    {
        var (db, tornado, _) = await SeededAsync();
        var box = await ItemAsync(db, tornado, MixedBox);
        var phoneCase = await ItemAsync(db, tornado, PhoneCase);
        async Task<bool?> FitsAsync() => ValueOf(await Cases(db).Candidates(tornado, box.Id, default)).Single(c => c.Id == phoneCase.Id).SizeFits;

        Assert.True(await FitsAsync());
        await Cases(db).SetSize(tornado, box.Id, new CaseSizeDto(18, 14, 12), default);
        Assert.False(await FitsAsync());
        // The case going in is measured by its own size as well.
        await Cases(db).SetSize(tornado, phoneCase.Id, new CaseSizeDto(17, 13, 8), default);
        Assert.True(await FitsAsync());
    }

    [Fact]
    public async Task Scenario_263_a_case_is_defined_filled_sealed_and_shipped()
    {
        var (db, tornado, _) = await SeededAsync();
        var hq = (await ItemAsync(db, tornado, PhoneCase)).LocationId!.Value;
        var lfc = await db.Locations.Where(l => l.IsLogisticsCenter).Select(l => l.Id).SingleAsync();
        var laptop = await ItemAsync(db, tornado, LaptopWithSerial);
        var made = ValueOf(await Inventory(db).Create(tornado, new UpsertInventoryItemDto("NEW-C4", (await TypeAsync(db, "CASE-LE547")).Id, LocationId: hq, CaseSize: new CaseSizeDto(26, 21, 9)), default));

        Assert.Equal(400, StatusOf(await Cases(db).SetContents(tornado, made.Id, new SetCaseContentsDto([], Sealed: true), default)));
        Assert.False(ValueOf(await Cases(db).SetContents(tornado, made.Id, new SetCaseContentsDto([laptop.Id], Sealed: false), default)).IsSealed);
        Assert.True(ValueOf(await Cases(db).SetContents(tornado, made.Id, new SetCaseContentsDto([laptop.Id], Sealed: true), default)).IsSealed);

        var draft = ValueOf(await Shipments(db).Create(tornado, new CreateShipmentDto(hq, lfc, [new ShipCaseDto(made.Id, "794600009904", "FedEx")]), default));
        ValueOf(await Shipments(db).Ship(tornado, draft.Shipment.Id, new ShipShipmentDto(null, [new ShipCaseContentsDto(draft.Cases[0].Id, [laptop.Id])]), default));
        var sent = await db.InventoryItems.SingleAsync(i => i.Id == made.Id);
        Assert.Equal((ItemStatus.InTransit, true), (sent.Status, sent.IsSealed));
        Assert.Equal((26m, 21m, 9m), Size(sent));
        var file = Assert.IsType<FileContentResult>(await Shipments(db).PackingList(tornado, draft.Shipment.Id, default));
        Assert.Contains("Dimensions: 26 x 21 x 9 in", System.Text.Encoding.Latin1.GetString(file.FileContents));
    }

    [Fact]
    public async Task Scenario_264_taking_something_from_another_case_breaks_that_cases_seal()
    {
        var (db, tornado, _) = await SeededAsync();
        var from = await ItemAsync(db, tornado, ReceivedCaseLaptops);
        var into = await ItemAsync(db, tornado, MixedBox);
        var laptop = await db.InventoryItems.FirstAsync(i => i.ParentCaseId == from.Id);
        var held = await db.InventoryItems.Where(i => i.ParentCaseId == into.Id).Select(i => i.Id).ToListAsync();

        ValueOf(await Cases(db).SetContents(tornado, into.Id, new SetCaseContentsDto([.. held, laptop.Id], Sealed: true), default));

        Assert.Equal((into.Id, false, true), (laptop.ParentCaseId, from.IsSealed, into.IsSealed));
    }

    [Fact]
    public async Task Scenario_269_what_can_go_in_a_case_says_its_item_type()
    {
        var (db, tornado, _) = await SeededAsync();
        var box = await ItemAsync(db, tornado, MixedBox);

        var offered = ValueOf(await Cases(db).Candidates(tornado, box.Id, default));

        Assert.All(offered, c => Assert.NotEmpty(c.TypeName));
        Assert.True(offered.Count(c => c.TypeName == "LT-E5470") > 1);
        Assert.Contains(offered, c => c.IsCase && c.TypeName == "CASE-VZN");
    }

    [Fact]
    public async Task Scenario_270_the_inventory_says_which_cases_are_sealed_and_what_needs_maintenance()
    {
        var (db, tornado, _) = await SeededAsync();

        var list = ValueOf(await Inventory(db).GetAll(tornado, null, null, null, null, null, false, default)).ToDictionary(i => i.ItemNumber);

        Assert.Equal((true, true, ""), (list[ReceivedCaseLaptops].IsCase, list[ReceivedCaseLaptops].IsSealed, list[ReceivedCaseLaptops].MaintenanceNote));
        Assert.Equal((true, false, ""), (list[ReadyToReturnCase].IsCase, list[ReadyToReturnCase].IsSealed, list[ReadyToReturnCase].MaintenanceNote));
        Assert.Equal((true, CaseMaintenanceIssue), (list[ReceivedCaseHotspots].IsCase, list[ReceivedCaseHotspots].MaintenanceNote));
        Assert.Equal((false, MaintenanceIssue), (list["RTV-0001"].IsCase, list["RTV-0001"].MaintenanceNote));
    }

    [Fact]
    public async Task Scenario_264_packing_or_unpacking_from_the_item_form_breaks_the_seal()
    {
        var (db, tornado, _) = await SeededAsync();
        var box = await ItemAsync(db, tornado, ReceivedCaseLaptops);
        var inside = await db.InventoryItems.FirstAsync(i => i.ParentCaseId == box.Id);
        Assert.True(box.IsSealed);

        // Changing something else about it does not.
        ValueOf(await Inventory(db).Update(tornado, inside.Id, new UpsertInventoryItemDto(inside.ItemNumber, inside.ItemTypeId, Description: "Renamed", ParentCaseId: box.Id), default));
        Assert.True(box.IsSealed);
        ValueOf(await Inventory(db).Update(tornado, inside.Id, new UpsertInventoryItemDto(inside.ItemNumber, inside.ItemTypeId), default));
        Assert.False(box.IsSealed);
        box.IsSealed = true;
        ValueOf(await Inventory(db).Update(tornado, inside.Id, new UpsertInventoryItemDto(inside.ItemNumber, inside.ItemTypeId, ParentCaseId: box.Id), default));
        Assert.False(box.IsSealed);
    }
}
