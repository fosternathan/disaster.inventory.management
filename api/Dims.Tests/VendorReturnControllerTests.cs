using Dims.Api.Controllers;
using Dims.Application.Dtos;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using static Dims.Infrastructure.Persistence.SeedScenarios;
using static Dims.Tests.Results;

namespace Dims.Tests;

/// <summary>Returns to vendor (scenarios 114 to 120). The rules come from the Access `mdlReturnToVendor` module.</summary>
public class VendorReturnControllerTests
{
    private const string Email = "dr.user@example.org";

    private sealed record World(ApplicationDbContext Db, int Dr, int OtherDr, int Hq, int Nhq, int Misc)
    {
        public VendorReturnsController Returns(AppRole role = AppRole.Logistics)
        {
            var current = new TestCurrentUser(role, Email);
            return new VendorReturnsController(Db, new DrAccessScope(Db, current), current, NullLogger<VendorReturnsController>.Instance);
        }

        public Task<Domain.Entities.InventoryItem> Item(string number) => Db.InventoryItems.SingleAsync(i => i.DisasterResponseId == Dr && i.ItemNumber == number);

        public async Task<CreateVendorReturnDto> Ship(string method, string number, int? vendor = null, string? tracking = null, DateOnly? date = null) =>
            new(vendor ?? Nhq, method, [new ReturnLineDto((await Item(number)).Id, tracking)], date, "End of deployment");
    }

