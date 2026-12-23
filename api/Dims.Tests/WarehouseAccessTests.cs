using Microsoft.AspNetCore.Authorization;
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

/// <summary>Who has warehouse access on the national locations, and the locations grid shows each location's DR (scenarios 73 to 76).</summary>
public class WarehouseAccessTests
{
    private static async Task<(ApplicationDbContext Db, int Tornado)> SeededAsync()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        return (db, await db.DisasterResponses.Where(d => d.DrNumber == TornadoDr).Select(d => d.Id).SingleAsync());
    }

    private static LocationsController Locations(ApplicationDbContext db, AppRole role, string user = "unit-test")
    {
        var current = new TestCurrentUser(role, user);
        return new LocationsController(db, new DrAccessScope(db, current), current, NullLogger<LocationsController>.Instance);
    }

    private static RolesController Roles(ApplicationDbContext db) =>
        new(db, new TestCurrentUser(AppRole.Admin), new SecurityEventLog(db));

    private static async Task<int> SwitchAsync(ApplicationDbContext db, string role, bool on)
    {
        var id = await db.RoleDefinitions.Where(r => r.Name == role).Select(r => r.Id).SingleAsync();
        var result = await Roles(db).Update(id, new RolesController.SaveRoleDto(null, null, null, on), default);
        return result.Value is null ? StatusOf(result) ?? 0 : 200;
    }

    private static Task<bool> HasAccessAsync(ApplicationDbContext db, AppRole role) =>
        new DrAccessScope(db, new TestCurrentUser(role)).HasWarehouseAccessAsync(default);

    [Fact]
    public async Task Scenario_73_only_Admins_and_Logistics_have_warehouse_access()
    {
        var (db, _) = await SeededAsync();
        await RoleSeeder.EnsureBuiltInAsync(db);

        Assert.True(await HasAccessAsync(db, AppRole.Admin));
        Assert.True(await HasAccessAsync(db, AppRole.Logistics));
        foreach (var role in new[] { AppRole.FullAccess, AppRole.Viewer, AppRole.DrUser }) Assert.False(await HasAccessAsync(db, role));
    }

    [Fact]
    public async Task Scenario_74_an_Admin_switches_warehouse_access_off_and_on_for_Logistics_and_no_other_role_can_have_it()
    {
        var (db, _) = await SeededAsync();
        await RoleSeeder.EnsureBuiltInAsync(db);

        Assert.Equal(200, await SwitchAsync(db, BuiltInRoles.Logistics, false));
        Assert.False(await HasAccessAsync(db, AppRole.Logistics));
        Assert.True(await HasAccessAsync(db, AppRole.Admin));
        Assert.Equal(200, await SwitchAsync(db, BuiltInRoles.Logistics, true));
        Assert.True(await HasAccessAsync(db, AppRole.Logistics));

        Assert.Equal(400, await SwitchAsync(db, BuiltInRoles.FullAccess, true));
        Assert.Equal(400, await SwitchAsync(db, BuiltInRoles.DrUser, true));
        Assert.Equal(400, StatusOf(await Roles(db).Create(new RolesController.SaveRoleDto("Auditor", null, null, true), default)));
        Assert.Equal(409, await SwitchAsync(db, BuiltInRoles.Admin, false));
    }

    [Fact]
    public async Task Scenario_75_Logistics_manages_the_warehouse_only_while_the_role_has_it_switched_on()
    {
        var (db, tornado) = await SeededAsync();
        await RoleSeeder.EnsureBuiltInAsync(db);
        var lfc = await db.Locations.SingleAsync(l => l.IsLogisticsCenter);
        var logistics = Locations(db, AppRole.Logistics);

        var renamed = ValueOf(await logistics.Update(tornado, lfc.Id, new UpsertLocationDto(lfc.Code, "Central Warehouse", IsWarehouse: true), default));
        Assert.Equal("Central Warehouse", renamed.Name);
        Assert.Equal(201, StatusOf(await logistics.Create(tornado, new UpsertLocationDto("NATWH", "North warehouse", IsNational: true, IsWarehouse: true), default)));
        Assert.Equal(404, StatusOf(await logistics.Delete(tornado, lfc.Id, default)));

        await SwitchAsync(db, BuiltInRoles.Logistics, false);
        Assert.Equal(404, StatusOf(await logistics.Update(tornado, lfc.Id, new UpsertLocationDto(lfc.Code, "Nope"), default)));
        Assert.Equal(403, StatusOf(await logistics.Create(tornado, new UpsertLocationDto("NAT2", "Nope", IsNational: true), default)));
        Assert.True(db.Locations.Single(l => l.Id == lfc.Id).IsLogisticsCenter);
    }

    [Fact]
    public async Task Scenario_76_the_locations_grid_shows_each_locations_DR_and_an_Admin_can_list_every_DR()
    {
        var (db, tornado) = await SeededAsync();

        var own = ValueOf(await Locations(db, AppRole.Admin).GetAll(tornado, false, default));
        Assert.All(own.Where(l => !l.IsLogisticsCenter), l => Assert.Equal(TornadoDr, l.DrNumber));
        Assert.Null(own.Single(l => l.IsLogisticsCenter).DrNumber);

        var all = ValueOf(await Locations(db, AppRole.Admin).GetAll(tornado, true, default));
        Assert.True(all.Count > own.Count);
        Assert.Contains(all, l => l.DrNumber == WildfireDr);
        Assert.Equal(403, StatusOf(await Locations(db, AppRole.DrUser, "dr.user@example.org").GetAll(tornado, true, default)));
        Assert.Equal(403, StatusOf(await Locations(db, AppRole.FullAccess).GetAll(tornado, true, default)));
    }
}

