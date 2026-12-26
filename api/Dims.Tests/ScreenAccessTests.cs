using Dims.Api.Auth;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Abstractions;
using Microsoft.AspNetCore.Mvc.Controllers;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.AspNetCore.Mvc.Routing;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;

namespace Dims.Tests;

// Scenarios 192 and 193 in docs/test-scenarios.md.
public class ScreenAccessTests
{
    private const string Drs = "api/disaster-responses/{drId:int}/";

    private static async Task<IActionResult?> Ask(ApplicationDbContext db, AppRole role, string controller, string method, string template)
    {
        var action = new ControllerActionDescriptor { ControllerName = controller, AttributeRouteInfo = new AttributeRouteInfo { Template = Drs + template } };
        var http = new DefaultHttpContext { Request = { Method = method } };
        var context = new ActionExecutingContext(new ActionContext(http, new RouteData(), action), [], new Dictionary<string, object?>(), new object());
        await new ScreenAccessFilter(new TestCurrentUser(role), db).OnActionExecutionAsync(context,
            () => Task.FromResult(new ActionExecutedContext(context, [], new object())));
        return context.Result;
    }

    private static async Task<ApplicationDbContext> WithAsync(string screen, string access)
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        await RoleSeeder.EnsureBuiltInAsync(db);
        var row = await db.RoleScreenAccess.SingleAsync(a => a.RoleDefinition!.Name == "FullAccess" && a.ScreenKey == screen);
        row.Access = access;
        await db.SaveChangesAsync();
        return db;
    }

    [Theory]
    [InlineData("POST", "inventory", false)]          // adding is ticked off
    [InlineData("PUT", "inventory/{id:int}", true)]
    [InlineData("POST", "inventory/{id:int}/move", true)] // a POST about an item that exists is an edit
    [InlineData("DELETE", "inventory/{id:int}", false)]
    [InlineData("GET", "inventory", true)]
    public async Task Scenario_192_a_role_is_held_to_what_is_ticked(string method, string template, bool allowed)
    {
        var db = await WithAsync("inventory", "View,Edit");

        var result = await Ask(db, AppRole.FullAccess, "Inventory", method, template);

        Assert.Equal(allowed, result is null);
        if (result is ObjectResult refused) Assert.Equal(403, refused.StatusCode);
    }

    [Fact]
    public async Task Scenario_193_taking_View_away_closes_reports_and_Administrators_are_never_restricted()
    {
        var db = await WithAsync("reports", AccessLevels.None);

        Assert.NotNull(await Ask(db, AppRole.FullAccess, "Reports", "GET", "reports/summary"));
        Assert.Null(await Ask(db, AppRole.Admin, "Reports", "GET", "reports/summary"));
    }

    [Theory]
    [InlineData("None", true)]
    [InlineData("View", true)]
    [InlineData("View,Add,Delete", true)]
    [InlineData("Edit", false)]
    [InlineData("View,Fly", false)]
    public void An_access_value_always_includes_View(string value, bool valid) => Assert.Equal(valid, AccessLevels.IsValid(value));
}
