using System.Security.Claims;
using Dims.Api.Auth;
using Dims.Api.Controllers;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;

namespace Dims.Tests;

/// <summary>Scenario 216 in docs/test-scenarios.md: people can hold an added role, which works like a built-in one.</summary>
public class AddedRoleTests
{
    private static async Task<ApplicationDbContext> SeededAsync()
    {
        var db = TestDbContextFactory.Create();
        await RoleSeeder.EnsureBuiltInAsync(db);
        await DatabaseSeeder.SeedAsync(db);
        return db;
    }

    private static RolesController Roles(ApplicationDbContext db) => new(db, new TestCurrentUser(), new SecurityEventLog(db));

    private static UsersController Users(ApplicationDbContext db) =>
        new(db, new TestCurrentUser(), new SecurityEventLog(db), new ConfigurationBuilder().Build());

    // Not async: HttpContextAccessor keeps the request in an AsyncLocal, which would not reach the caller.
    private static ClaimsCurrentUserService SignedIn(ApplicationDbContext db, string email)
    {
        var identity = new ClaimsIdentity([new Claim("preferred_username", email)], "test");
        var user = db.AppUsers.Include(u => u.AddedRole).Single(u => u.Email == email);
        EntraAuth.AddRoleClaimsAsync(identity, user, db).GetAwaiter().GetResult();
        return new ClaimsCurrentUserService(new HttpContextAccessor { HttpContext = new DefaultHttpContext { User = new ClaimsPrincipal(identity) } }, new RoleOverrideTests.Env("Test"));
    }

    [Fact]
    public async Task Scenario_216_someone_in_an_added_role_is_held_to_it()
    {
        using var db = await SeededAsync();
        var me = SignedIn(db, DatabaseSeeder.AddedRoleUser);

        Assert.Equal((AppRole.Viewer, DatabaseSeeder.AddedRoleName), (me.Role, me.RoleName));
        Assert.True(me.DrOnly);
        var tornado = await db.DisasterResponses.Where(d => d.DrNumber == "466-22").Select(d => d.Id).SingleAsync();
        Assert.Equal([tornado], await new DrAccessScope(db, me).AssignedDrIdsAsync(default));

        // Its own ticks, not the Viewer's: the Viewer can see staff.
        var hidden = (await new MeController(me, new DrAccessScope(db, me), db).GetScreens(default)).Hidden;
        Assert.Contains("staff", hidden);
        Assert.DoesNotContain("inventory", hidden);
        Assert.DoesNotContain("staff", (await new MeController(SignedIn(db, "viewer@example.org"), new DrAccessScope(db, me), db).GetScreens(default)).Hidden);
    }

    [Fact]
    public async Task Scenario_216_an_admin_gives_and_takes_an_added_role()
    {
        using var db = await SeededAsync();
        var viewer = await db.AppUsers.SingleAsync(u => u.Email == "viewer@example.org");
        async Task<string> Give(string role) => (await Users(db).Update(viewer.Id, new UsersController.UpdateUserDto("Vic", role, true), default)).Value!.Role;

        Assert.Equal("DR Reporter", await Give("DR Reporter"));
        Assert.Equal("DR Reporter", SignedIn(db, viewer.Email).RoleName);
        var counts = (await Roles(db).GetAll(default)).Value!.ToDictionary(r => r.Name, r => r.PeopleCount);
        Assert.Equal((2, 0), (counts["DR Reporter"], counts["Viewer"]));
        Assert.Contains(db.SecurityLog, e => e.Detail!.Contains("DR Reporter, active"));

        Assert.Equal("FullAccess", await Give("FullAccess"));
        Assert.Equal("FullAccess", SignedIn(db, viewer.Email).RoleName);
        Assert.IsType<BadRequestObjectResult>((await Users(db).Update(viewer.Id, new UsersController.UpdateUserDto("Vic", "No such role", true), default)).Result);
    }

    [Fact]
    public async Task Scenario_216_changing_what_a_role_works_like_reaches_the_people_in_it()
    {
        using var db = await SeededAsync();
        var id = db.RoleDefinitions.Single(r => r.Name == DatabaseSeeder.AddedRoleName).Id;
        Task<ActionResult<RolesController.RoleDto>> Save(string? worksLike, bool? drOnly = null) =>
            Roles(db).Update(id, new RolesController.SaveRoleDto(null, null, null, null, drOnly, worksLike), default);

        Assert.True((await Save("FullAccess")).Value!.DrOnly); // the switch stays as it was
        Assert.True(((Dims.Application.Abstractions.ICurrentUserService)SignedIn(db, DatabaseSeeder.AddedRoleUser)).CanEdit);
        Assert.False((await Save("Logistics")).Value!.DrOnly);
        Assert.IsType<BadRequestObjectResult>((await Save(null, drOnly: true)).Result);
        Assert.True((await Save("DrUser")).Value!.DrOnly);
        Assert.Equal(AppRole.DrUser, SignedIn(db, DatabaseSeeder.AddedRoleUser).Role);
    }

    [Theory]
    [InlineData("Admin")]
    [InlineData("0")]
    [InlineData("Nobody")]
    public async Task Scenario_216_no_role_works_like_an_administrator(string worksLike)
    {
        using var db = await SeededAsync();
        var id = db.RoleDefinitions.Single(r => r.Name == DatabaseSeeder.AddedRoleName).Id;
        Assert.IsType<BadRequestObjectResult>((await Roles(db).Update(id, new RolesController.SaveRoleDto(null, null, null, WorksLike: worksLike), default)).Result);
        Assert.IsType<BadRequestObjectResult>((await Roles(db).Create(new RolesController.SaveRoleDto("New", null, null, WorksLike: worksLike), default)).Result);
    }

    [Fact]
    public async Task Scenario_216_a_held_role_stays_and_cannot_take_a_built_in_name()
    {
        using var db = await SeededAsync();
        var id = db.RoleDefinitions.Single(r => r.Name == DatabaseSeeder.AddedRoleName).Id;
        Assert.IsType<ConflictObjectResult>(await Roles(db).Delete(id, default));
        Assert.IsType<BadRequestObjectResult>((await Roles(db).Update(id, new RolesController.SaveRoleDto("Admin", null, null), default)).Result);
        Assert.Equal("Field Reporter", (await Roles(db).Update(id, new RolesController.SaveRoleDto("Field Reporter", null, null), default)).Value!.Name);
        Assert.Equal("Field Reporter", SignedIn(db, DatabaseSeeder.AddedRoleUser).RoleName);
    }
}