/// <summary>An Admin can edit and delete every location, wherever it is (scenario 77).</summary>
public class AdminEditsAnyLocationTests
{
    private static async Task<(ApplicationDbContext Db, int Tornado, int Wildfire)> SeededAsync()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        var drs = await db.DisasterResponses.ToDictionaryAsync(d => d.DrNumber, d => d.Id);
        return (db, drs[TornadoDr], drs[WildfireDr]);
    }

    private static LocationsController Locations(ApplicationDbContext db, AppRole role)
    {
        var current = new TestCurrentUser(role, "unit-test");
        return new LocationsController(db, new DrAccessScope(db, current), current, NullLogger<LocationsController>.Instance);
    }

    [Fact]
    public async Task Scenario_77_an_Admin_edits_the_warehouse_and_another_DRs_locations_but_other_roles_cannot()
    {
        var (db, tornado, wildfire) = await SeededAsync();
        var lfc = await db.Locations.SingleAsync(l => l.IsLogisticsCenter);
        var wildfireSite = await db.Locations.FirstAsync(l => l.DisasterResponseId == wildfire);

        var renamed = ValueOf(await Locations(db, AppRole.Admin).Update(tornado, lfc.Id, new UpsertLocationDto(lfc.Code, "Central Warehouse", City: "Springfield", State: "MO", IsWarehouse: true), default));
        Assert.Equal("Central Warehouse", renamed.Name);
        Assert.True(renamed.IsLogisticsCenter);
        Assert.Null(renamed.DrNumber);

        var edited = ValueOf(await Locations(db, AppRole.Admin).Update(tornado, wildfireSite.Id, new UpsertLocationDto(wildfireSite.Code, "Renamed by an admin"), default));
        Assert.Equal("Renamed by an admin", edited.Name);
        Assert.Equal(WildfireDr, edited.DrNumber);

        // No Logistics role row is seeded here, so it has no warehouse access.
        foreach (var role in new[] { AppRole.FullAccess, AppRole.Logistics, AppRole.DrUser })
        {
            Assert.Equal(404, StatusOf(await Locations(db, role).Update(tornado, lfc.Id, new UpsertLocationDto(lfc.Code, "Nope"), default)));
            Assert.Equal(404, StatusOf(await Locations(db, role).Update(tornado, wildfireSite.Id, new UpsertLocationDto(wildfireSite.Code, "Nope"), default)));
        }
    }

    [Fact]
    public async Task Scenario_86_the_location_details_set_a_national_location_and_the_warehouse_mark_but_a_DR_location_cannot_be_a_warehouse()
    {
        var (db, tornado, _) = await SeededAsync();
        var admin = Locations(db, AppRole.Admin);

        var created = ValueOf(await admin.Create(tornado, new UpsertLocationDto("NATWH", "North warehouse", IsNational: true, IsWarehouse: true), default));
        Assert.Null(created.DrNumber);
        Assert.True(created.IsLogisticsCenter);

        var cleared = ValueOf(await admin.Update(tornado, created.Id, new UpsertLocationDto("NATWH", "North warehouse", IsWarehouse: false), default));
        Assert.False(cleared.IsLogisticsCenter);

        Assert.Equal(400, StatusOf(await admin.Create(tornado, new UpsertLocationDto("BAD", "On a DR", IsWarehouse: true), default)));
        var own = ValueOf(await admin.Create(tornado, new UpsertLocationDto("OWN", "On this DR"), default));
        Assert.Equal(400, StatusOf(await admin.Update(tornado, own.Id, new UpsertLocationDto("OWN", "On this DR", IsWarehouse: true), default)));
        Assert.Equal(403, StatusOf(await Locations(db, AppRole.FullAccess).Create(tornado, new UpsertLocationDto("NAT2", "Nope", IsNational: true), default)));
        Assert.Equal(409, StatusOf(await admin.Create(tornado, new UpsertLocationDto("NATWH", "Duplicate", IsNational: true), default)));
    }

    [Fact]
    public async Task An_Admin_can_delete_an_unused_location_on_any_DR_but_not_one_in_use()
    {
        var (db, tornado, wildfire) = await SeededAsync();
        var fresh = new Dims.Domain.Entities.Location { DisasterResponseId = wildfire, Code = "TMP", Name = "Temporary", IsSite = true };
        db.Locations.Add(fresh);
        await db.SaveChangesAsync();

        Assert.Equal(204, StatusOf(await Locations(db, AppRole.Admin).Delete(tornado, fresh.Id, default)));
        var lfc = await db.Locations.SingleAsync(l => l.IsLogisticsCenter);
        Assert.Equal(409, StatusOf(await Locations(db, AppRole.Admin).Delete(tornado, lfc.Id, default)));
    }
}
