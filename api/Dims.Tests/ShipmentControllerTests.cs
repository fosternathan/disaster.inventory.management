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

/// <summary>Phase 3: shipping and receiving with a tracking number per case, against the sample data (docs/test-scenarios.md, scenarios 43 to 52).</summary>
public class ShipmentControllerTests
{
    private static async Task<(ApplicationDbContext Db, int Tornado, int Wildfire)> SeededAsync()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        var drs = await db.DisasterResponses.ToDictionaryAsync(d => d.DrNumber, d => d.Id);
        return (db, drs[TornadoDr], drs[WildfireDr]);
    }

    private static ShipmentsController Shipments(ApplicationDbContext db, AppRole role = AppRole.Admin, string user = "unit-test")
    {
        var current = new TestCurrentUser(role, user);
        return new ShipmentsController(db, new DrAccessScope(db, current), current, NullLogger<ShipmentsController>.Instance);
    }

    private static Task<InventoryItem> ItemAsync(ApplicationDbContext db, int dr, string number) =>
        db.InventoryItems.SingleAsync(i => i.DisasterResponseId == dr && i.ItemNumber == number);
    private static Task<int> LocationIdAsync(ApplicationDbContext db, int dr, string code) =>
        db.Locations.Where(l => l.DisasterResponseId == dr && l.Code == code).Select(l => l.Id).SingleAsync();
    private static Task<int> LfcIdAsync(ApplicationDbContext db) =>
        db.Locations.Where(l => l.IsLogisticsCenter).Select(l => l.Id).SingleAsync();
    private static Task<int> TypeIdAsync(ApplicationDbContext db, string name) =>
        db.ItemTypes.Where(t => t.Name == name).Select(t => t.Id).SingleAsync();

    private static async Task<ShipmentDetailDto> DraftOutboundAsync(ApplicationDbContext db, int dr, string caseNumber, string? tracking = null, string? carrier = null)
    {
        var item = await ItemAsync(db, dr, caseNumber);
        var created = await Shipments(db).Create(dr, new CreateShipmentDto(await LocationIdAsync(db, dr, HqCode), await LfcIdAsync(db),
            [new ShipCaseDto(item.Id, tracking, carrier)]), default);
        return ValueOf(created);
    }

    [Fact]
    public async Task Scenario_43_the_list_shows_each_shipment_with_its_status_direction_and_tracking_numbers()
    {
        var (db, tornado, wildfire) = await SeededAsync();

        var list = ValueOf(await Shipments(db).GetAll(tornado, null, null, default));

        Assert.Equal(4, list.Count);
        Assert.Equal(2, list.Count(s => s.Status == ShipmentStatus.Received));
        var partly = list.Single(s => s.Status == ShipmentStatus.PartlyReceived);
        Assert.Equal(2, partly.CaseCount);
        Assert.Equal(1, partly.ReceivedCaseCount);
        Assert.Contains(PartialOnTruckTracking, partly.TrackingNumbers);
        Assert.True(partly.IsInbound);
        var returning = list.Single(s => s.Status == ShipmentStatus.InTransit);
        Assert.False(returning.IsInbound);
        Assert.Contains(ReturnTracking, returning.TrackingNumbers);
        // Filters: by status and by a scanned tracking number or case number.
        Assert.Single(ValueOf(await Shipments(db).GetAll(tornado, null, ShipmentStatus.InTransit, default)));
        Assert.Single(ValueOf(await Shipments(db).GetAll(tornado, ReceivedHotspotTracking, null, default)));
        Assert.Single(ValueOf(await Shipments(db).GetAll(tornado, DiscrepancyCase, null, default)));
        Assert.Empty(ValueOf(await Shipments(db).GetAll(wildfire, null, null, default)));
    }

    [Fact]
    public async Task Scenario_44_a_scanned_tracking_number_opens_its_case_and_an_unknown_one_finds_nothing()
    {
        var (db, tornado, wildfire) = await SeededAsync();

        var found = ValueOf(await Shipments(db).ByTracking(tornado, PartialOnTruckTracking, default));
        var detail = ValueOf(await Shipments(db).GetById(tornado, found.ShipmentId, default));

        Assert.False(found.IsReceived);
        Assert.Equal(PartialOnTruckCase, detail.Cases.Single(c => c.Id == found.ShipmentCaseId).CaseItemNumber);
        Assert.Equal(404, StatusOf(await Shipments(db).ByTracking(tornado, "NOPE", default)));
        Assert.Equal(400, StatusOf(await Shipments(db).ByTracking(tornado, " ", default)));
        // Another DR's tracking numbers are not visible.
        Assert.Equal(404, StatusOf(await Shipments(db).ByTracking(wildfire, PartialOnTruckTracking, default)));
    }

    [Fact]
    public async Task Scenario_45_sending_a_case_out_needs_its_contents_checked_and_puts_it_and_them_in_transit()
    {
        var (db, tornado, _) = await SeededAsync();
        var draft = await DraftOutboundAsync(db, tornado, PhoneCase);
        var caseId = draft.Cases.Single().Id;

        Assert.Equal(ShipmentStatus.Draft, draft.Shipment.Status);
        Assert.Equal(7, draft.Cases.Single().Items.Count); // the seven phones still in the case
        Assert.Equal(400, StatusOf(await Shipments(db).Ship(tornado, draft.Shipment.Id, null, default)));

        ValueOf(await Shipments(db).SetTracking(tornado, draft.Shipment.Id, caseId, new CaseTrackingDto("794600009001", "FedEx"), default));
        var shipped = ValueOf(await Shipments(db).Ship(tornado, draft.Shipment.Id, Checked(draft), default));

        Assert.Equal(ShipmentStatus.InTransit, shipped.Shipment.Status);
        Assert.Equal("794600009001", shipped.Cases.Single().TrackingNumber);
        var caseItem = await ItemAsync(db, tornado, PhoneCase);
        Assert.Equal(ItemStatus.InTransit, caseItem.Status);
        Assert.Null(caseItem.LocationId);
        var children = await db.InventoryItems.Where(i => i.ParentCaseId == caseItem.Id).ToListAsync();
        Assert.Equal(7, children.Count);
        Assert.All(children, c => Assert.Equal(ItemStatus.InTransit, c.Status));
        // Shipping twice is harmless.
        Assert.Equal(ShipmentStatus.InTransit, ValueOf(await Shipments(db).Ship(tornado, draft.Shipment.Id, Checked(draft), default)).Shipment.Status);
    }

    [Fact]
    public async Task Scenario_46_a_draft_can_be_cancelled_but_a_shipped_shipment_cannot()
    {
        var (db, tornado, _) = await SeededAsync();
        var draft = await DraftOutboundAsync(db, tornado, PhoneCase, "794600009002", "FedEx");

        Assert.Equal(204, StatusOf(await Shipments(db).Delete(tornado, draft.Shipment.Id, default)));
        Assert.Equal(ItemStatus.InStock, (await ItemAsync(db, tornado, PhoneCase)).Status);

        var again = await DraftOutboundAsync(db, tornado, PhoneCase, "794600009002", "FedEx");
        ValueOf(await Shipments(db).Ship(tornado, again.Shipment.Id, Checked(again), default));
        Assert.Equal(409, StatusOf(await Shipments(db).Delete(tornado, again.Shipment.Id, default)));
        Assert.Equal(404, StatusOf(await Shipments(db).Delete(tornado, 99999, default)));
    }

    [Fact]
    public async Task Scenario_47_receiving_a_case_puts_it_and_everything_ticked_in_stock_at_the_destination()
    {
        var (db, tornado, _) = await SeededAsync();
        var found = ValueOf(await Shipments(db).ByTracking(tornado, PartialOnTruckTracking, default));
        var before = ValueOf(await Shipments(db).GetById(tornado, found.ShipmentId, default));
        var all = before.Cases.Single(c => c.Id == found.ShipmentCaseId).Items.Select(i => i.ItemId).ToList();

        var received = ValueOf(await Shipments(db).Receive(tornado, found.ShipmentId, found.ShipmentCaseId, new ReceiveCaseDto(all), default));

        Assert.Equal(ShipmentStatus.Received, received.Shipment.Status);
        Assert.NotNull(received.Shipment.ReceivedAtUtc);
        var hq = await LocationIdAsync(db, tornado, HqCode);
        var caseItem = await ItemAsync(db, tornado, PartialOnTruckCase);
        Assert.Equal(ItemStatus.InStock, caseItem.Status);
        Assert.Equal(hq, caseItem.LocationId);
        var children = await db.InventoryItems.Where(i => i.ParentCaseId == caseItem.Id).ToListAsync();
        Assert.Equal(2, children.Count);
        Assert.All(children, c => { Assert.Equal(ItemStatus.InStock, c.Status); Assert.Equal(hq, c.LocationId); });
    }

    [Fact]
    public async Task Scenario_48_an_item_that_did_not_arrive_becomes_missing_and_the_case_keeps_a_note()
    {
        var (db, tornado, _) = await SeededAsync();
        var found = ValueOf(await Shipments(db).ByTracking(tornado, PartialOnTruckTracking, default));
        var before = ValueOf(await Shipments(db).GetById(tornado, found.ShipmentId, default));
        var items = before.Cases.Single(c => c.Id == found.ShipmentCaseId).Items;

        var received = ValueOf(await Shipments(db).Receive(tornado, found.ShipmentId, found.ShipmentCaseId, new ReceiveCaseDto([items[0].ItemId]), default));

        var line = received.Cases.Single(c => c.Id == found.ShipmentCaseId);
        Assert.Equal("1 of 2 items arrived.", line.ReceivingNote);
        Assert.True(line.Items.Single(i => i.ItemId == items[0].ItemId).IsReceived);
        Assert.False(line.Items.Single(i => i.ItemId == items[1].ItemId).IsReceived);
        var lost = await db.InventoryItems.SingleAsync(i => i.Id == items[1].ItemId);
        Assert.Equal(ItemStatus.Missing, lost.Status);
        Assert.Null(lost.LocationId);

        // A note typed by the receiver replaces the generated one.
        var second = await DraftOutboundAsync(db, tornado, PhoneCase, "794600009003", "FedEx");
        ValueOf(await Shipments(db).Ship(tornado, second.Shipment.Id, Checked(second), default));
        var withNote = ValueOf(await Shipments(db).Receive(tornado, second.Shipment.Id, second.Cases.Single().Id, new ReceiveCaseDto([], "Box crushed"), default));
        Assert.Equal("Box crushed", withNote.Cases.Single().ReceivingNote);
    }

    [Fact]
    public async Task Scenario_49_receiving_is_idempotent_and_refuses_items_from_another_case_or_a_case_not_yet_shipped()
    {
        var (db, tornado, _) = await SeededAsync();
        var found = ValueOf(await Shipments(db).ByTracking(tornado, PartialOnTruckTracking, default));
        var detail = ValueOf(await Shipments(db).GetById(tornado, found.ShipmentId, default));
        var all = detail.Cases.Single(c => c.Id == found.ShipmentCaseId).Items.Select(i => i.ItemId).ToList();

        Assert.Equal(400, StatusOf(await Shipments(db).Receive(tornado, found.ShipmentId, found.ShipmentCaseId, new ReceiveCaseDto([(await ItemAsync(db, tornado, LaptopWithSerial)).Id]), default)));
        Assert.Equal(400, StatusOf(await Shipments(db).Receive(tornado, found.ShipmentId, found.ShipmentCaseId, new ReceiveCaseDto(null!), default)));

        var first = ValueOf(await Shipments(db).Receive(tornado, found.ShipmentId, found.ShipmentCaseId, new ReceiveCaseDto(all), default));
        var replay = ValueOf(await Shipments(db).Receive(tornado, found.ShipmentId, found.ShipmentCaseId, new ReceiveCaseDto([]), default));
        Assert.Equal(first.Shipment.ReceivedAtUtc, replay.Shipment.ReceivedAtUtc);
        Assert.All(replay.Cases.Single(c => c.Id == found.ShipmentCaseId).Items, i => Assert.True(i.IsReceived)); // the replay did not mark them missing

        var draft = await DraftOutboundAsync(db, tornado, PhoneCase, "794600009004", "FedEx");
        Assert.Equal(409, StatusOf(await Shipments(db).Receive(tornado, draft.Shipment.Id, draft.Cases.Single().Id, new ReceiveCaseDto([]), default)));
    }

    [Fact]
    public async Task Scenario_50_a_return_to_the_LFC_lands_the_cases_at_the_national_center()
    {
        var (db, tornado, _) = await SeededAsync();
        var found = ValueOf(await Shipments(db).ByTracking(tornado, ReturnTracking, default));
        var detail = ValueOf(await Shipments(db).GetById(tornado, found.ShipmentId, default));
        var all = detail.Cases.Single().Items.Select(i => i.ItemId).ToList();

        var received = ValueOf(await Shipments(db).Receive(tornado, found.ShipmentId, found.ShipmentCaseId, new ReceiveCaseDto(all), default));

        Assert.Equal(ShipmentStatus.Received, received.Shipment.Status);
        var caseItem = await ItemAsync(db, tornado, ReturnCase);
        Assert.Equal(await LfcIdAsync(db), caseItem.LocationId);
        Assert.Equal(ItemStatus.InStock, caseItem.Status);
    }

    [Fact]
    public async Task Scenario_51_expected_cases_from_the_LFC_arrive_in_transit_with_their_contents_and_can_then_be_received()
    {
        var (db, _, wildfire) = await SeededAsync();
        var lfc = await LfcIdAsync(db);
        var hq = await LocationIdAsync(db, wildfire, HqCode);
        var caseType = await TypeIdAsync(db, "CASE-VZN");
        var phoneType = await TypeIdAsync(db, "CELL-VS");

        var created = ValueOf(await Shipments(db).Create(wildfire, new CreateShipmentDto(lfc, hq, ExpectedCases:
            [new ExpectedCaseDto("WF-C01", caseType, "794600009101", "FedEx", [new ExpectedItemDto("WF-P01", phoneType, "SN-WF-P01"), new ExpectedItemDto("WF-P02", phoneType)])]), default));

        Assert.Equal(ShipmentStatus.InTransit, created.Shipment.Status);
        Assert.True(created.Shipment.IsInbound);
        Assert.Equal(3, (await db.InventoryItems.Where(i => i.DisasterResponseId == wildfire && i.ItemNumber.StartsWith("WF-")).ToListAsync()).Count(i => i.Status == ItemStatus.InTransit));

        var received = ValueOf(await Shipments(db).Receive(wildfire, created.Shipment.Id, created.Cases.Single().Id,
            new ReceiveCaseDto(created.Cases.Single().Items.Select(i => i.ItemId).ToList()), default));
        Assert.Equal(ShipmentStatus.Received, received.Shipment.Status);
        var phone = await ItemAsync(db, wildfire, "WF-P01");
        Assert.Equal(hq, phone.LocationId);
        Assert.Equal("WF-C01", (await db.InventoryItems.SingleAsync(i => i.Id == phone.ParentCaseId)).ItemNumber);
    }

    [Fact]
    public async Task Scenario_52_a_shipment_is_refused_when_the_rules_are_broken()
    {
        var (db, tornado, wildfire) = await SeededAsync();
        var lfc = await LfcIdAsync(db);
        var hq = await LocationIdAsync(db, tornado, HqCode);
        var closed = await LocationIdAsync(db, tornado, ClosedSiteCode);
        var wildfireHq = await LocationIdAsync(db, wildfire, HqCode);
        var caseType = await TypeIdAsync(db, "CASE-VZN");
        var phoneType = await TypeIdAsync(db, "CELL-VS");
        var phoneCase = await ItemAsync(db, tornado, PhoneCase);
        var laptop = await ItemAsync(db, tornado, LaptopWithSerial);
        var onTruck = await ItemAsync(db, tornado, PartialOnTruckCase);
        ExpectedCaseDto Expected(string number, int type = 0, string tracking = "794600009201") => new(number, type == 0 ? caseType : type, tracking, "FedEx", [new ExpectedItemDto($"{number}-P", phoneType)]);

        // Nothing to ship, the same place twice, a closed destination, somebody else's location.
        Assert.Equal(400, StatusOf(await Shipments(db).Create(tornado, new CreateShipmentDto(hq, lfc), default)));
        Assert.Equal(400, StatusOf(await Shipments(db).Create(tornado, new CreateShipmentDto(hq, hq, [new ShipCaseDto(phoneCase.Id)]), default)));
        Assert.Equal(400, StatusOf(await Shipments(db).Create(tornado, new CreateShipmentDto(lfc, closed, ExpectedCases: [Expected("X-C1")]), default)));
        Assert.Equal(400, StatusOf(await Shipments(db, AppRole.DrUser, "dr.user@example.org").Create(tornado, new CreateShipmentDto(hq, wildfireHq, [new ShipCaseDto(phoneCase.Id)]), default)));
        Assert.Equal(400, StatusOf(await Shipments(db).Create(tornado, new CreateShipmentDto(lfc, hq, ExpectedCases: [new ExpectedCaseDto("X-C0", caseType, "794600009200", "FedEx")]), default)));
        // Not a case, not in stock, already on a shipment.
        Assert.Equal(400, StatusOf(await Shipments(db).Create(tornado, new CreateShipmentDto(hq, lfc, [new ShipCaseDto(laptop.Id)]), default)));
        Assert.Equal(400, StatusOf(await Shipments(db).Create(tornado, new CreateShipmentDto(hq, lfc, [new ShipCaseDto(onTruck.Id)]), default)));
        ValueOf(await Shipments(db).Create(tornado, new CreateShipmentDto(hq, lfc, [new ShipCaseDto(phoneCase.Id, "794600009202", "FedEx")]), default));
        Assert.Equal(409, StatusOf(await Shipments(db).Create(tornado, new CreateShipmentDto(hq, lfc, [new ShipCaseDto(phoneCase.Id)]), default)));
        // A case that is not at the center cannot be sent from it, and expected cases come only from the LFC.
        Assert.Equal(400, StatusOf(await Shipments(db).Create(tornado, new CreateShipmentDto(lfc, hq, [new ShipCaseDto(phoneCase.Id)]), default)));
        Assert.Equal(400, StatusOf(await Shipments(db).Create(tornado, new CreateShipmentDto(hq, lfc, ExpectedCases: [Expected("X-C2")]), default)));
        // Expected cases: the number already exists, the type is not a case, a duplicate number.
        Assert.Equal(409, StatusOf(await Shipments(db).Create(tornado, new CreateShipmentDto(lfc, hq, ExpectedCases: [Expected(PhoneCase)]), default)));
        Assert.Equal(400, StatusOf(await Shipments(db).Create(tornado, new CreateShipmentDto(lfc, hq, ExpectedCases: [Expected("X-C3", phoneType)]), default)));
        Assert.Equal(400, StatusOf(await Shipments(db).Create(tornado, new CreateShipmentDto(lfc, hq, ExpectedCases: [Expected("X-C5"), Expected("x-c5", tracking: "2")]), default)));
        // The same tracking number on two shipments is a mistake.
        ValueOf(await Shipments(db).Create(tornado, new CreateShipmentDto(lfc, hq, ExpectedCases: [Expected("X-C6", tracking: "794600009203")]), default));
        Assert.Equal(409, StatusOf(await Shipments(db).Create(tornado, new CreateShipmentDto(lfc, hq, ExpectedCases: [Expected("X-C7", tracking: "794600009203")]), default)));
        var other = ValueOf(await Shipments(db).ByTracking(tornado, ReceivedLaptopTracking, default));
        Assert.Equal(409, StatusOf(await Shipments(db).SetTracking(tornado, other.ShipmentId, other.ShipmentCaseId, new CaseTrackingDto("794600009203", "FedEx"), default)));
        // A tracking number can still be corrected after the case arrives.
        ValueOf(await Shipments(db).SetTracking(tornado, other.ShipmentId, other.ShipmentCaseId, new CaseTrackingDto("794600009299", "FedEx"), default));
        Assert.Equal(400, StatusOf(await Shipments(db).SetTracking(tornado, other.ShipmentId, other.ShipmentCaseId, new CaseTrackingDto(" ", "FedEx"), default)));
    }

    [Fact]
    public async Task Scenario_53_a_DR_user_ships_and_receives_in_assigned_DRs_only_and_a_viewer_can_only_read()
    {
        var (db, tornado, wildfire) = await SeededAsync();
        const string drUser = DatabaseSeederUsers.DrUser;

        Assert.Equal(200, StatusOf(await Shipments(db, AppRole.DrUser, drUser).GetAll(tornado, null, null, default)));
        Assert.Equal(404, StatusOf(await Shipments(db, AppRole.DrUser, drUser).GetAll(wildfire, null, null, default)));
        Assert.Equal(200, StatusOf(await Shipments(db, AppRole.Viewer, "viewer@example.org").GetAll(wildfire, null, null, default)));

        foreach (var m in typeof(ShipmentsController).GetMethods().Where(m => m.GetCustomAttributes(typeof(Microsoft.AspNetCore.Mvc.HttpPostAttribute), true).Length > 0
            || m.GetCustomAttributes(typeof(Microsoft.AspNetCore.Mvc.HttpPutAttribute), true).Length > 0
            || m.GetCustomAttributes(typeof(Microsoft.AspNetCore.Mvc.HttpDeleteAttribute), true).Length > 0))
        {
            var policy = m.GetCustomAttributes(typeof(Microsoft.AspNetCore.Authorization.AuthorizeAttribute), true)
                .Cast<Microsoft.AspNetCore.Authorization.AuthorizeAttribute>().SingleOrDefault()?.Policy;
            Assert.True(policy == Dims.Api.Auth.Policies.CanEditEquipment, $"ShipmentsController.{m.Name} needs the CanEditEquipment policy");
        }
    }

    private static ShipShipmentDto Checked(ShipmentDetailDto draft, DateOnly? date = null, params int[] leftOut) => new(date,
        draft.Cases.Select(c => new ShipCaseContentsDto(c.Id, c.Items.Select(i => i.ItemId).Except(leftOut).ToList(),
            c.Items.Select(i => i.ItemId).Intersect(leftOut).ToList())).ToList());

    [Fact]
    public async Task Scenario_104_contents_are_confirmed_to_ship_and_what_is_not_in_the_case_stays_behind()
    {
        var (db, tornado, _) = await SeededAsync();
        var draft = await DraftOutboundAsync(db, tornado, PhoneCase, "794600009104", "FedEx");
        var absent = draft.Cases.Single().Items[0].ItemId;

        Assert.Equal(400, StatusOf(await Shipments(db).Ship(tornado, draft.Shipment.Id, null, default)));
        var stale = Checked(draft) with { Cases = [new ShipCaseContentsDto(draft.Cases.Single().Id, [absent])] };
        Assert.Equal(409, StatusOf(await Shipments(db).Ship(tornado, draft.Shipment.Id, stale, default)));
        var shipped = ValueOf(await Shipments(db).Ship(tornado, draft.Shipment.Id, Checked(draft, null, absent), default));

        Assert.Equal(6, shipped.Cases.Single().Items.Count);
        var behind = await db.InventoryItems.SingleAsync(i => i.Id == absent);
        Assert.Equal(ItemStatus.InStock, behind.Status);
        Assert.Null(behind.ParentCaseId);
    }

    [Fact]
    public async Task Scenario_105_the_actual_ship_date_is_recorded_and_can_be_corrected()
    {
        var (db, tornado, wildfire) = await SeededAsync();
        var draft = await DraftOutboundAsync(db, tornado, PhoneCase, "794600009105", "FedEx");
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var id = draft.Shipment.Id;

        Assert.Equal(409, StatusOf(await Shipments(db).SetShipDate(tornado, id, new ShipDateDto(today), default)));
        Assert.Equal(400, StatusOf(await Shipments(db).Ship(tornado, id, Checked(draft, today.AddDays(5)), default)));
        var shipped = ValueOf(await Shipments(db).Ship(tornado, id, Checked(draft, today.AddDays(-3)), default));
        Assert.Equal(today.AddDays(-3), DateOnly.FromDateTime(shipped.Shipment.ShippedAtUtc!.Value));

        var moved = ValueOf(await Shipments(db).SetShipDate(tornado, id, new ShipDateDto(today.AddDays(-2)), default));
        Assert.Equal(today.AddDays(-2), DateOnly.FromDateTime(moved.Shipment.ShippedAtUtc!.Value));
        Assert.Equal(404, StatusOf(await Shipments(db).SetShipDate(wildfire, id, new ShipDateDto(today), default)));
    }

    [Fact]
    public async Task Scenario_144_only_the_sending_side_changes_a_ship_date()
    {
        var (db, tornado, _) = await SeededAsync();
        var membership = await db.DisasterResponseUsers.Where(m => m.DisasterResponseId == tornado)
            .Where(m => db.AppUsers.Any(u => u.Email == m.UserEmail && u.Role == AppRole.DrUser)).FirstAsync();
        var drUser = Shipments(db, AppRole.DrUser, membership.UserEmail);
        var lfc = await LfcIdAsync(db);
        var fromCenter = await db.Shipments.FirstAsync(s => s.DisasterResponseId == tornado && s.FromLocationId == lfc && s.ShippedAtUtc != null);
        var day = new ShipDateDto(DateOnly.FromDateTime(fromCenter.ShippedAtUtc!.Value));

        Assert.Equal(403, StatusOf(await drUser.SetShipDate(tornado, fromCenter.Id, day, default)));
        Assert.Equal(200, StatusOf(await Shipments(db, AppRole.Logistics).SetShipDate(tornado, fromCenter.Id, day, default)));
    }

    [Fact]
    public async Task Scenario_106_the_center_sends_from_its_stock_and_the_equipment_becomes_the_receiving_DRs()
    {
        var (db, tornado, wildfire) = await SeededAsync();
        var lfc = await LfcIdAsync(db);
        var wildfireHq = await LocationIdAsync(db, wildfire, HqCode);
        // The tornado DR's return arrives at the center.
        var back = ValueOf(await Shipments(db).GetById(tornado, ValueOf(await Shipments(db).ByTracking(tornado, ReturnTracking, default)).ShipmentId, default));
        ValueOf(await Shipments(db, AppRole.Logistics).Receive(tornado, back.Shipment.Id, back.Cases[0].Id,
            new ReceiveCaseDto(back.Cases[0].Items.Select(i => i.ItemId).ToList()), default));

        var stock = ValueOf(await Shipments(db, AppRole.Logistics).WarehouseCases(wildfire, default));
        var returned = Assert.Single(stock, c => c.ItemNumber == ReturnCase);
        Assert.Equal(TornadoDr, returned.DrNumber);
        var send = new CreateShipmentDto(lfc, wildfireHq, [new ShipCaseDto(returned.Id, "794600009106", "FedEx")]);
        var draft = ValueOf(await Shipments(db, AppRole.Logistics).Create(wildfire, send, default));

        // The DR sees it as inbound, but only the center packs and ships it.
        var seen = ValueOf(await Shipments(db).GetById(wildfire, draft.Shipment.Id, default)).Shipment;
        Assert.True(seen.IsInbound);
        Assert.Equal(ShipmentStatus.Draft, seen.Status);
        var shipped = ValueOf(await Shipments(db, AppRole.Logistics).Ship(wildfire, draft.Shipment.Id, Checked(draft), default));
        Assert.Equal(ShipmentStatus.InTransit, shipped.Shipment.Status);
        Assert.Equal(wildfire, (await db.InventoryItems.SingleAsync(i => i.Id == returned.Id)).DisasterResponseId);
        Assert.All(shipped.Cases[0].Items, line => Assert.Equal(wildfire, db.InventoryItems.Single(i => i.Id == line.ItemId).DisasterResponseId));
        Assert.DoesNotContain(ValueOf(await Shipments(db).WarehouseCases(wildfire, default)), c => c.Id == returned.Id);
    }

    [Fact]
    public async Task Scenario_107_a_DR_user_cannot_see_or_send_the_centers_stock()
    {
        var (db, tornado, _) = await SeededAsync();
        var lfc = await LfcIdAsync(db);
        var hq = await LocationIdAsync(db, tornado, HqCode);
        var membership = await db.DisasterResponseUsers
            .Where(m => db.AppUsers.Any(u => u.Email == m.UserEmail && u.Role == AppRole.DrUser)).FirstAsync();
        var drUser = Shipments(db, AppRole.DrUser, membership.UserEmail);
        var dr = membership.DisasterResponseId;
        var to = await LocationIdAsync(db, dr, HqCode);
        var item = await ItemAsync(db, tornado, PhoneCase);

        Assert.Equal(403, StatusOf(await drUser.WarehouseCases(dr, default)));
        Assert.Equal(403, StatusOf(await drUser.Create(dr, new CreateShipmentDto(lfc, to, [new ShipCaseDto(item.Id)]), default)));
    }
}
