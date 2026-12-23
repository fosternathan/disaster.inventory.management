using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Dims.Api.Controllers;
using Dims.Application.Dtos;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using static Dims.Infrastructure.Persistence.SeedScenarios;
using static Dims.Tests.Results;

namespace Dims.Tests;

/// <summary>
/// Receiving depends on the role and on where the shipment is going (docs/test-scenarios.md, scenarios 62 to 66): a DR user cannot
/// receive a shipment going to the Logistics Fulfillment Center, and Logistics Fulfillment staff receive only there.
/// </summary>
public class ReceivingByRoleTests
{
    private const string DrUserEmail = "dr.user@example.org";

    private static async Task<(ApplicationDbContext Db, int Tornado)> SeededAsync()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        return (db, await db.DisasterResponses.Where(d => d.DrNumber == TornadoDr).Select(d => d.Id).SingleAsync());
    }

    private static ShipmentsController Shipments(ApplicationDbContext db, AppRole role, string user = "unit-test")
    {
        var current = new TestCurrentUser(role, user);
        return new ShipmentsController(db, new DrAccessScope(db, current), current, NullLogger<ShipmentsController>.Instance);
    }

    /// <summary>The in-transit shipment going back to the Logistics Fulfillment Center (a case returned from the DR).</summary>
    private static async Task<(int ShipmentId, int CaseId, List<int> ItemIds)> ToCenterAsync(ApplicationDbContext db, int dr)
    {
        var shipment = ValueOf(await Shipments(db, AppRole.Admin).GetAll(dr, null, ShipmentStatus.InTransit, default)).Single();
        var detail = ValueOf(await Shipments(db, AppRole.Admin).GetById(dr, shipment.Id, default));
        Assert.True(db.Locations.Single(l => l.Id == shipment.ToLocationId).IsLogisticsCenter);
        var c = detail.Cases.First(x => !x.IsReceived);
        return (shipment.Id, c.Id, c.Items.Select(i => i.ItemId).ToList());
    }

    /// <summary>A case still on the truck to a DR location (the partly received shipment from the Logistics Fulfillment Center).</summary>
    private static async Task<(int ShipmentId, int CaseId, List<int> ItemIds)> ToSiteAsync(ApplicationDbContext db, int dr)
    {
        var shipment = ValueOf(await Shipments(db, AppRole.Admin).GetAll(dr, null, ShipmentStatus.PartlyReceived, default)).Single();
        var detail = ValueOf(await Shipments(db, AppRole.Admin).GetById(dr, shipment.Id, default));
        Assert.False(db.Locations.Single(l => l.Id == shipment.ToLocationId).IsLogisticsCenter);
        var c = detail.Cases.First(x => !x.IsReceived);
        return (shipment.Id, c.Id, c.Items.Select(i => i.ItemId).ToList());
    }

    [Theory]
    [InlineData(AppRole.Admin, true, true)]
    [InlineData(AppRole.FullAccess, true, true)]
    [InlineData(AppRole.DrUser, false, true)]
    [InlineData(AppRole.Logistics, true, false)]
    [InlineData(AppRole.Viewer, false, false)]
    public void The_rule_gives_each_role_the_locations_it_may_receive_at(AppRole role, bool atCenter, bool atSite)
    {
        Assert.Equal(atCenter, ReceivingRules.CanReceive(role, destinationIsLogisticsCenter: true));
        Assert.Equal(atSite, ReceivingRules.CanReceive(role, destinationIsLogisticsCenter: false));
    }

    [Fact]
    public async Task Scenario_62_a_DR_user_cannot_receive_a_shipment_going_to_the_Logistics_Fulfillment_Center()
    {
        var (db, tornado) = await SeededAsync();
        var (shipmentId, caseId, itemIds) = await ToCenterAsync(db, tornado);

        var result = await Shipments(db, AppRole.DrUser, DrUserEmail).Receive(tornado, shipmentId, caseId, new ReceiveCaseDto(itemIds), default);

        Assert.Equal(403, StatusOf(result));
        Assert.Contains("Logistics Fulfillment", ((ObjectResult)result.Result!).Value!.ToString());
        Assert.False(db.ShipmentCases.Single(c => c.Id == caseId).IsReceived);
    }

    [Fact]
    public async Task Scenario_63_Logistics_Fulfillment_staff_receive_a_shipment_going_to_the_center()
    {
        var (db, tornado) = await SeededAsync();
        var (shipmentId, caseId, itemIds) = await ToCenterAsync(db, tornado);

        var received = ValueOf(await Shipments(db, AppRole.Logistics, "logistics@example.org").Receive(tornado, shipmentId, caseId, new ReceiveCaseDto(itemIds), default));

        Assert.True(received.Cases.Single(c => c.Id == caseId).IsReceived);
    }

    [Fact]
    public async Task Scenario_64_Logistics_Fulfillment_staff_cannot_receive_at_a_DR_location()
    {
        var (db, tornado) = await SeededAsync();
        var (shipmentId, caseId, itemIds) = await ToSiteAsync(db, tornado);

        var result = await Shipments(db, AppRole.Logistics).Receive(tornado, shipmentId, caseId, new ReceiveCaseDto(itemIds), default);

        Assert.Equal(403, StatusOf(result));
        Assert.False(db.ShipmentCases.Single(c => c.Id == caseId).IsReceived);
    }

    [Fact]
    public async Task Scenario_65_a_DR_user_still_receives_at_their_own_DR_location_and_staff_receive_at_either()
    {
        var (db, tornado) = await SeededAsync();
        var site = await ToSiteAsync(db, tornado);
        var center = await ToCenterAsync(db, tornado);

        Assert.True(ValueOf(await Shipments(db, AppRole.DrUser, DrUserEmail).Receive(tornado, site.ShipmentId, site.CaseId, new ReceiveCaseDto(site.ItemIds), default))
            .Cases.Single(c => c.Id == site.CaseId).IsReceived);
        Assert.True(ValueOf(await Shipments(db, AppRole.FullAccess).Receive(tornado, center.ShipmentId, center.CaseId, new ReceiveCaseDto(center.ItemIds), default))
            .Cases.Single(c => c.Id == center.CaseId).IsReceived);
    }

    [Fact]
    public async Task Scenario_66_the_shipment_says_whether_the_signed_in_role_can_receive_it()
    {
        var (db, tornado) = await SeededAsync();
        var center = await ToCenterAsync(db, tornado);
        var site = await ToSiteAsync(db, tornado);

        bool CanReceive(AppRole role, int shipmentId, ShipmentStatus status) =>
            ValueOf(Shipments(db, role, role == AppRole.DrUser ? DrUserEmail : "x@example.org").GetAll(tornado, null, status, default).GetAwaiter().GetResult())
                .Single(s => s.Id == shipmentId).CanReceive;

        Assert.False(CanReceive(AppRole.DrUser, center.ShipmentId, ShipmentStatus.InTransit));
        Assert.True(CanReceive(AppRole.Logistics, center.ShipmentId, ShipmentStatus.InTransit));
        Assert.True(CanReceive(AppRole.DrUser, site.ShipmentId, ShipmentStatus.PartlyReceived));
        Assert.False(CanReceive(AppRole.Logistics, site.ShipmentId, ShipmentStatus.PartlyReceived));
    }

    [Fact]
    public async Task Logistics_Fulfillment_staff_see_every_Disaster_Response_without_being_assigned()
    {
        var (db, tornado) = await SeededAsync();
        var scope = new DrAccessScope(db, new TestCurrentUser(AppRole.Logistics, "logistics@example.org"));

        Assert.True(scope.SeesAll);
        Assert.True(await scope.CanAccessAsync(tornado, default));
        Assert.True(await scope.CanAccessAsync(await db.DisasterResponses.Where(d => d.DrNumber == WildfireDr).Select(d => d.Id).SingleAsync(), default));
    }

    [Fact]
    public async Task Logistics_is_a_seeded_role_with_a_sample_user()
    {
        var (db, _) = await SeededAsync();

        Assert.Contains(db.AppUsers, u => u.Role == AppRole.Logistics);
        await RoleSeeder.EnsureBuiltInAsync(db);
        Assert.Single(db.RoleDefinitions.Where(r => r.Name == BuiltInRoles.Logistics));
    }
}

