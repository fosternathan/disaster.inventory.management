using Dims.Api.Controllers;
using Dims.Application.Dtos;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;

namespace Dims.Tests;

// Scenarios 183 and 184 in docs/test-scenarios.md.
public class SharedPlacesTests
{
    private static async Task<(ApplicationDbContext Db, int Tornado, int Wildfire)> SeededAsync()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        var drs = await db.DisasterResponses.ToDictionaryAsync(d => d.DrNumber, d => d.Id);
        return (db, drs[SeedScenarios.TornadoDr], drs[SeedScenarios.WildfireDr]);
    }

    private static LocationsController Locations(ApplicationDbContext db, AppRole role = AppRole.Admin, string user = "admin@example.org")
    {
        var current = new TestCurrentUser(role, user);
        return new LocationsController(db, new DrAccessScope(db, current), current, NullLogger<LocationsController>.Instance);
    }

    private static VendorsController Vendors(ApplicationDbContext db, AppRole role = AppRole.Admin, string user = "admin@example.org")
    {
        var current = new TestCurrentUser(role, user);
        return new VendorsController(db, new DrAccessScope(db, current), current, NullLogger<VendorsController>.Instance);
    }

    [Fact]
    public async Task Scenario_183_a_shared_location_and_vendor_show_on_each_DR_listed()
    {
        var (db, tornado, wildfire) = await SeededAsync();

        var there = (await Locations(db).GetAll(wildfire, ct: default)).Value!;
        var yard = Assert.Single(there, l => l.Code == SeedScenarios.SharedPlace);
        Assert.Equal([wildfire], yard.AlsoOnDrIds!);
        Assert.Contains((await Vendors(db).GetAll(wildfire, default)).Value!, v => v.Code == "SHR");

        // Only the DR that owns it changes it, and it can stop sharing.
        Assert.IsType<NotFoundResult>((await Vendors(db).Update(wildfire, (await db.Vendors.SingleAsync(v => v.Code == "SHR")).Id, new UpsertVendorDto("SHR", "Renamed"), default)).Result);
        await Locations(db).Update(tornado, yard.Id, new UpsertLocationDto(yard.Code, yard.Name, AlsoOnDrIds: []), default);
        Assert.DoesNotContain((await Locations(db).GetAll(wildfire, ct: default)).Value!, l => l.Code == SeedScenarios.SharedPlace);
    }

    [Fact]
    public async Task Scenario_184_a_DR_user_cannot_share_and_sees_nothing_that_is_not_shared_with_their_DR()
    {
        var (db, tornado, wildfire) = await SeededAsync();
        var user = "dr.user@example.org";
        var mine = await db.Locations.AsNoTracking().FirstAsync(l => l.DisasterResponseId == tornado && l.Code != SeedScenarios.SharedPlace);

        Assert.IsType<NotFoundResult>((await Locations(db, AppRole.DrUser, user).GetAll(wildfire, ct: default)).Result);
        var seen = (await Locations(db, AppRole.DrUser, user).GetAll(tornado, ct: default)).Value!;
        Assert.All(seen, l => Assert.Null(l.AlsoOnDrIds));
        var tried = await Locations(db, AppRole.DrUser, user).Update(tornado, mine.Id, new UpsertLocationDto(mine.Code, mine.Name, AlsoOnDrIds: [wildfire]), default);
        Assert.Equal(403, ((ObjectResult)tried.Result!).StatusCode);
        Assert.DoesNotContain((await Locations(db).GetAll(wildfire, ct: default)).Value!, l => l.Id == mine.Id);
    }
}