    private static async Task<World> SeededAsync()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        var dr = await db.DisasterResponses.Where(d => d.DrNumber == TornadoDr).Select(d => d.Id).SingleAsync();
        var other = await db.DisasterResponses.Where(d => d.DrNumber == WildfireDr).Select(d => d.Id).SingleAsync();
        var hq = await db.Locations.Where(l => l.DisasterResponseId == dr && l.Code == HqCode).Select(l => l.Id).SingleAsync();
        var nhq = await db.Vendors.Where(v => v.Code == "NHQ").Select(v => v.Id).SingleAsync();
        var misc = await db.Vendors.Where(v => v.Code == "MISC").Select(v => v.Id).SingleAsync();
        return new World(db, dr, other, hq, nhq, misc);
    }

    [Fact]
    public async Task Scenario_114_returning_a_case_returns_its_contents_with_the_same_tracking_number()
    {
        var w = await SeededAsync();

        var done = ValueOf(await w.Returns().Create(w.Dr, await w.Ship("FedExOnline", ReadyToReturnCase, tracking: "794600000099"), default));

        Assert.Equal(["RTV-0001", "RTV-0002", ReadyToReturnCase], done.Select(r => r.ItemNumber));
        Assert.All(done, r => Assert.Equal("794600000099", r.TrackingNumber));
        var laptop = await w.Item("RTV-0001");
        Assert.Equal((ItemStatus.ReturnedToVendor, (int?)null), (laptop.Status, laptop.LocationId));
    }

    [Fact]
    public async Task Scenario_115_a_case_with_something_issued_or_missing_cannot_go_back()
    {
        var w = await SeededAsync();

        var options = ValueOf(await w.Returns().Options(w.Dr, default));
        var blocked = options.Items.Single(i => i.ItemNumber == DiscrepancyCase);
        Assert.NotEmpty(blocked.Blocker);
        Assert.Empty(options.Items.Single(i => i.ItemNumber == ReadyToReturnCase).Blocker);
        Assert.Contains(options.Methods, m => m.Code == "FedExShipManager");

        var vendor = (await w.Item(DiscrepancyCase)).VendorId;
        Assert.Equal(409, StatusOf(await w.Returns().Create(w.Dr, await w.Ship("Manual", DiscrepancyCase, vendor), default)));
    }

    [Theory]
    [InlineData("Manual", "E547-0101", 409)] // inside a case
    [InlineData("Manual", OpenIssueItem, 409)] // issued, not on the shelf
    [InlineData("FedExOnline", ReadyToReturnCase, 400)] // no tracking number
    [InlineData("Carrier pigeon", ReadyToReturnCase, 400)]
    public async Task Scenario_116_what_cannot_be_returned_is_refused(string method, string number, int status)
    {
        var w = await SeededAsync();
        var item = number == OpenIssueItem ? await w.Db.InventoryItems.Where(i => i.DisasterResponseId == w.Dr && i.Status == ItemStatus.Issued).Select(i => i.ItemNumber).FirstAsync() : number;
        var vendor = (await w.Item(item)).VendorId;

        Assert.Equal(status, StatusOf(await w.Returns().Create(w.Dr, await w.Ship(method, item, vendor), default)));
    }

    private const string OpenIssueItem = "(an issued item)";

    [Fact]
    public async Task Scenario_117_a_carrier_label_needs_the_vendors_address_and_the_date_is_within_ten_days()
    {
        var w = await SeededAsync();
        var today = DateOnly.FromDateTime(DateTime.UtcNow);

        Assert.Equal(400, StatusOf(await w.Returns().Create(w.Dr, await w.Ship("FedExShipManager", PrinterFromVendorWithNoAddress, w.Misc), default)));
        Assert.Equal(400, StatusOf(await w.Returns().Create(w.Dr, await w.Ship("Manual", PrinterFromVendorWithNoAddress, w.Misc, date: today.AddDays(11)), default)));
        Assert.Equal(409, StatusOf(await w.Returns().Create(w.Dr, await w.Ship("Manual", PrinterFromVendorWithNoAddress, w.Nhq), default))); // another vendor's
        Assert.Single(ValueOf(await w.Returns().Create(w.Dr, await w.Ship("Manual", PrinterFromVendorWithNoAddress, w.Misc, date: today.AddDays(-10)), default)));
    }

    [Fact]
    public async Task Scenario_118_tracking_can_be_added_later_to_a_case_and_its_contents()
    {
        var w = await SeededAsync();
        var done = ValueOf(await w.Returns().Create(w.Dr, await w.Ship("FedExShipManager", ReadyToReturnCase), default));
        var head = done.Single(r => r.ItemNumber == ReadyToReturnCase);

        Assert.Equal(204, StatusOf(await w.Returns().SetTracking(w.Dr, head.Id, new("794600000088"), default)));

        var all = ValueOf(await w.Returns().GetAll(w.Dr, default)).Where(r => r.ItemNumber.StartsWith("RTV-"));
        Assert.All(all, r => Assert.Equal("794600000088", r.TrackingNumber));
    }

    [Fact]
    public async Task Scenario_119_undoing_a_return_puts_the_case_and_its_contents_back_on_the_shelf()
    {
        var w = await SeededAsync();
        var done = ValueOf(await w.Returns().Create(w.Dr, await w.Ship("Manual", ReadyToReturnCase), default));
        var head = done.Single(r => r.ItemNumber == ReadyToReturnCase);
        var content = done.First(r => r.ItemNumber != ReadyToReturnCase);

        Assert.Equal(409, StatusOf(await w.Returns().Undo(w.Dr, content.Id, w.Hq, default)));
        Assert.Equal(204, StatusOf(await w.Returns().Undo(w.Dr, head.Id, w.Hq, default)));

        var laptop = await w.Item("RTV-0001");
        Assert.Equal((ItemStatus.InStock, (int?)w.Hq), (laptop.Status, laptop.LocationId));
        Assert.DoesNotContain(ValueOf(await w.Returns().GetAll(w.Dr, default)), r => r.ItemNumber.StartsWith("RTV-"));
    }

    [Fact]
    public async Task Scenario_120_another_DRs_items_and_returns_stay_out_of_this_DR()
    {
        var w = await SeededAsync();

        Assert.All(ValueOf(await w.Returns().GetAll(w.OtherDr, default)), r => Assert.DoesNotContain("RTV-", r.ItemNumber));
        var foreign = await w.Db.InventoryItems.Where(i => i.DisasterResponseId == w.OtherDr && i.Status == ItemStatus.InStock).Select(i => i.Id).FirstAsync();
        Assert.Equal(400, StatusOf(await w.Returns().Create(w.Dr, new CreateVendorReturnDto(w.Nhq, "Manual", [new(foreign)]), default)));
        Assert.DoesNotContain(ValueOf(await w.Returns().Options(w.Dr, default)).Items, i => i.Id == foreign);
    }

    [Fact]
    public async Task Scenario_121_a_DR_user_has_no_vendor_returns_even_on_their_own_DR()
    {
        var w = await SeededAsync();
        var drUser = w.Returns(AppRole.DrUser);

        Assert.Equal(403, StatusOf(await drUser.GetAll(w.Dr, default)));
        Assert.Equal(403, StatusOf(await drUser.Options(w.Dr, default)));
        Assert.Equal(403, StatusOf(await drUser.Create(w.Dr, await w.Ship("Manual", ReadyToReturnCase), default)));
        Assert.Equal(403, StatusOf(await drUser.SetTracking(w.Dr, 1, new("x"), default)));
        Assert.Equal(403, StatusOf(await drUser.Undo(w.Dr, 1, w.Hq, default)));
    }
}