/// <summary>An Admin acting as a DR user reaches every DR without being assigned to it (scenario 69).</summary>
public class AdminActingAsDrUserTests
{
    private static async Task<(ApplicationDbContext Db, int Tornado, int Wildfire)> SeededAsync()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        var drs = await db.DisasterResponses.ToDictionaryAsync(d => d.DrNumber, d => d.Id);
        return (db, drs[TornadoDr], drs[WildfireDr]);
    }

    [Fact]
    public async Task Scenario_69_an_admin_acting_as_a_DR_user_reaches_every_DR_without_being_assigned()
    {
        var (db, tornado, wildfire) = await SeededAsync();
        var scope = new DrAccessScope(db, new TestCurrentUser(AppRole.DrUser, "admin@example.org", actualAdmin: true));

        Assert.True(scope.SeesAll);
        Assert.True(await scope.CanAccessAsync(tornado, default));
        Assert.True(await scope.CanAccessAsync(wildfire, default));
        Assert.Equal(3, ValueOf(await new DisasterResponsesController(db, new TestCurrentUser(AppRole.DrUser, "admin@example.org", actualAdmin: true), scope).GetAll(default)).Count);
    }

    [Fact]
    public async Task A_real_DR_user_is_still_limited_to_their_assigned_DRs()
    {
        var (db, tornado, wildfire) = await SeededAsync();
        var scope = new DrAccessScope(db, new TestCurrentUser(AppRole.DrUser, "dr.user@example.org", actualAdmin: false));

        Assert.False(scope.SeesAll);
        Assert.True(await scope.CanAccessAsync(tornado, default));
        Assert.False(await scope.CanAccessAsync(wildfire, default));
    }
}
