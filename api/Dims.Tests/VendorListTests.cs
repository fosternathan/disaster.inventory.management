using Dims.Api.Controllers;
using Dims.Application.Abstractions;
using Dims.Application.Dtos;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;

namespace Dims.Tests;

// Scenarios 155 to 157, 175 and 250 to 253 in docs/test-scenarios.md.
public class VendorListTests
{
    private static int? StatusOf(IActionResult? result) => (result as ObjectResult)?.StatusCode ?? (result as StatusCodeResult)?.StatusCode;

    private static async Task<(ApplicationDbContext Db, int Tornado, int Wildfire)> SeededAsync()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        var drs = await db.DisasterResponses.ToDictionaryAsync(d => d.DrNumber, d => d.Id);
        return (db, drs[SeedScenarios.TornadoDr], drs[SeedScenarios.WildfireDr]);
    }

    private static VendorReturnsController Returns(ApplicationDbContext db, AppRole role = AppRole.Admin) =>
        new(db, new TestCurrentUser(role), NullLogger<VendorReturnsController>.Instance);

    private static VendorsController Vendors(ApplicationDbContext db, AppRole role = AppRole.Admin, string user = "admin@example.org")
    {
        var current = new TestCurrentUser(role, user);
        return new VendorsController(db, new DrAccessScope(db, current), current, NullLogger<VendorsController>.Instance);
    }

    private static LocationsController Locations(ApplicationDbContext db)
    {
        var current = new TestCurrentUser(AppRole.Admin);
        return new LocationsController(db, new DrAccessScope(db, current), current, NullLogger<LocationsController>.Instance);
    }

    private static UpsertVendorDto Same(VendorDto v) => new(v.Code, v.CompanyName, v.AddressLine1, v.City, v.State, v.ZipCode, v.IsActive);

    private static async Task<List<VendorDto>> ListAsync(ApplicationDbContext db, int dr) => (await Vendors(db).GetAll(dr, default)).Value!;

    /// <summary>The places outside the DR that shipping offers it.</summary>
    private static async Task<List<string>> SendsToAsync(ApplicationDbContext db, int dr) =>
        (await Locations(db).GetAll(dr, ct: default, includeOutside: true)).Value!.Where(l => l.DisasterResponseId == null && !l.IsLogisticsCenter).Select(l => l.Name).ToList();

    private static ShipmentsController Shipments(ApplicationDbContext db, AppRole role = AppRole.Admin)
    {
        var current = new TestCurrentUser(role);
        return new ShipmentsController(db, new DrAccessScope(db, current), current, NullLogger<ShipmentsController>.Instance);
    }

    private static InventoryController Inventory(ApplicationDbContext db)
    {
        var current = new TestCurrentUser(AppRole.Admin);
        return new InventoryController(db, new DrAccessScope(db, current), current, NullLogger<InventoryController>.Instance);
    }

    [Fact]
    public async Task Scenario_155_a_DR_ships_to_internal_vendors_and_its_own_external_ones_only()
    {
        var (db, tornado, wildfire) = await SeededAsync();
        Assert.Equal(["Microsoft", "Springfield Chapter"], (await SendsToAsync(db, tornado)).Order());
        Assert.Equal(["Microsoft"], await SendsToAsync(db, wildfire));

        // The API refuses it too, not only the list.
        var chapter = await db.Locations.SingleAsync(l => l.Code == SeedScenarios.OutsideChapterPlace);
        var shelf = await db.Locations.FirstAsync(l => l.DisasterResponseId == wildfire);
        var box = await db.InventoryItems.FirstAsync(i => i.ItemType!.IsCase);
        Assert.Equal(400, StatusOf((await Shipments(db).Create(wildfire, new CreateShipmentDto(shelf.Id, chapter.Id, [new ShipCaseDto(box.Id)]), default)).Result));

        // Turned off, or inactive, it is no longer offered.
        var microsoft = (await ListAsync(db, tornado)).Single(v => v.Code == SeedScenarios.OutsideVendorPlace);
        Assert.NotNull((await Vendors(db).Update(tornado, microsoft.Id, Same(microsoft) with { CanShipTo = false }, default)).Value);
        Assert.Equal(["Springfield Chapter"], await SendsToAsync(db, tornado));
        Assert.NotNull((await Vendors(db).Update(tornado, microsoft.Id, Same(microsoft) with { CanShipTo = true, IsActive = false }, default)).Value);
        Assert.Equal(["Springfield Chapter"], await SendsToAsync(db, tornado));
    }

    [Fact]
    public async Task Scenario_156_what_is_shipped_to_a_vendor_leaves_the_DRs_inventory()
    {
        var (db, tornado, _) = await SeededAsync();
        var place = await db.Locations.SingleAsync(l => l.Code == SeedScenarios.OutsideVendorPlace);
        var box = await db.InventoryItems.FirstAsync(i => i.DisasterResponseId == tornado && i.ItemType!.IsCase && i.Status == ItemStatus.InStock && i.ParentCaseId == null
            && i.Location!.DisasterResponseId == tornado && db.InventoryItems.Any(c => c.ParentCaseId == i.Id && c.Status == ItemStatus.InStock)
            && !db.ShipmentCases.Any(s => s.CaseItemId == i.Id && !s.IsReceived));
        var create = new CreateShipmentDto(box.LocationId!.Value, place.Id, [new ShipCaseDto(box.Id, "1Z-OUT")]);
        var draft = ((await Shipments(db).Create(tornado, create, default)).Result as ObjectResult)!.Value as ShipmentDetailDto;
        var holds = draft!.Cases[0].Items.Select(i => i.ItemId).ToList();

        var sent = (await Shipments(db).Ship(tornado, draft.Shipment.Id, new ShipShipmentDto(null, [new ShipCaseContentsDto(draft.Cases[0].Id, holds)]), default)).Value!;

        Assert.Equal(ShipmentStatus.Received, sent.Shipment.Status);
        Assert.All(await db.InventoryItems.Where(i => holds.Contains(i.Id) || i.Id == box.Id).ToListAsync(),
            i => Assert.Equal((ItemStatus.ReturnedToVendor, (int?)place.Id), (i.Status, i.LocationId)));
        Assert.DoesNotContain((await Inventory(db).GetAll(tornado, null, null, null, null, null, false, default)).Value!, i => i.Id == box.Id || holds.Contains(i.Id));
    }

    [Fact]
    public async Task Scenario_157_only_the_center_brings_equipment_back_into_a_DR()
    {
        var (db, _, wildfire) = await SeededAsync();
        var item = await db.InventoryItems.SingleAsync(i => i.ItemNumber == SeedScenarios.SentOutsideItem);
        var vendor = await db.Vendors.SingleAsync(v => v.LocationId == item.LocationId);
        item.VendorId = await db.Vendors.Where(v => v.Code == SeedScenarios.TornadoVendor).Select(v => v.Id).SingleAsync();
        await db.SaveChangesAsync();
        var shelf = await db.Locations.FirstAsync(l => l.DisasterResponseId == wildfire);
        var request = new VendorReturnsController.ReturnToDrDto([item.Id], wildfire, shelf.Id);

        Assert.Equal(403, StatusOf((await Returns(db, AppRole.DrUser).GetAll(default)).Result));
        Assert.Contains((await Returns(db, AppRole.Logistics).GetAll(default)).Value!, i => i.VendorId == vendor.Id && i.ItemNumber == SeedScenarios.SentOutsideItem);
        Assert.Equal(403, StatusOf(await Returns(db, AppRole.DrUser).ReturnToDr(vendor.Id, request, default)));
        Assert.Equal(404, StatusOf(await Returns(db).ReturnToDr(vendor.Id + 1000, request, default)));
        Assert.Equal(204, StatusOf(await Returns(db, AppRole.Logistics).ReturnToDr(vendor.Id, request, default)));
        Assert.Equal((wildfire, ItemStatus.InStock, (int?)shelf.Id), (item.DisasterResponseId, item.Status, item.LocationId));
        // It was bought from the tornado DR's external vendor, which the wildfire DR does not see.
        Assert.Null(item.VendorId);
    }

    [Fact]
    public async Task Scenario_175_a_vendor_keeps_who_to_reach_and_its_shipping_place_follows_it()
    {
        var (db, tornado, _) = await SeededAsync();
        var vendor = (await ListAsync(db, tornado)).Single(v => v.Code == SeedScenarios.OutsideVendorPlace);
        Assert.Equal(("Pat Jordan", "555-0142", "returns@example.org"), (vendor.ContactName, vendor.Phone, vendor.Email));
        var change = Same(vendor) with { CompanyName = "Microsoft Returns", City = "Seattle", ContactName = "Sam Lee", Phone = "555-0199", Email = "nope" };

        Assert.Equal(400, StatusOf((await Vendors(db).Update(tornado, vendor.Id, change, default)).Result));
        vendor = (await Vendors(db).Update(tornado, vendor.Id, change with { Email = "sam@example.org" }, default)).Value!;
        Assert.Equal(("Microsoft Returns", "Sam Lee", "sam@example.org"), (vendor.CompanyName, vendor.ContactName, vendor.Email));
        var place = await db.Locations.SingleAsync(l => l.Code == SeedScenarios.OutsideVendorPlace);
        Assert.Equal(("Microsoft Returns", "Seattle", "Sam Lee"), (place.Name, place.City, place.ContactName));
        // The place is changed on the vendor, never on Locations.
        Assert.IsType<NotFoundResult>((await Locations(db).Update(tornado, place.Id, new UpsertLocationDto("X", "X"), default)).Result);
        Assert.DoesNotContain((await Locations(db).GetAll(tornado, all: true, ct: default)).Value!, l => l.Id == place.Id);
    }

    [Fact]
    public async Task Scenario_250_an_external_vendor_is_seen_on_its_own_DR_and_by_the_center_across_all_DRs()
    {
        var (db, tornado, wildfire) = await SeededAsync();
        var onTornado = await ListAsync(db, tornado);
        Assert.Contains(onTornado, v => v.Code == SeedScenarios.TornadoVendor && !v.IsInternal && v.DrNumber == SeedScenarios.TornadoDr);
        Assert.Contains(onTornado, v => v.Code == "NHQ" && v.IsInternal && v.DrNumber == null);
        Assert.DoesNotContain(onTornado, v => v.Code == SeedScenarios.WildfireVendor);

        var everywhere = (await Vendors(db, AppRole.Logistics, "logistics@example.org").GetAcrossDrs(default)).Value!;
        Assert.Contains(everywhere, v => v.Code == SeedScenarios.TornadoVendor);
        Assert.Contains(everywhere, v => v.Code == SeedScenarios.WildfireVendor);

        // A DR user is held to their own DR on every route.
        const string user = "dr.user@example.org";
        Assert.DoesNotContain((await Vendors(db, AppRole.DrUser, user).GetAcrossDrs(default)).Value!, v => v.Code == SeedScenarios.WildfireVendor);
        Assert.IsType<NotFoundResult>((await Vendors(db, AppRole.DrUser, user).GetAll(wildfire, default)).Result);
        var theirs = everywhere.Single(v => v.Code == SeedScenarios.WildfireVendor);
        Assert.IsType<NotFoundResult>((await Vendors(db, AppRole.DrUser, user).Update(tornado, theirs.Id, Same(theirs), default)).Result);
    }

    [Fact]
    public async Task Scenario_251_a_DR_user_adds_external_vendors_only_and_the_center_manages_internal_ones()
    {
        var (db, tornado, wildfire) = await SeededAsync();
        var drUser = Vendors(db, AppRole.DrUser, "dr.user@example.org");
        Assert.Equal(403, StatusOf((await drUser.Create(tornado, new UpsertVendorDto("NEW1", "New", IsInternal: true), default)).Result));
        Assert.Equal(403, StatusOf((await drUser.Create(tornado, new UpsertVendorDto("NEW1", "New", CanShipTo: true), default)).Result));
        Assert.Equal(201, StatusOf((await drUser.Create(tornado, new UpsertVendorDto("NEW1", "New"), default)).Result));
        var added = (await ListAsync(db, tornado)).Single(v => v.Code == "NEW1");
        Assert.Equal((false, (int?)tornado, false), (added.IsInternal, added.DisasterResponseId, added.CanShipTo));
        var nhq = (await ListAsync(db, tornado)).Single(v => v.Code == "NHQ");
        Assert.IsType<NotFoundResult>((await drUser.Update(tornado, nhq.Id, Same(nhq), default)).Result);

        var center = Vendors(db, AppRole.Logistics, "logistics@example.org");
        Assert.Equal(201, StatusOf((await center.Create(tornado, new UpsertVendorDto("A-LONG-VENDOR-CODE", "Everyone's", IsInternal: true, CanShipTo: true), default)).Result));
        Assert.Contains(await ListAsync(db, wildfire), v => v.Code == "A-LONG-VENDOR-CODE" && v.IsInternal);
        Assert.Contains("Everyone's", await SendsToAsync(db, wildfire));
        Assert.Equal("National", (await center.Update(tornado, nhq.Id, Same(nhq) with { CompanyName = "National" }, default)).Value!.CompanyName);
    }

    [Fact]
    public async Task Scenario_252_an_external_vendor_can_be_made_internal_and_back_only_while_no_other_DR_uses_it()
    {
        var (db, tornado, wildfire) = await SeededAsync();
        var own = (await ListAsync(db, tornado)).Single(v => v.Code == SeedScenarios.TornadoVendor);
        Assert.True((await Vendors(db).Update(tornado, own.Id, Same(own) with { IsInternal = true }, default)).Value!.IsInternal);
        Assert.Contains(await ListAsync(db, wildfire), v => v.Id == own.Id);
        Assert.False((await Vendors(db).Update(tornado, own.Id, Same(own) with { IsInternal = false }, default)).Value!.IsInternal);

        await Vendors(db).Update(tornado, own.Id, Same(own) with { IsInternal = true }, default);
        (await db.InventoryItems.FirstAsync(i => i.DisasterResponseId == wildfire)).VendorId = own.Id;
        await db.SaveChangesAsync();
        Assert.Equal(409, StatusOf((await Vendors(db).Update(tornado, own.Id, Same(own) with { IsInternal = false }, default)).Result));
    }

    [Fact]
    public async Task Scenario_253_an_internal_code_must_be_free_on_every_DR()
    {
        var (db, tornado, _) = await SeededAsync();
        // The wildfire DR has this code, which the tornado DR may use for its own but not for everyone.
        Assert.Equal(409, StatusOf((await Vendors(db).Create(tornado, new UpsertVendorDto(SeedScenarios.WildfireVendor, "Mine", IsInternal: true), default)).Result));
        Assert.Equal(201, StatusOf((await Vendors(db).Create(tornado, new UpsertVendorDto(SeedScenarios.WildfireVendor, "Mine"), default)).Result));
    }
}
