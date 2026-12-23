using Dims.Api.Controllers;
using Dims.Application.Dtos;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Services;
using static Dims.Tests.Results;

namespace Dims.Tests;

public class DisasterResponsesControllerTests
{
    internal static UpsertDisasterResponseDto Dto(string drNumber = "466-22", string name = "Test DR", DisasterResponseStatus status = DisasterResponseStatus.Open) =>
        new(drNumber, name, status, null, null);

    private static DisasterResponsesController Controller(Dims.Infrastructure.Persistence.ApplicationDbContext db, AppRole role = AppRole.Admin, string user = "unit-test")
    {
        var current = new TestCurrentUser(role, user);
        return new DisasterResponsesController(db, current, new DrAccessScope(db, current));
    }

    [Fact]
    public async Task Create_saves_the_disaster_response_and_trims_the_number()
    {
        await using var db = TestDbContextFactory.Create();

        var result = await Controller(db).Create(Dto(" 466-22 "), default);

        Assert.Equal(201, StatusOf(result));
        Assert.Equal("466-22", ValueOf(result).DrNumber);
        Assert.Single(db.DisasterResponses);
    }

    [Theory]
    [InlineData("466")]
    [InlineData("466-2022")]
    [InlineData("abc-22")]
    [InlineData("")]
    public async Task Create_refuses_a_dr_number_that_is_not_a_number_and_two_digit_year(string number)
    {
        await using var db = TestDbContextFactory.Create();

        var result = await Controller(db).Create(Dto(number), default);

        Assert.Equal(400, StatusOf(result));
        Assert.Empty(db.DisasterResponses);
    }

    [Fact]
    public async Task Create_refuses_a_close_date_before_the_start_date()
    {
        await using var db = TestDbContextFactory.Create();

        var result = await Controller(db).Create(Dto() with { StartDate = new DateOnly(2026, 5, 2), CloseDate = new DateOnly(2026, 5, 1) }, default);

        Assert.Equal(400, StatusOf(result));
    }

    [Fact]
    public async Task Create_refuses_a_duplicate_dr_number_with_a_409()
    {
        await using var db = TestDbContextFactory.Create();
        Seed.DisasterResponse(db, "466-22");

        Assert.Equal(409, StatusOf(await Controller(db).Create(Dto("466-22"), default)));
    }

    [Theory]
    [InlineData(nameof(DisasterResponsesController.Create))]
    [InlineData(nameof(DisasterResponsesController.Update))]
    [InlineData(nameof(DisasterResponsesController.Delete))]
    public void Only_an_administrator_may_create_edit_or_delete(string action) =>
        Assert.Equal(Dims.Api.Auth.Policies.Admin, PolicyAssert.PolicyOf(typeof(DisasterResponsesController), action));

    [Fact]
    public async Task An_administrator_lists_every_disaster_response()
    {
        await using var db = TestDbContextFactory.Create();
        Seed.DisasterResponse(db, "100-26");
        Seed.DisasterResponse(db, "200-26");

        var result = await Controller(db, AppRole.Admin).GetAll(default);

        Assert.Equal(2, ValueOf(result).Count);
    }

    [Fact]
    public async Task A_scoped_user_lists_only_the_disaster_responses_they_are_assigned_to()
    {
        await using var db = TestDbContextFactory.Create();
        var mine = Seed.DisasterResponse(db, "100-26");
        Seed.DisasterResponse(db, "200-26");
        db.DisasterResponseUsers.Add(new DisasterResponseUser { DisasterResponseId = mine.Id, UserEmail = "dana@example.org" });
        await db.SaveChangesAsync();

        var result = await Controller(db, AppRole.DrUser, "Dana@Example.org").GetAll(default);

        Assert.Equal(["100-26"], ValueOf(result).Select(d => d.DrNumber));
    }

    [Fact]
    public async Task A_scoped_user_gets_404_for_a_disaster_response_they_are_not_assigned_to()
    {
        await using var db = TestDbContextFactory.Create();
        var other = Seed.DisasterResponse(db, "200-26");

        Assert.Equal(404, StatusOf(await Controller(db, AppRole.DrUser, "dana@example.org").GetById(other.Id, default)));
    }

    [Fact]
    public async Task Delete_removes_an_empty_disaster_response()
    {
        await using var db = TestDbContextFactory.Create();
        var empty = Seed.DisasterResponse(db, "300-26");

        Assert.Equal(204, StatusOf(await Controller(db).Delete(empty.Id, default)));
        Assert.Empty(db.DisasterResponses);
    }

    [Fact]
    public async Task Delete_is_refused_with_a_409_when_the_disaster_response_holds_equipment_records()
    {
        await using var db = TestDbContextFactory.Create();
        await Dims.Infrastructure.Persistence.DatabaseSeeder.SeedAsync(db);
        var tornado = db.DisasterResponses.Single(d => d.DrNumber == Dims.Infrastructure.Persistence.SeedScenarios.TornadoDr);

        Assert.Equal(409, StatusOf(await Controller(db).Delete(tornado.Id, default)));
        Assert.True(db.DisasterResponses.Any(d => d.Id == tornado.Id));
    }

    [Fact]
    public async Task Only_an_administrator_may_delete()
    {
        // The Admin policy is on the action; this checks the attribute so a change to it fails a test.
        var attribute = typeof(DisasterResponsesController).GetMethod(nameof(DisasterResponsesController.Delete))!
            .GetCustomAttributes(typeof(Microsoft.AspNetCore.Authorization.AuthorizeAttribute), true)
            .Cast<Microsoft.AspNetCore.Authorization.AuthorizeAttribute>().Single();
        Assert.Equal(Dims.Api.Auth.Policies.Admin, attribute.Policy);
        await Task.CompletedTask;
    }

    [Fact]
    public async Task SetUsers_replaces_the_assigned_users_lower_cased_and_without_duplicates()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var controller = Controller(db);
        await controller.SetUsers(dr.Id, new SetDisasterResponseUsersDto([new("A@x.org"), new("a@x.org"), new("b@x.org")]), default);

        var result = await controller.SetUsers(dr.Id, new SetDisasterResponseUsersDto([new("b@x.org"), new("c@x.org")]), default);

        Assert.Equal(["b@x.org", "c@x.org"], ValueOf(result).Members.Select(m => m.Email));
        Assert.Equal(2, db.DisasterResponseUsers.Count());
    }

    [Fact]
    public async Task SetUsers_refuses_an_address_without_an_at_sign()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);

        Assert.Equal(400, StatusOf(await Controller(db).SetUsers(dr.Id, new SetDisasterResponseUsersDto([new("not-an-email")]), default)));
    }
}
