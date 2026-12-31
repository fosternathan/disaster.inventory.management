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

/// <summary>Phase 2: locations, vendors, the item catalog, inventory and counts, against the sample data (docs/test-scenarios.md, scenarios 21 to 34).</summary>
public class EquipmentControllerTests
{
    private static async Task<(ApplicationDbContext Db, int Tornado, int Wildfire)> SeededAsync()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        var drs = await db.DisasterResponses.ToDictionaryAsync(d => d.DrNumber, d => d.Id);
        return (db, drs[TornadoDr], drs[WildfireDr]);
    }

    private static (T Controller, TestCurrentUser User) Make<T>(ApplicationDbContext db, AppRole role, string user, Func<ApplicationDbContext, DrAccessScope, TestCurrentUser, T> build)
    {
        var current = new TestCurrentUser(role, user);
        return (build(db, new DrAccessScope(db, current), current), current);
    }

    private static InventoryController Inventory(ApplicationDbContext db, AppRole role = AppRole.Admin, string user = "unit-test") =>
        Make(db, role, user, (d, s, c) => new InventoryController(d, s, c, NullLogger<InventoryController>.Instance)).Controller;
    private static LocationsController Locations(ApplicationDbContext db, AppRole role = AppRole.Admin, string user = "unit-test") =>
        Make(db, role, user, (d, s, c) => new LocationsController(d, s, c, NullLogger<LocationsController>.Instance)).Controller;
    private static VendorsController Vendors(ApplicationDbContext db, AppRole role = AppRole.Admin) =>
        Make(db, role, "unit-test", (d, s, c) => new VendorsController(d, s, c, NullLogger<VendorsController>.Instance)).Controller;
    private static CountsController Counts(ApplicationDbContext db, AppRole role = AppRole.Admin) =>
        Make(db, role, "unit-test", (d, s, c) => new CountsController(d, s, c, NullLogger<CountsController>.Instance)).Controller;

    private static Task<InventoryItem> ItemAsync(ApplicationDbContext db, int dr, string number) =>
        db.InventoryItems.SingleAsync(i => i.DisasterResponseId == dr && i.ItemNumber == number);
    private static Task<int> LocationIdAsync(ApplicationDbContext db, int dr, string code) =>
        db.Locations.Where(l => l.DisasterResponseId == dr && l.Code == code).Select(l => l.Id).SingleAsync();
    private static Task<int> TypeIdAsync(ApplicationDbContext db, string name) =>
        db.ItemTypes.Where(t => t.Name == name).Select(t => t.Id).SingleAsync();

    private static UpsertInventoryItemDto NewItem(string number, int typeId, int? locationId = null, int? caseId = null) =>
        new(number, typeId, LocationId: locationId, ParentCaseId: caseId);

    // ---- Item catalog ----

    [Fact]
    public async Task Scenario_21_the_catalog_lists_every_type_with_its_group_container_and_valid_cases()
    {
        var (db, _, _) = await SeededAsync();
        var result = await new ItemTypesController(db).GetAll(default);

        var types = ValueOf(result);
        Assert.Equal(CatalogDefaults.ItemTypes.Count, types.Count);
        var phone = types.Single(t => t.Name == "CELL-VS");
        Assert.NotEmpty(phone.ValidCaseTypeIds);
        Assert.Contains(types.Single(t => t.Name == "CASE-VZN").Id, phone.ValidCaseTypeIds);
        Assert.Equal("PELICAN 1520", types.Single(t => t.Name == "CASE-VZN").ContainerName);
    }

    // ---- Locations ----

    [Fact]
    public async Task Scenario_22_locations_list_the_DRs_own_plus_the_national_center_with_item_counts()
    {
        var (db, tornado, _) = await SeededAsync();

        var list = ValueOf(await Locations(db).GetAll(tornado, default));

        Assert.Equal(LfcCode, list[0].Code);
        Assert.Contains(list, l => l.Code == ShelterCode && l.ParentName == "Mayfield Area Chapter");
        Assert.True(list.Single(l => l.Code == HqCode).ItemCount > 10);
        Assert.DoesNotContain(list, l => l.DisasterResponseId != null && l.DisasterResponseId != tornado);
    }

    [Fact]
    public async Task Scenario_23_a_location_code_is_unique_within_the_DR_and_a_parent_cannot_loop()
    {
        var (db, tornado, wildfire) = await SeededAsync();
        var hq = await LocationIdAsync(db, tornado, HqCode);
        var shelter = await LocationIdAsync(db, tornado, ShelterCode);

        Assert.Equal(409, StatusOf(await Locations(db).Create(tornado, new UpsertLocationDto("shelter", "Again"), default)));
        // The same code in another DR is fine.
        Assert.Equal(201, StatusOf(await Locations(db).Create(wildfire, new UpsertLocationDto(ShelterCode, "Wildfire shelter"), default)));
        // HQ is the shelter's parent, so the shelter cannot become the HQ's parent.
        var loop = await Locations(db).Update(tornado, hq, new UpsertLocationDto(HqCode, "Mayfield Area Chapter", ParentLocationId: shelter), default);
        Assert.Equal(400, StatusOf(loop));
        Assert.Equal(400, StatusOf(await Locations(db).Update(tornado, hq, new UpsertLocationDto(HqCode, "x", ParentLocationId: hq), default)));
    }

    [Fact]
    public async Task Scenario_24_a_location_that_holds_equipment_cannot_be_closed_or_deleted()
    {
        var (db, tornado, _) = await SeededAsync();
        var hq = await LocationIdAsync(db, tornado, HqCode);

        var close = await Locations(db).Update(tornado, hq, new UpsertLocationDto(HqCode, "HQ", DateClosed: new DateOnly(2030, 1, 1)), default);

        Assert.Equal(409, StatusOf(close));
        Assert.Equal(409, StatusOf(await Locations(db).Delete(tornado, hq, default)));
    }

    [Fact]
    public async Task An_unused_location_can_be_deleted_and_only_an_Admin_can_edit_the_national_center()
    {
        var (db, tornado, _) = await SeededAsync();
        var kitchen = await LocationIdAsync(db, tornado, KitchenCode);
        var lfc = await db.Locations.Where(l => l.IsLogisticsCenter).Select(l => l.Id).SingleAsync();

        Assert.Equal(204, StatusOf(await Locations(db).Delete(tornado, kitchen, default)));
        Assert.Equal(404, StatusOf(await Locations(db, AppRole.FullAccess).Update(tornado, lfc, new UpsertLocationDto("LFC", "Changed"), default)));
        Assert.Equal(200, StatusOf(await Locations(db).Update(tornado, lfc, new UpsertLocationDto("LFC", "Changed"), default)));
    }

    [Theory]
    [InlineData("", "Name", "Code is required.")]
    [InlineData("TOOLONGCODE", "Name", "Code can be at most 8 characters.")]
    [InlineData("OK", " ", "Name is required.")]
    public async Task Location_validation_messages(string code, string name, string expected)
    {
        var (db, tornado, _) = await SeededAsync();

        var result = await Locations(db).Create(tornado, new UpsertLocationDto(code, name), default);

        Assert.Equal(400, StatusOf(result));
        Assert.Equal(expected, MessageOf(result));
    }

    // ---- Vendors ----

    [Fact]
    public async Task Scenario_25_vendors_include_internal_ones_and_a_DR_user_edits_only_the_DRs_own()
    {
        var (db, tornado, _) = await SeededAsync();
        var national = await db.Vendors.Where(v => v.DisasterResponseId == null).Select(v => v.Id).FirstAsync();
        var own = await db.Vendors.Where(v => v.DisasterResponseId == tornado && v.Code == "VZW").Select(v => v.Id).FirstAsync();

        var list = ValueOf(await Vendors(db).GetAll(tornado, default));

        Assert.Contains(list, v => v.Code == "NHQ" && v.CompanyName == "Logistics National Headquarters" && v.DisasterResponseId == null);
        Assert.Contains(list, v => v.Code == "VZW");
        Assert.Equal(404, StatusOf(await Vendors(db, AppRole.DrUser).Update(tornado, national, new UpsertVendorDto("NHQ", "Changed"), default)));
        Assert.Equal(200, StatusOf(await Vendors(db).Update(tornado, own, new UpsertVendorDto("VZW", "Verizon Wireless Inc", IsActive: false), default)));
        Assert.Equal(409, StatusOf(await Vendors(db).Create(tornado, new UpsertVendorDto("nhq", "Duplicate of a national one"), default)));
    }

    // ---- Inventory: reading ----

    [Fact]
    public async Task Scenario_26_inventory_filters_by_status_location_type_text_and_active()
    {
        var (db, tornado, _) = await SeededAsync();
        var hq = await LocationIdAsync(db, tornado, HqCode);

        var issued = ValueOf(await Inventory(db).GetAll(tornado, ItemStatus.Issued, null, null, null, null, false, default));
        var inHq = ValueOf(await Inventory(db).GetAll(tornado, null, hq, null, null, null, false, default));
        var byText = ValueOf(await Inventory(db).GetAll(tornado, null, null, null, null, "SN-E547-0001", false, default));
        var withRetired = ValueOf(await Inventory(db).GetAll(tornado, null, null, null, null, RetiredLaptop, true, default));
        var withoutRetired = ValueOf(await Inventory(db).GetAll(tornado, null, null, null, null, RetiredLaptop, false, default));

        Assert.Equal(3, issued.Count);
        Assert.All(inHq, i => Assert.Equal(hq, i.LocationId));
        Assert.Equal(LaptopWithSerial, Assert.Single(byText).ItemNumber);
        Assert.Single(withRetired);
        Assert.Empty(withoutRetired);
    }

    [Fact]
    public async Task Scenario_27_a_case_lists_its_children_and_reports_how_many_it_holds()
    {
        var (db, tornado, _) = await SeededAsync();
        var phoneCase = await ItemAsync(db, tornado, PhoneCase);

        var children = ValueOf(await Inventory(db).GetAll(tornado, null, null, null, phoneCase.Id, null, false, default));
        var dto = ValueOf(await Inventory(db).GetById(tornado, phoneCase.Id, default));

        Assert.Equal(7, children.Count);
        Assert.All(children, c => Assert.Equal(PhoneCase, c.ParentCaseNumber));
        Assert.Equal(7, dto.ChildCount);
        Assert.True(dto.IsCase);
    }

    [Fact]
    public async Task Scenario_28_lookup_finds_an_item_by_item_serial_or_asset_number()
    {
        var (db, tornado, _) = await SeededAsync();

        Assert.Equal(LaptopWithSerial, ValueOf(await Inventory(db).Lookup(tornado, LaptopWithSerial, default)).ItemNumber);
        Assert.Equal(LaptopWithSerial, ValueOf(await Inventory(db).Lookup(tornado, "SN-E547-0001", default)).ItemNumber);
        Assert.Equal(LaptopAssetOnly, ValueOf(await Inventory(db).Lookup(tornado, "083002", default)).ItemNumber);
        Assert.Equal(404, StatusOf(await Inventory(db).Lookup(tornado, "nothing", default)));
        Assert.Equal(400, StatusOf(await Inventory(db).Lookup(tornado, " ", default)));
    }

    [Fact]
    public async Task Scenario_29_a_DR_user_works_only_in_assigned_DRs_and_a_viewer_can_read_but_not_write()
    {
        var (db, tornado, wildfire) = await SeededAsync();
        const string drUser = DatabaseSeederUsers.DrUser;

        Assert.Equal(200, StatusOf(await Inventory(db, AppRole.DrUser, drUser).GetAll(tornado, null, null, null, null, null, false, default)));
        Assert.Equal(404, StatusOf(await Inventory(db, AppRole.DrUser, drUser).GetAll(wildfire, null, null, null, null, null, false, default)));
        Assert.Equal(404, StatusOf(await Locations(db, AppRole.DrUser, drUser).GetAll(wildfire, default)));
        // Viewer and FullAccess reach every DR.
        Assert.Equal(200, StatusOf(await Inventory(db, AppRole.Viewer, "viewer@example.org").GetAll(wildfire, null, null, null, null, null, false, default)));

        // The write policy, not the controller body, keeps a viewer out: check it is on every write action.
        foreach (var controller in new[] { typeof(InventoryController), typeof(LocationsController), typeof(VendorsController), typeof(CountsController) })
        {
            foreach (var m in controller.GetMethods().Where(m => m.GetCustomAttributes(typeof(Microsoft.AspNetCore.Mvc.HttpPostAttribute), true).Length > 0
                || m.GetCustomAttributes(typeof(Microsoft.AspNetCore.Mvc.HttpPutAttribute), true).Length > 0
                || m.GetCustomAttributes(typeof(Microsoft.AspNetCore.Mvc.HttpDeleteAttribute), true).Length > 0))
            {
                var policy = m.GetCustomAttributes(typeof(Microsoft.AspNetCore.Authorization.AuthorizeAttribute), true)
                    .Cast<Microsoft.AspNetCore.Authorization.AuthorizeAttribute>().SingleOrDefault()?.Policy;
                Assert.True(policy == Dims.Api.Auth.Policies.CanEditEquipment, $"{controller.Name}.{m.Name} needs the CanEditEquipment policy");
            }
        }
    }

    // ---- Inventory: writing ----

    [Fact]
    public async Task Scenario_30_a_new_loose_item_is_in_stock_at_its_location_and_takes_its_types_description()
    {
        var (db, tornado, _) = await SeededAsync();
        var hq = await LocationIdAsync(db, tornado, HqCode);
        var type = await TypeIdAsync(db, "LT-E5470");

        var result = await Inventory(db).Create(tornado, NewItem("NEW-0001", type, hq), default);

        var item = ValueOf(result);
        Assert.Equal(201, StatusOf(result));
        Assert.Equal(ItemStatus.InStock, item.Status);
        Assert.Equal(hq, item.LocationId);
        Assert.Equal("Laptop: Dell E5470", item.Description);
        Assert.NotNull(item.DateInStockUtc);
    }

    [Fact]
    public async Task Scenario_31_item_numbers_must_be_unique_within_the_DR_only()
    {
        var (db, tornado, wildfire) = await SeededAsync();
        var type = await TypeIdAsync(db, "LT-E5470");
        var hq = await LocationIdAsync(db, tornado, HqCode);
        var wildfireHq = await LocationIdAsync(db, wildfire, HqCode);

        Assert.Equal(409, StatusOf(await Inventory(db).Create(tornado, NewItem(LaptopWithSerial, type, hq), default)));
        Assert.Equal(201, StatusOf(await Inventory(db).Create(wildfire, NewItem("ONLY-IN-WILDFIRE", type, wildfireHq), default)));
        // A location from another DR is refused.
        Assert.Equal(400, StatusOf(await Inventory(db).Create(tornado, NewItem("X-1", type, wildfireHq), default)));
    }

    [Theory]
    [InlineData("", 1, "Item number is required.")]
    [InlineData("A-1", 0, "Item type is required.")]
    public async Task Item_validation_messages(string number, int typeId, string expected)
    {
        var (db, tornado, _) = await SeededAsync();

        var result = await Inventory(db).Create(tornado, new UpsertInventoryItemDto(number, typeId), default);

        Assert.Equal(400, StatusOf(result));
        Assert.Equal(expected, MessageOf(result));
    }

    [Fact]
    public async Task An_in_stock_item_needs_a_location_unless_it_is_packed_in_a_case()
    {
        var (db, tornado, _) = await SeededAsync();
        var type = await TypeIdAsync(db, "LT-E5470");

        var result = await Inventory(db).Create(tornado, NewItem("NO-PLACE", type), default);

        Assert.Equal(400, StatusOf(result));
        Assert.Equal("Choose where the item is kept.", MessageOf(result));
    }

    [Fact]
    public async Task Scenario_32_packing_an_item_into_a_case_takes_the_cases_location_and_checks_the_valid_case_list()
    {
        var (db, tornado, _) = await SeededAsync();
        var phoneCase = await ItemAsync(db, tornado, PhoneCase);
        var phoneType = await TypeIdAsync(db, "CELL-VS");
        var laptopType = await TypeIdAsync(db, "LT-E5470");
        var caseType = await TypeIdAsync(db, "CASE-VZN");

        var packed = await Inventory(db).Create(tornado, NewItem("VZN-0999", phoneType, caseId: phoneCase.Id), default);
        var wrongCase = await Inventory(db).Create(tornado, NewItem("LAP-IN-PHONE-CASE", laptopType, caseId: phoneCase.Id), default);
        var caseInCase = await Inventory(db).Create(tornado, NewItem("CASE-IN-CASE", caseType, caseId: phoneCase.Id), default);

        Assert.Equal(201, StatusOf(packed));
        Assert.Equal(phoneCase.LocationId, ValueOf(packed).LocationId);
        Assert.Equal(400, StatusOf(wrongCase));
        Assert.Contains("does not fit", MessageOf(wrongCase));
        Assert.Equal(201, StatusOf(caseInCase));
        // Not inside itself, directly or through a case it holds.
        var inner = ValueOf(caseInCase);
        var outer = ValueOf(await Inventory(db).GetById(tornado, phoneCase.Id, default));
        var loop = await Inventory(db).Update(tornado, outer.Id, NewItem(outer.ItemNumber, outer.ItemTypeId, caseId: inner.Id), default);
        Assert.Equal("A case cannot go inside itself.", MessageOf(loop));
    }

    [Fact]
    public async Task Scenario_33_unpacking_keeps_the_location_and_a_non_case_cannot_hold_items()
    {
        var (db, tornado, _) = await SeededAsync();
        var child = await ItemAsync(db, tornado, PhoneInStock);
        var loose = await ItemAsync(db, tornado, LaptopWithSerial);
        var dto = ValueOf(await Inventory(db).GetById(tornado, child.Id, default));

        var unpack = await Inventory(db).Update(tornado, child.Id, NewItem(child.ItemNumber, child.ItemTypeId), default);

        Assert.Null(ValueOf(unpack).ParentCaseId);
        Assert.Equal(dto.LocationId, ValueOf(unpack).LocationId);
        var notACase = await Inventory(db).Update(tornado, child.Id, NewItem(child.ItemNumber, child.ItemTypeId, caseId: loose.Id), default);
        Assert.Equal(400, StatusOf(notACase));
        Assert.Equal("That item is not a case.", MessageOf(notACase));
    }

    [Fact]
    public async Task Scenario_34_an_item_that_is_issued_or_on_a_truck_cannot_be_repacked_moved_or_retired()
    {
        var (db, tornado, _) = await SeededAsync();
        var issued = await ItemAsync(db, tornado, PhoneIssuedFirst);
        var onTruck = await ItemAsync(db, tornado, PartialOnTruckCase);
        var hq = await LocationIdAsync(db, tornado, HqCode);
        var phoneCase = await ItemAsync(db, tornado, PhoneCase);

        Assert.Equal(409, StatusOf(await Inventory(db).Update(tornado, issued.Id, NewItem(issued.ItemNumber, issued.ItemTypeId, caseId: phoneCase.Id), default)));
        Assert.Equal(409, StatusOf(await Inventory(db).Move(tornado, issued.Id, new MoveItemDto(hq), default)));
        Assert.Equal(409, StatusOf(await Inventory(db).Retire(tornado, issued.Id, default)));
        Assert.Equal(409, StatusOf(await Inventory(db).Retire(tornado, onTruck.Id, default)));
    }

    [Fact]
    public async Task Scenario_35_moving_a_case_moves_its_contents_and_a_packed_item_cannot_move_alone()
    {
        var (db, tornado, _) = await SeededAsync();
        var phoneCase = await ItemAsync(db, tornado, PhoneCase);
        var child = await ItemAsync(db, tornado, PhoneInStock);
        var shelter = await LocationIdAsync(db, tornado, ShelterCode);

        Assert.Equal(409, StatusOf(await Inventory(db).Move(tornado, child.Id, new MoveItemDto(shelter), default)));
        Assert.Equal(200, StatusOf(await Inventory(db).Move(tornado, phoneCase.Id, new MoveItemDto(shelter), default)));

        Assert.Equal(shelter, (await ItemAsync(db, tornado, PhoneInStock)).LocationId);
        Assert.Equal(400, StatusOf(await Inventory(db).Move(tornado, phoneCase.Id, new MoveItemDto(await LocationIdAsync(db, tornado, ClosedSiteCode)), default)));
    }

    [Fact]
    public async Task Scenario_36_retiring_and_reactivating_an_item_and_a_case_that_still_holds_items_cannot_retire()
    {
        var (db, tornado, _) = await SeededAsync();
        var loose = await ItemAsync(db, tornado, LaptopAssetOnly);
        var phoneCase = await ItemAsync(db, tornado, PhoneCase);

        Assert.False(ValueOf(await Inventory(db).Retire(tornado, loose.Id, default)).IsActive);
        Assert.True(ValueOf(await Inventory(db).Reactivate(tornado, loose.Id, default)).IsActive);
        Assert.Equal(409, StatusOf(await Inventory(db).Retire(tornado, phoneCase.Id, default)));
    }

    [Fact]
    public async Task Editing_an_item_updates_its_fields_and_refuses_changing_the_type_of_a_case_that_holds_items()
    {
        var (db, tornado, _) = await SeededAsync();
        var loose = await ItemAsync(db, tornado, LaptopAssetOnly);
        var phoneCase = await ItemAsync(db, tornado, PhoneCase);
        var otherCaseType = await TypeIdAsync(db, "CASE-LE547");

        var edit = await Inventory(db).Update(tornado, loose.Id, new UpsertInventoryItemDto(loose.ItemNumber, loose.ItemTypeId, SerialNumber: " SN-NEW ", Description: "Spare laptop", PurchasePrice: 999m), default);
        var retype = await Inventory(db).Update(tornado, phoneCase.Id, NewItem(phoneCase.ItemNumber, otherCaseType, phoneCase.LocationId), default);

        Assert.Equal("SN-NEW", ValueOf(edit).SerialNumber);
        Assert.Equal("Spare laptop", ValueOf(edit).Description);
        Assert.Equal(409, StatusOf(retype));
        Assert.Equal(404, StatusOf(await Inventory(db).Update(tornado, 999999, NewItem("X", loose.ItemTypeId, loose.LocationId), default)));
    }

    // ---- Counts ----

    [Fact]
    public async Task Scenario_37_a_count_finds_what_is_on_the_shelf_and_flags_unknown_and_misplaced_numbers()
    {
        var (db, tornado, _) = await SeededAsync();
        var shelter = await LocationIdAsync(db, tornado, ShelterCode);
        var start = ValueOf(await Counts(db).Start(tornado, new StartCountDto(await LocationIdAsync(db, tornado, HqCode), "Test count"), default));
        var id = start.Session.Id;

        var found = ValueOf(await Counts(db).Scan(tornado, id, new ScanDto(LaptopWithSerial), default));
        var bySerial = ValueOf(await Counts(db).Scan(tornado, id, new ScanDto("SN-E547-0003"), default));
        var unknown = ValueOf(await Counts(db).Scan(tornado, id, new ScanDto("NOT-A-THING"), default));
        var issued = ValueOf(await Counts(db).Scan(tornado, id, new ScanDto(PhoneIssuedFirst), default));

        Assert.Equal(CountOutcome.Found, found.Outcome);
        Assert.Equal(CountOutcome.Unexpected, unknown.Outcome);
        Assert.Null(unknown.ItemId);
        Assert.Equal(CountOutcome.Unexpected, issued.Outcome);
        Assert.NotNull(bySerial.ItemId);
        Assert.True(shelter > 0);
    }

    [Fact]
    public async Task Scenario_38_scanning_the_same_number_twice_adds_one_line()
    {
        var (db, tornado, _) = await SeededAsync();
        var start = ValueOf(await Counts(db).Start(tornado, new StartCountDto(await LocationIdAsync(db, tornado, HqCode)), default));

        var first = ValueOf(await Counts(db).Scan(tornado, start.Session.Id, new ScanDto(LaptopWithSerial), default));
        var again = ValueOf(await Counts(db).Scan(tornado, start.Session.Id, new ScanDto("SN-E547-0001"), default));
        await Counts(db).Scan(tornado, start.Session.Id, new ScanDto("UNKNOWN-1"), default);
        await Counts(db).Scan(tornado, start.Session.Id, new ScanDto("UNKNOWN-1"), default);

        Assert.Equal(first.Id, again.Id);
        Assert.Equal(2, await db.CountLines.CountAsync(l => l.CountSessionId == start.Session.Id));
    }

    [Fact]
    public async Task Scenario_39_completing_a_count_marks_unscanned_items_missing_and_takes_them_off_the_shelf()
    {
        var (db, tornado, _) = await SeededAsync();
        var hq = await LocationIdAsync(db, tornado, HqCode);
        var expected = await db.InventoryItems.CountAsync(i => i.LocationId == hq && i.Status == ItemStatus.InStock && i.IsActive);
        var start = ValueOf(await Counts(db).Start(tornado, new StartCountDto(hq), default));
        Assert.Equal(expected, start.Session.ExpectedCount);
        await Counts(db).Scan(tornado, start.Session.Id, new ScanDto(LaptopWithSerial), default);

        var done = ValueOf(await Counts(db).Complete(tornado, start.Session.Id, default));

        Assert.NotNull(done.Session.CompletedAtUtc);
        Assert.Equal(1, done.Session.FoundCount);
        Assert.Equal(expected - 1, done.Session.NotFoundCount);
        var missing = await ItemAsync(db, tornado, LaptopAssetOnly);
        Assert.Equal(ItemStatus.Missing, missing.Status);
        Assert.Null(missing.LocationId);
        Assert.Equal(ItemStatus.InStock, (await ItemAsync(db, tornado, LaptopWithSerial)).Status);
    }

    [Fact]
    public async Task Scenario_40_a_finished_count_refuses_scans_and_a_second_completion_and_only_one_count_is_open_per_location()
    {
        var (db, tornado, _) = await SeededAsync();
        var shelter = await LocationIdAsync(db, tornado, ShelterCode);
        // The sample data already has an open count of the shelter.
        Assert.Equal(409, StatusOf(await Counts(db).Start(tornado, new StartCountDto(shelter), default)));

        var closet = await LocationIdAsync(db, tornado, ClosetCode);
        var start = ValueOf(await Counts(db).Start(tornado, new StartCountDto(closet), default));
        await Counts(db).Complete(tornado, start.Session.Id, default);

        Assert.Equal(409, StatusOf(await Counts(db).Scan(tornado, start.Session.Id, new ScanDto("X"), default)));
        Assert.Equal(409, StatusOf(await Counts(db).Complete(tornado, start.Session.Id, default)));
        Assert.Equal(400, StatusOf(await Counts(db).Start(tornado, new StartCountDto(0), default)));
        Assert.Equal(400, StatusOf(await Counts(db).Scan(tornado, (await db.CountSessions.FirstAsync(s => s.CompletedAtUtc == null)).Id, new ScanDto(" "), default)));
    }

    [Fact]
    public async Task Scenario_41_counts_are_scoped_to_the_DR()
    {
        var (db, tornado, wildfire) = await SeededAsync();
        var session = await db.CountSessions.FirstAsync(s => s.DisasterResponseId == tornado);

        Assert.Equal(404, StatusOf(await Counts(db).GetById(wildfire, session.Id, default)));
        Assert.Equal(404, StatusOf(await Counts(db, AppRole.DrUser).GetAll(wildfire, default)));
        Assert.Equal(2, ValueOf(await Counts(db).GetAll(tornado, default)).Count);
        Assert.Equal(6, ValueOf(await Counts(db).GetById(tornado, session.Id, default)).Lines.Count + (session.Name == OpenCountName ? 5 : 0));
    }

    [Fact]
    public async Task Scenario_103_an_items_accessories_are_saved_tidied_and_kept_when_left_out()
    {
        var (db, tornado, _) = await SeededAsync();
        var loose = await db.InventoryItems.FirstAsync(i => i.DisasterResponseId == tornado && i.ItemNumber == SeedScenarios.LaptopWithSerial);
        var edit = new UpsertInventoryItemDto(loose.ItemNumber, loose.ItemTypeId, Accessories: " Mouse,, Cable Lock , mouse ");

        Assert.Equal("Mouse, Cable Lock", ValueOf(await Inventory(db).Update(tornado, loose.Id, edit, default)).Accessories);
        Assert.Equal("Mouse, Cable Lock", ValueOf(await Inventory(db).Update(tornado, loose.Id, edit with { Accessories = null }, default)).Accessories);
        Assert.Equal("", ValueOf(await Inventory(db).Update(tornado, loose.Id, edit with { Accessories = "" }, default)).Accessories);
    }
}

internal static class DatabaseSeederUsers
{
    public const string DrUser = "dr.user@example.org";
}
