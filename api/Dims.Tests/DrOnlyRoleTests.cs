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
using Microsoft.Extensions.Logging.Abstractions;

namespace Dims.Tests;

/// <summary>Scenarios 213 and 214 in docs/test-scenarios.md: a role an Admin has made DR only reaches only the person's own DRs.</summary>
public class DrOnlyRoleTests
{
    private const string FullAccessEmail = "fullaccess@example.org";

    private static async Task<ApplicationDbContext> SeededAsync()
    {
        var db = TestDbContextFactory.Create();
        await RoleSeeder.EnsureBuiltInAsync(db);
        await DatabaseSeeder.SeedAsync(db);
        return db;
    }

    private static TestCurrentUser User(AppRole role, bool drOnly) => new(role, FullAccessEmail, drOnly: drOnly);

    private static Task<int> DrAsync(ApplicationDbContext db, string number) => db.DisasterResponses.Where(d => d.DrNumber == number).Select(d => d.Id).SingleAsync();

    [Theory]
    [InlineData(AppRole.FullAccess)]
    [InlineData(AppRole.Viewer)]
    public async Task Scenario_213_a_DR_only_role_reaches_its_own_DR_and_no_other(AppRole role)
    {
        using var db = await SeededAsync();
        var (tornado, wildfire) = (await DrAsync(db, "466-22"), await DrAsync(db, "512-27"));
        var user = User(role, drOnly: true);
        var scope = new DrAccessScope(db, user);

        Assert.False(scope.SeesAll);
        Assert.Equal([tornado], await scope.AssignedDrIdsAsync(default));
        Assert.True(await scope.CanAccessAsync(tornado, default));
        Assert.False(await scope.CanAccessAsync(wildfire, default));

        var inventory = new InventoryController(db, scope, user, NullLogger<InventoryController>.Instance);
        Assert.IsType<NotFoundResult>((await inventory.GetAll(wildfire, null, null, null, null, null, false, default)).Result);
        var overview = (await new OverviewController(db, scope, user).Get(default)).Value!;
        Assert.Equal("466-22", Assert.Single(overview.DisasterResponses).DrNumber);
        Assert.Empty(overview.Warehouses);

        // The same role without the switch reaches both.
        Assert.True(await new DrAccessScope(db, User(role, drOnly: false)).CanAccessAsync(wildfire, default));
    }

    [Fact]
    public async Task Scenario_213_DR_only_Full_Access_has_none_of_the_centers_work()
    {
        using var db = await SeededAsync();
        Dims.Application.Abstractions.ICurrentUserService limited = User(AppRole.FullAccess, drOnly: true);
        Dims.Application.Abstractions.ICurrentUserService full = User(AppRole.FullAccess, drOnly: false);

        Assert.Equal(AppRole.DrUser, limited.EquipmentRole);
        Assert.Equal(AppRole.FullAccess, full.EquipmentRole);
        Assert.Equal(403, Status((await new MissingStockController(db, limited, NullLogger<MissingStockController>.Instance).GetAll(default)).Result));
        Assert.Equal(403, Status((await new CountSheetsController(db, limited).Places(default)).Result));
        Assert.Equal(403, Status((await new VendorReturnsController(db, limited, NullLogger<VendorReturnsController>.Instance).GetAll(default)).Result));
        Assert.NotNull((await new CountSheetsController(db, full).Places(default)).Value);
        Assert.True(limited.CanEdit); // still edits, on its own DR
    }

    private static int? Status(IActionResult? result) => (result as ObjectResult)?.StatusCode ?? (result as StatusCodeResult)?.StatusCode;

    // Not async: HttpContextAccessor keeps the request in an AsyncLocal, which would not reach the caller.
    private static ClaimsCurrentUserService SignedIn(ApplicationDbContext db, string role, string? actingAs = null)
    {
        var identity = new ClaimsIdentity([new Claim("preferred_username", FullAccessEmail), new Claim(EntraAuth.AppRoleClaim, role)], "test");
        EntraAuth.AddDrOnlyRolesAsync(identity, db).GetAwaiter().GetResult();
        var context = new DefaultHttpContext { User = new ClaimsPrincipal(identity) };
        if (actingAs is not null) context.Request.Headers[ClaimsCurrentUserService.RoleOverrideHeader] = actingAs;
        return new ClaimsCurrentUserService(new HttpContextAccessor { HttpContext = context }, new RoleOverrideTests.Env("Test"));
    }

    [Fact]
    public async Task Scenario_213_the_switch_takes_effect_on_the_next_request()
    {
        using var db = await SeededAsync();
        Assert.False(SignedIn(db, "FullAccess").DrOnly);
        Assert.True(SignedIn(db, "DrUser").DrOnly);

        db.RoleDefinitions.Single(r => r.Name == BuiltInRoles.FullAccess).DrOnly = true;
        await db.SaveChangesAsync();

        Assert.True(SignedIn(db, "FullAccess").DrOnly);
        Assert.False(SignedIn(db, "Viewer").DrOnly);
        Assert.False(SignedIn(db, "Admin").DrOnly);
        // An Admin acting as it sees what it sees, but keeps their own reach.
        var acting = SignedIn(db, "Admin", "FullAccess");
        Assert.True(acting.DrOnly);
        Assert.True(new DrAccessScope(db, acting).SeesAll);
    }

    [Fact]
    public async Task Scenario_214_an_admin_switches_it_for_the_roles_it_can_apply_to()
    {
        using var db = await SeededAsync();
        var roles = new RolesController(db, new TestCurrentUser(), new SecurityEventLog(db));
        int Id(string name) => db.RoleDefinitions.Single(r => r.Name == name).Id;
        Task<ActionResult<RolesController.RoleDto>> Set(string name, bool on) => roles.Update(Id(name), new RolesController.SaveRoleDto(null, null, null, null, on), default);

        Assert.True((await Set(BuiltInRoles.Viewer, true)).Value!.DrOnly);
        Assert.False((await Set(BuiltInRoles.Viewer, false)).Value!.DrOnly);
        Assert.IsType<BadRequestObjectResult>((await Set(BuiltInRoles.Logistics, true)).Result);
        Assert.IsType<BadRequestObjectResult>((await Set(BuiltInRoles.DrUser, false)).Result);
        Assert.IsType<ConflictObjectResult>((await Set(BuiltInRoles.Admin, true)).Result);
        Assert.Contains(db.SecurityLog, e => e.Detail!.Contains("drOnly=True"));
    }
}
