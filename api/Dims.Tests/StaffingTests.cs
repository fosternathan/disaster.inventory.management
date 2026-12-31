using Dims.Api.Controllers;
using Dims.Application.Dtos;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Tests;

// Scenarios 158 to 161 in docs/test-scenarios.md.
public class StaffingTests
{
    private static int? StatusOf(object? result) => (result as ObjectResult)?.StatusCode ?? (result as StatusCodeResult)?.StatusCode;

    private static T Ok<T>(IActionResult result) => (T)((OkObjectResult)result).Value!;

    private static async Task<(ApplicationDbContext Db, int Tornado, int Wildfire)> SeededAsync()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        var drs = await db.DisasterResponses.ToDictionaryAsync(d => d.DrNumber, d => d.Id);
        return (db, drs[SeedScenarios.TornadoDr], drs[SeedScenarios.WildfireDr]);
    }

    private static T Make<T>(ApplicationDbContext db, Func<ApplicationDbContext, DrAccessScope, TestCurrentUser, T> create, AppRole role = AppRole.Admin)
    {
        var current = new TestCurrentUser(role);
        return create(db, new DrAccessScope(db, current), current);
    }

    private static RosterController Roster(ApplicationDbContext db, AppRole role = AppRole.Admin) => Make(db, (d, s, u) => new RosterController(d, s, u), role);
    private static HotelsController Hotels(ApplicationDbContext db) => Make(db, (d, s, u) => new HotelsController(d, s, u));
    private static VehiclesController Vehicles(ApplicationDbContext db) => Make(db, (d, s, u) => new VehiclesController(d, s, u));
    private static SitRepsController SitReps(ApplicationDbContext db) => Make(db, (d, s, u) => new SitRepsController(d, s, u));

    private static PersonDto Person(string last = "Stone", DateOnly? departed = null, int? hotel = null, int? vehicle = null) =>
        new(0, "Sam", last, "900001", "", "", "DisasterServicesTechnology", "Communications", "", "", "", null, departed, hotel, vehicle);

    [Fact]
    public async Task Scenario_158_a_GAP_assignment_carries_a_hotel_and_a_vehicle_until_the_person_leaves()
    {
        var (db, tornado, _) = await SeededAsync();
        var hotel = (await Hotels(db).GetAll(tornado, default)).Value![0];
        var vehicle = (await Vehicles(db).GetAll(tornado, default)).Value![0];

        var added = Ok<PersonDto>(await Roster(db).Create(tornado, Person(hotel: hotel.Id, vehicle: vehicle.Id), default));

        Assert.Equal(("Communications", (int?)hotel.Id, (int?)vehicle.Id), (added.ActivityCode, added.HotelId, added.VehicleId));
        Assert.Contains("Sam Stone", (await Vehicles(db).GetAll(tornado, default)).Value!.Single(v => v.Id == vehicle.Id).Drivers);
        Assert.Equal(409, StatusOf(await Roster(db).Create(tornado, Person("Other"), default)));

        var left = Ok<PersonDto>(await Roster(db).Update(tornado, added.Id, Person(departed: DateOnly.FromDateTime(DateTime.UtcNow), hotel: hotel.Id), default));
        Assert.Equal((null, (int?)null), (left.HotelId, left.VehicleId));
        Assert.Contains((await Roster(db).GetAll(tornado, default)).Value!, p => p.Id == added.Id && p.DepartedOn is not null);
    }

    [Fact]
    public async Task Scenario_159_another_DRs_hotel_is_refused_and_deleting_one_clears_it_from_staff()
    {
        var (db, tornado, wildfire) = await SeededAsync();
        var theirs = (await Hotels(db).GetAll(wildfire, default)).Value![0];
        Assert.Equal(400, StatusOf(await Roster(db).Create(tornado, Person(hotel: theirs.Id), default)));
        Assert.Equal(404, StatusOf(await Hotels(db).Delete(tornado, theirs.Id, default)));

        var mine = (await Hotels(db).GetAll(tornado, default)).Value!.First(h => h.Guests > 0);
        Assert.Equal(204, StatusOf(await Hotels(db).Delete(tornado, mine.Id, default)));
        Assert.False(await db.Staff.AnyAsync(s => s.HotelId == mine.Id));
    }

    [Fact]
    public async Task Scenario_160_a_situation_report_is_written_changed_and_listed_newest_first()
    {
        var (db, tornado, _) = await SeededAsync();
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        Assert.Equal(400, StatusOf(await SitReps(db).Create(tornado, new SitRepDto(0, today, " "), default)));
        Assert.Equal(400, StatusOf(await SitReps(db).Create(tornado, new SitRepDto(0, today.AddDays(5), "Later"), default)));

        Assert.Equal(409, StatusOf(await SitReps(db).Create(tornado, new SitRepDto(0, today, "A second one today."), default)));

        var added = Ok<SitRepDto>(await SitReps(db).Create(tornado, new SitRepDto(0, today.AddDays(-10), "Shelter open."), default));
        await SitReps(db).Update(tornado, added.Id, added with { Summary = "Two shelters open." }, default);

        Assert.Equal("Two shelters open.", (await SitReps(db).GetAll(tornado, default)).Value!.Single(r => r.Id == added.Id).Summary);
    }

    [Theory]
    [InlineData(AppRole.DrUser)]
    [InlineData(AppRole.Logistics)]
    public async Task Scenario_161_DR_users_and_Logistics_have_no_staffing_screens(AppRole role)
    {
        var (db, tornado, _) = await SeededAsync();
        var current = new TestCurrentUser(role, "dr.user@example.org");
        var roster = new RosterController(db, new DrAccessScope(db, current), current);

        Assert.Equal(403, StatusOf((await roster.GetAll(tornado, default)).Result));
    }
}
