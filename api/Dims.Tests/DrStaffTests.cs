using Dims.Api.Controllers;
using Dims.Application.Dtos;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Tests;

// Scenarios 168 to 170 in docs/test-scenarios.md.
public class DrStaffTests
{
    private static async Task<(ApplicationDbContext Db, int Tornado)> SeededAsync()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        return (db, await db.DisasterResponses.Where(d => d.DrNumber == SeedScenarios.TornadoDr).Select(d => d.Id).SingleAsync());
    }

    private static int? StatusOf(IActionResult result) => (result as ObjectResult)?.StatusCode;

    private static DisasterResponsesController Drs(ApplicationDbContext db, AppRole role = AppRole.Admin)
    {
        var current = new TestCurrentUser(role);
        return new DisasterResponsesController(db, current, new DrAccessScope(db, current));
    }

    private static RosterController Roster(ApplicationDbContext db, AppRole role = AppRole.Admin)
    {
        var current = new TestCurrentUser(role);
        return new RosterController(db, new DrAccessScope(db, current), current);
    }

    [Fact]
    public async Task Scenario_168_a_DR_has_an_email_address_and_a_bad_one_is_refused()
    {
        var (db, tornado) = await SeededAsync();
        var dr = (await Drs(db).GetById(tornado, default)).Value!;
        Assert.Equal("dr466-22@example.org", dr.Email);
        var change = new UpsertDisasterResponseDto(dr.DrNumber, dr.Name, dr.Status, dr.StartDate, dr.CloseDate, Email: "not an address");

        Assert.Equal(400, StatusOf((await Drs(db).Update(tornado, change, default)).Result!));
        Assert.Equal("ops@example.org", (await Drs(db).Update(tornado, change with { Email = " Ops@Example.org " }, default)).Value!.Email);
        Assert.Equal("ops@example.org", (await Drs(db).Update(tornado, change with { Email = null }, default)).Value!.Email);
    }

    [Fact]
    public async Task Scenario_169_adding_a_user_to_a_DR_adds_them_to_its_staff_once()
    {
        var (db, tornado) = await SeededAsync();
        var current = (await Drs(db).GetUsers(tornado, default)).Value!.Members;
        var wanted = current.Select(m => new SetDrMemberDto(m.Email, m.IsLead)).Append(new SetDrMemberDto("nia@example.org", Name: "Nia New")).ToList();

        await Drs(db).SetUsers(tornado, new SetDisasterResponseUsersDto(wanted), default);
        await Drs(db).SetUsers(tornado, new SetDisasterResponseUsersDto(wanted), default);

        var person = await db.Staff.SingleAsync(s => s.DisasterResponseId == tornado && s.Email == "nia@example.org");
        Assert.Equal(("Nia", "New", true), (person.FirstName, person.LastName, person.IsActive));
        Assert.All(current, m => Assert.True(db.Staff.Any(s => s.DisasterResponseId == tornado && s.Email == m.Email)));
    }

    [Fact]
    public async Task Scenario_171_staff_cannot_be_given_an_activity_from_another_group()
    {
        var (db, tornado) = await SeededAsync();
        var person = new PersonDto(FirstName: "Gap", LastName: "Test", GroupCode: "MassCare", ActivityCode: "Networking");

        Assert.Equal(400, StatusOf(await Roster(db).Create(tornado, person, default)));
        Assert.IsType<OkObjectResult>(await Roster(db).Create(tornado, person with { ActivityCode = "Feeding", PositionCode = "Manager" }, default));
        Assert.NotEmpty((await Roster(db).Options(tornado, default)).Value!.Combinations);
    }

    [Fact]
    public async Task Scenario_170_only_an_Admin_gives_a_staff_person_sign_in_access()
    {
        var (db, tornado) = await SeededAsync();
        var person = new PersonDto(FirstName: "Sam", LastName: "Stone", Email: "sam@example.org", CanSignIn: true);
        bool Member() => db.DisasterResponseUsers.Any(u => u.DisasterResponseId == tornado && u.UserEmail == "sam@example.org");

        Assert.Equal(403, StatusOf(await Roster(db, AppRole.FullAccess).Create(tornado, person, default)));
        Assert.Equal(400, StatusOf(await Roster(db).Create(tornado, person with { Email = "" }, default)));
        Assert.False(Member());

        var added = (PersonDto)((OkObjectResult)await Roster(db).Create(tornado, person, default)).Value!;
        Assert.True(added.CanSignIn);
        Assert.True(Member());
        Assert.Equal(AppRole.DrUser, (await db.AppUsers.SingleAsync(u => u.Email == "sam@example.org")).Role);

        // Someone else saving the record leaves access alone, and cannot move it to another address.
        Assert.IsType<OkObjectResult>(await Roster(db, AppRole.FullAccess).Update(tornado, added.Id, person with { CanSignIn = null, Phone = "555" }, default));
        Assert.Equal(403, StatusOf(await Roster(db, AppRole.FullAccess).Update(tornado, added.Id, person with { CanSignIn = null, Email = "other@example.org" }, default)));
        Assert.True(Member());

        await Roster(db).Update(tornado, added.Id, person with { CanSignIn = false }, default);
        Assert.False(Member());
        Assert.True(await db.Staff.AnyAsync(s => s.Id == added.Id));
    }
}
