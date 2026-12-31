using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using static Dims.Infrastructure.Persistence.SeedScenarios;

namespace Dims.Tests;

/// <summary>
/// One test per scenario in docs/test-scenarios.md, against the sample data (`DatabaseSeeder.SeedAsync`). If a scenario's data stops
/// existing, the scenario stops being tested, so each assertion names what the scenario proves.
/// </summary>
public class ScenarioSeedTests
{
    private static async Task<ApplicationDbContext> SeededAsync()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        return db;
    }

    private static Task<InventoryItem> ItemAsync(ApplicationDbContext db, string drNumber, string number) =>
        db.InventoryItems.Include(i => i.ParentCase).Include(i => i.Location)
            .SingleAsync(i => i.DisasterResponse!.DrNumber == drNumber && i.ItemNumber == number);

    [Fact]
    public async Task The_catalog_comes_from_the_cloud_prototype_and_every_type_has_a_group()
    {
        await using var db = await SeededAsync();

        Assert.Equal(CatalogDefaults.ItemGroups.Count, await db.ItemGroups.CountAsync());
        Assert.Equal(CatalogDefaults.Containers.Count, await db.Containers.CountAsync());
        Assert.Equal(CatalogDefaults.Containers.Count, CatalogDefaults.Containers.Select(c => c.Name).Distinct().Count());
        Assert.Equal(CatalogDefaults.ItemTypes.Count, await db.ItemTypes.CountAsync());
        Assert.Equal(CatalogDefaults.ValidCases.Count, await db.ItemTypeValidCases.CountAsync());
        Assert.True(await db.ItemTypes.AllAsync(t => t.ItemGroup != null));
        Assert.Contains(await db.ItemTypes.Where(t => t.IsCase).ToListAsync(), t => t.Name == "CASE-VZN" && t.Container!.Name == "PELICAN 1520");
    }

    [Fact]
    public async Task Seeding_the_catalog_again_adds_nothing()
    {
        await using var db = await SeededAsync();
        var before = (await db.ItemTypes.CountAsync(), await db.ItemTypeValidCases.CountAsync());

        await CatalogSeeder.EnsureDefaultsAsync(db);

        Assert.Equal(before, (await db.ItemTypes.CountAsync(), await db.ItemTypeValidCases.CountAsync()));
    }

    [Fact]
    public async Task Scenario_1_loose_items_in_stock_with_serial_with_asset_only_and_retired()
    {
        await using var db = await SeededAsync();

        var withSerial = await ItemAsync(db, TornadoDr, LaptopWithSerial);
        var assetOnly = await ItemAsync(db, TornadoDr, LaptopAssetOnly);
        var retired = await ItemAsync(db, TornadoDr, RetiredLaptop);

        Assert.Equal(ItemStatus.InStock, withSerial.Status);
        Assert.NotEmpty(withSerial.SerialNumber);
        Assert.Empty(assetOnly.SerialNumber);
        Assert.NotEmpty(assetOnly.AssetNumber);
        Assert.False(retired.IsActive);
        Assert.Null(withSerial.ParentCaseId);
    }

    [Fact]
    public async Task Scenario_315_every_inventory_tab_has_sample_equipment_and_one_laptop_has_every_detail()
    {
        await using var db = await SeededAsync();
        var tornado = await db.InventoryItems.Include(i => i.ItemType).Where(i => i.DisasterResponse!.DrNumber == TornadoDr).ToListAsync();

        foreach (var isCase in new[] { true, false })
        {
            Assert.Contains(tornado, i => i.IsActive && i.ItemType!.IsCase == isCase && i.MaintenanceNote == "");
            Assert.Contains(tornado, i => i.IsActive && i.ItemType!.IsCase == isCase && i.MaintenanceNote != "");
            Assert.Contains(tornado, i => !i.IsActive && i.ItemType!.IsCase == isCase);
        }
        var laptop = await ItemAsync(db, TornadoDr, LaptopIssuedAndReturned);
        Assert.All(new[] { laptop.SerialNumber, laptop.AssetNumber, laptop.Manufacturer, laptop.ModelNumber, laptop.Accessories, laptop.ReceivedVia }, Assert.NotEmpty);
        Assert.NotNull(laptop.VendorId);
        Assert.NotNull(laptop.PurchasePrice);
    }

    [Fact]
    public async Task Scenario_2_a_case_holds_ten_phones_and_the_issued_ones_have_left_it()
    {
        await using var db = await SeededAsync();

        var phoneCase = await ItemAsync(db, TornadoDr, PhoneCase);
        var inStock = await ItemAsync(db, TornadoDr, PhoneInStock);
        var issued = await ItemAsync(db, TornadoDr, PhoneIssuedFirst);

        Assert.True((await db.ItemTypes.SingleAsync(t => t.Id == phoneCase.ItemTypeId)).IsCase);
        Assert.Equal(phoneCase.Id, inStock.ParentCaseId);
        Assert.Equal(7, await db.InventoryItems.CountAsync(i => i.ParentCaseId == phoneCase.Id));
        Assert.Equal(ItemStatus.Issued, issued.Status);
        Assert.Null(issued.LocationId);
    }

    [Fact]
    public async Task Scenario_3_issue_and_return_open_and_closed_issue_records()
    {
        await using var db = await SeededAsync();
        var tornado = await db.DisasterResponses.SingleAsync(d => d.DrNumber == TornadoDr);

        var open = await db.IssueRecords.Where(r => r.DisasterResponseId == tornado.Id && r.ReturnedAtUtc == null).ToListAsync();
        var returned = await db.IssueRecords.Include(r => r.Item).SingleAsync(r => r.Item!.ItemNumber == LaptopIssuedAndReturned);

        Assert.Equal(3, open.Count);
        Assert.All(open, r => Assert.Equal(ItemStatus.Issued, db.InventoryItems.Single(i => i.Id == r.ItemId).Status));
        Assert.NotNull(returned.ReturnedAtUtc);
        Assert.Equal(ItemStatus.InStock, (await ItemAsync(db, TornadoDr, LaptopIssuedAndReturned)).Status);
    }

    [Fact]
    public async Task Scenario_4_a_complete_shipment_is_tracked_per_case_and_every_item_is_on_the_shelf()
    {
        await using var db = await SeededAsync();

        var cases = await db.ShipmentCases.Include(c => c.Items).Include(c => c.CaseItem).Include(c => c.Shipment!.FromLocation).Include(c => c.Shipment!.ToLocation)
            .Where(c => c.TrackingNumber == ReceivedLaptopTracking || c.TrackingNumber == ReceivedHotspotTracking).ToListAsync();

        Assert.Equal(2, cases.Count);
        Assert.NotEqual(cases[0].TrackingNumber, cases[1].TrackingNumber);
        Assert.All(cases, c =>
        {
            Assert.True(c.IsShipped && c.IsReceived);
            Assert.All(c.Items, i => Assert.True(i.IsReceived));
            Assert.True(c.Shipment!.FromLocation!.IsLogisticsCenter);
            Assert.Equal(HqCode, c.Shipment.ToLocation!.Code);
            Assert.NotNull(c.Shipment.ReceivedAtUtc);
        });
        Assert.Equal(3, cases.Single(c => c.TrackingNumber == ReceivedLaptopTracking).Items.Count);
        Assert.Equal(ItemStatus.InStock, (await ItemAsync(db, TornadoDr, ReceivedCaseLaptops)).Status);
    }

    [Fact]
    public async Task Scenario_5_a_partly_received_shipment_has_a_case_on_the_shelf_and_a_case_in_transit()
    {
        await using var db = await SeededAsync();

        var shipment = await db.Shipments.Include(s => s.Cases).SingleAsync(s => s.Cases.Any(c => c.TrackingNumber == PartialOnTruckTracking));
        var onTruck = await ItemAsync(db, TornadoDr, PartialOnTruckCase);
        var received = await ItemAsync(db, TornadoDr, PartialReceivedCase);

        Assert.Null(shipment.ReceivedAtUtc);
        Assert.Equal(1, shipment.Cases.Count(c => c.IsReceived));
        Assert.Equal(1, shipment.Cases.Count(c => !c.IsReceived));
        Assert.Equal(ItemStatus.InTransit, onTruck.Status);
        Assert.Null(onTruck.LocationId);
        Assert.Equal(ItemStatus.InStock, received.Status);
        Assert.All(await db.InventoryItems.Where(i => i.ParentCaseId == onTruck.Id).ToListAsync(), i => Assert.Equal(ItemStatus.InTransit, i.Status));
    }

    [Fact]
    public async Task Scenario_6_a_discrepancy_leaves_one_item_unreceived_and_missing_with_a_note()
    {
        await using var db = await SeededAsync();

        var shipped = await db.ShipmentCases.Include(c => c.Items).ThenInclude(i => i.Item).SingleAsync(c => c.CaseItem!.ItemNumber == DiscrepancyCase);
        var lost = await ItemAsync(db, TornadoDr, DiscrepancyMissingItem);

        Assert.True(shipped.IsReceived);
        Assert.Equal(1, shipped.Items.Count(i => !i.IsReceived));
        Assert.Equal(DiscrepancyMissingItem, shipped.Items.Single(i => !i.IsReceived).Item!.ItemNumber);
        Assert.NotEmpty(shipped.ReceivingNote);
        Assert.Equal(ItemStatus.Missing, lost.Status);
    }

    [Fact]
    public async Task Scenario_7_a_return_shipment_goes_from_the_DR_to_the_LFC_with_its_own_tracking_number()
    {
        await using var db = await SeededAsync();

        var returnCase = await db.ShipmentCases.Include(c => c.Shipment!.FromLocation).Include(c => c.Shipment!.ToLocation).SingleAsync(c => c.TrackingNumber == ReturnTracking);

        Assert.Equal(HqCode, returnCase.Shipment!.FromLocation!.Code);
        Assert.True(returnCase.Shipment.ToLocation!.IsLogisticsCenter);
        Assert.True(returnCase.IsShipped);
        Assert.False(returnCase.IsReceived);
        Assert.Equal("Ups", returnCase.CarrierCode);
        Assert.Equal(ItemStatus.InTransit, (await ItemAsync(db, TornadoDr, ReturnCase)).Status);
    }

    [Fact]
    public async Task Scenario_8_vendor_returns_use_each_return_method_and_the_items_leave_the_shelf()
    {
        await using var db = await SeededAsync();

        var returns = await db.VendorReturns.Include(r => r.Item).Where(r => r.DisasterResponse!.DrNumber == TornadoDr).ToListAsync();

        Assert.Equal(["FedExShipManager", "Manual", "Transferred"], returns.Select(r => r.MethodCode).Order());
        Assert.Equal(VendorReturnTracking, returns.Single(r => r.MethodCode == "FedExShipManager").TrackingNumber);
        Assert.All(returns, r => Assert.Equal(ItemStatus.ReturnedToVendor, r.Item!.Status));
        Assert.All(returns, r => Assert.True(db.LookupValues.Any(l => l.Category == LookupCategory.ReturnMethod && l.Code == r.MethodCode)));
    }

    [Fact]
    public async Task Scenario_8b_a_transferred_item_arrives_in_the_other_DR_under_the_same_number()
    {
        await using var db = await SeededAsync();

        var arrived = await ItemAsync(db, WildfireDr, PrinterTransferredToWildfire);

        Assert.Equal(ItemStatus.InStock, arrived.Status);
        Assert.Contains(TornadoDr, arrived.ReceivedVia);
        Assert.Equal(ItemStatus.ReturnedToVendor, (await ItemAsync(db, TornadoDr, PrinterTransferredToWildfire)).Status);
    }

    [Fact]
    public async Task Scenario_9_counts_find_items_miss_items_and_flag_the_unexpected()
    {
        await using var db = await SeededAsync();

        var done = await db.CountSessions.Include(s => s.Lines).SingleAsync(s => s.Name == CompletedCountName);
        var open = await db.CountSessions.Include(s => s.Lines).SingleAsync(s => s.Name == OpenCountName);

        Assert.NotNull(done.CompletedAtUtc);
        Assert.Equal(3, done.Lines.Count(l => l.Outcome == CountOutcome.Found));
        Assert.Equal(1, done.Lines.Count(l => l.Outcome == CountOutcome.NotFound));
        Assert.Equal(2, done.Lines.Count(l => l.Outcome == CountOutcome.Unexpected));
        Assert.Contains(done.Lines, l => l.ItemId == null && l.ScannedNumber == UnknownScannedNumber);
        Assert.Equal(ItemStatus.Missing, (await ItemAsync(db, TornadoDr, LaptopMissingAfterCount)).Status);
        Assert.Null(open.CompletedAtUtc);
    }

    [Fact]
    public async Task Scenario_10_staff_include_someone_who_has_left()
    {
        await using var db = await SeededAsync();

        var gone = await db.Staff.SingleAsync(s => s.Email == DepartedStaffEmail);

        Assert.False(gone.IsActive);
        Assert.NotNull(gone.DepartedOn);
        Assert.True(await db.Staff.AnyAsync(s => s.DisasterResponse!.DrNumber == TornadoDr && s.IsActive));
    }

    [Fact]
    public async Task Scenario_11_locations_cover_a_hierarchy_a_storage_spot_a_closed_site_and_the_national_center()
    {
        await using var db = await SeededAsync();

        var locations = await db.Locations.Include(l => l.ParentLocation).Where(l => l.DisasterResponse!.DrNumber == TornadoDr).ToListAsync();

        Assert.Equal(HqCode, locations.Single(l => l.Code == ShelterCode).ParentLocation!.Code);
        Assert.False(locations.Single(l => l.Code == ClosetCode).IsSite);
        Assert.NotNull(locations.Single(l => l.Code == ClosedSiteCode).DateClosed);
        var lfc = await db.Locations.SingleAsync(l => l.IsLogisticsCenter);
        Assert.Null(lfc.DisasterResponseId);
        Assert.Equal(LfcCode, lfc.Code);
    }

    [Fact]
    public async Task Scenario_12_item_numbers_are_unique_within_a_DR_but_can_repeat_across_DRs()
    {
        await using var db = await SeededAsync();

        var same = await db.InventoryItems.Where(i => i.ItemNumber == LaptopWithSerial).Select(i => i.DisasterResponseId).ToListAsync();
        var perDr = await db.InventoryItems.GroupBy(i => new { i.DisasterResponseId, i.ItemNumber }).CountAsync(g => g.Count() > 1);

        Assert.Equal(2, same.Distinct().Count());
        Assert.Equal(0, perDr);
    }

    [Fact]
    public async Task Scenario_13_a_closed_DR_keeps_its_history_with_everything_returned()
    {
        await using var db = await SeededAsync();
        var flood = await db.DisasterResponses.SingleAsync(d => d.DrNumber == FloodDr);

        // What it sent back to the center is covered by scenario 112.
        var items = await db.InventoryItems.Where(i => i.DisasterResponseId == flood.Id && (i.Location == null || !i.Location.IsLogisticsCenter)).ToListAsync();

        Assert.Equal(DisasterResponseStatus.Closed, flood.Status);
        Assert.NotEmpty(items);
        Assert.All(items, i => Assert.Equal(ItemStatus.ReturnedToVendor, i.Status));
        Assert.Empty(await db.IssueRecords.Where(r => r.DisasterResponseId == flood.Id && r.ReturnedAtUtc == null).ToListAsync());
        Assert.NotNull((await db.Locations.SingleAsync(l => l.DisasterResponseId == flood.Id)).DateClosed);
    }

    [Fact]
    public async Task Scenario_112_the_center_has_cases_with_contents_on_its_shelf_ready_to_send()
    {
        await using var db = await SeededAsync();

        var cases = await db.InventoryItems.Where(i => i.Location!.IsLogisticsCenter && i.ItemType!.IsCase && i.Status == ItemStatus.InStock).OrderBy(i => i.ItemNumber).ToListAsync();

        Assert.Equal([WarehouseLaptopCase, WarehouseHotspotCase], cases.Select(i => i.ItemNumber));
        Assert.Equal(3, await db.InventoryItems.CountAsync(i => i.ParentCaseId == cases[0].Id));
        Assert.Equal(5, await db.InventoryItems.CountAsync(i => i.ParentCaseId == cases[1].Id));
    }

    [Fact]
    public async Task Scenario_14_hotels_vehicles_and_sitreps_exist_in_each_open_DR()
    {
        await using var db = await SeededAsync();

        foreach (var number in new[] { TornadoDr, WildfireDr })
        {
            Assert.True(await db.Hotels.AnyAsync(h => h.DisasterResponse!.DrNumber == number), $"hotel in {number}");
            Assert.True(await db.Vehicles.AnyAsync(v => v.DisasterResponse!.DrNumber == number), $"vehicle in {number}");
            Assert.True(await db.SitReps.AnyAsync(s => s.DisasterResponse!.DrNumber == number), $"SitRep in {number}");
        }
        Assert.Contains(await db.Vehicles.ToListAsync(), v => v.IsRedCross && v.HasGasCard);
        Assert.Contains(await db.Vehicles.ToListAsync(), v => !v.IsRedCross && v.RentalLocation.Length > 0);
    }

    [Fact]
    public async Task Every_item_is_in_exactly_the_state_its_status_says()
    {
        await using var db = await SeededAsync();

        var items = await db.InventoryItems.ToListAsync();

        // In stock means on a shelf; every other status means it is not on one.
        Assert.All(items.Where(i => i.Status == ItemStatus.InStock), i => Assert.NotNull(i.LocationId));
        Assert.All(items.Where(i => i.Status is ItemStatus.InTransit or ItemStatus.Missing or ItemStatus.Issued
            || (i.Status == ItemStatus.ReturnedToVendor && i.ItemNumber != SeedScenarios.SentOutsideItem)), i => Assert.Null(i.LocationId));
        // A case's children belong to the same DR as the case.
        var byId = items.ToDictionary(i => i.Id);
        Assert.All(items.Where(i => i.ParentCaseId != null), i => Assert.Equal(byId[i.ParentCaseId!.Value].DisasterResponseId, i.DisasterResponseId));
        // Every open issue is on an item marked issued, and the reverse.
        var openIssued = await db.IssueRecords.Where(r => r.ReturnedAtUtc == null).Select(r => r.ItemId).ToListAsync();
        Assert.Equal(items.Where(i => i.Status == ItemStatus.Issued).Select(i => i.Id).Order(), openIssued.Order());
    }

    [Fact]
    public async Task Reseeding_replaces_the_sample_data_without_duplicating_it()
    {
        await using var db = await SeededAsync();
        var first = (await db.InventoryItems.CountAsync(), await db.Locations.CountAsync(), await db.Shipments.CountAsync());

        await DatabaseSeeder.SeedAsync(db);

        Assert.Equal(first, (await db.InventoryItems.CountAsync(), await db.Locations.CountAsync(), await db.Shipments.CountAsync()));
    }

    [Fact]
    public async Task Training_data_is_the_same_scenario_as_Lodging_Ops_empty_numbered_DRs_with_only_a_headquarters()
    {
        await using var db = await SeededAsync();

        var created = await DatabaseSeeder.SeedTrainingAsync(db, 3, new DateOnly(2026, 11, 1));

        Assert.Equal(3, created);
        Assert.Equal(["991-27", "992-27", "993-27"], db.DisasterResponses.OrderBy(d => d.DrNumber).Select(d => d.DrNumber));
        Assert.Empty(db.InventoryItems);
        Assert.Empty(db.Shipments);
        Assert.Equal(3, await db.Locations.CountAsync(l => l.Code == HqCode));
        Assert.Single(db.Locations.Where(l => l.IsLogisticsCenter));
        Assert.True(await db.ItemTypes.AnyAsync(), "the catalog survives a reset");
    }
}
