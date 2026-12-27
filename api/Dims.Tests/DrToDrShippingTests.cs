using Dims.Api.Controllers;
using Dims.Application.Dtos;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;

namespace Dims.Tests;

// Scenarios 187 and 188 in docs/test-scenarios.md.
public class DrToDrShippingTests
{
    private static ShipmentsController Shipments(ApplicationDbContext db, AppRole role = AppRole.Admin, string user = "admin@example.org")
    {
        var current = new TestCurrentUser(role, user);
        return new ShipmentsController(db, new DrAccessScope(db, current), current, NullLogger<ShipmentsController>.Instance);
    }

    private static async Task<(ApplicationDbContext Db, int From, int To, InventoryItem Case, Location Destination)> ArrangeAsync()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        var drs = await db.DisasterResponses.ToDictionaryAsync(d => d.DrNumber, d => d.Id);
        var (from, to) = (drs[SeedScenarios.TornadoDr], drs[SeedScenarios.WildfireDr]);
        var box = await db.InventoryItems.Where(i => i.DisasterResponseId == from && i.ItemType!.IsCase && i.ParentCaseId == null && i.IsActive
                && i.Status == ItemStatus.InStock && i.Location!.DisasterResponseId == from
                && db.InventoryItems.Any(x => x.ParentCaseId == i.Id && x.Status == ItemStatus.InStock)
                && !db.ShipmentCases.Any(s => s.CaseItemId == i.Id && !s.IsReceived))
            .FirstAsync();
        var destination = await db.Locations.AsNoTracking().Where(l => l.DisasterResponseId == to && l.DateClosed == null).FirstAsync();
        return (db, from, to, box, destination);
    }

    [Fact]
    public async Task Scenario_187_a_case_sent_to_another_DR_joins_it_and_the_sender_can_still_see_the_shipment()
    {
        var (db, from, to, box, destination) = await ArrangeAsync();
        var inside = await db.InventoryItems.Where(i => i.ParentCaseId == box.Id && i.Status == ItemStatus.InStock && i.IsActive).Select(i => i.Id).ToListAsync();
        Assert.Contains((await Shipments(db).OtherDrDestinations(from, default)).Value!, d => d.Id == destination.Id);

        var made = (await Shipments(db).Create(from, new CreateShipmentDto(box.LocationId!.Value, destination.Id, [new ShipCaseDto(box.Id)]), default)).Result;
        var draft = (ShipmentDetailDto)Assert.IsType<CreatedAtActionResult>(made).Value!;
        await Shipments(db).Ship(from, draft.Shipment.Id, new ShipShipmentDto(Cases: [new ShipCaseContentsDto(draft.Cases[0].Id, inside)]), default);

        Assert.All(await db.InventoryItems.AsNoTracking().Where(i => i.Id == box.Id || inside.Contains(i.Id)).ToListAsync(),
            i => Assert.Equal((to, ItemStatus.InTransit), (i.DisasterResponseId, i.Status)));
        var sent = (await Shipments(db).GetById(from, draft.Shipment.Id, default)).Value!;
        Assert.False(sent.Shipment.CanReceive);
        Assert.IsType<NotFoundResult>((await Shipments(db).Receive(from, draft.Shipment.Id, draft.Cases[0].Id, new ReceiveCaseDto(inside), default)).Result);

        await Shipments(db).Receive(to, draft.Shipment.Id, draft.Cases[0].Id, new ReceiveCaseDto(inside), default);
        var arrived = await db.InventoryItems.AsNoTracking().SingleAsync(i => i.Id == box.Id);
        Assert.Equal((to, (int?)destination.Id, ItemStatus.InStock), (arrived.DisasterResponseId, arrived.LocationId, arrived.Status));
    }

    [Fact]
    public async Task Scenario_188_a_DR_user_cannot_send_to_another_DR()
    {
        var (db, from, _, box, destination) = await ArrangeAsync();
        var shipments = Shipments(db, AppRole.DrUser, "dr.user@example.org");

        var listed = (await shipments.OtherDrDestinations(from, default)).Result;
        var made = (await shipments.Create(from, new CreateShipmentDto(box.LocationId!.Value, destination.Id, [new ShipCaseDto(box.Id)]), default)).Result;

        Assert.Equal(403, ((ObjectResult)listed!).StatusCode);
        Assert.IsNotType<CreatedAtActionResult>(made);
        Assert.False(await db.Shipments.AnyAsync(s => s.ToLocationId == destination.Id && s.DisasterResponseId == from));
    }
}
