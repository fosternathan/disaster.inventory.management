using Dims.Api.Controllers;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Tests;

// Scenarios 162 to 164 in docs/test-scenarios.md.
public class ReportTests
{
    private static async Task<(ApplicationDbContext Db, int Tornado)> SeededAsync()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        return (db, await db.DisasterResponses.Where(d => d.DrNumber == SeedScenarios.TornadoDr).Select(d => d.Id).SingleAsync());
    }

    private static ReportsController Reports(ApplicationDbContext db, AppRole role = AppRole.Viewer)
    {
        var current = new TestCurrentUser(role, "dr.user@example.org");
        return new ReportsController(db, new DrAccessScope(db, current), current);
    }

    [Fact]
    public async Task Scenario_162_the_dashboard_counts_the_DRs_own_inventory()
    {
        var (db, tornado) = await SeededAsync();

        var dashboard = (await Reports(db).Dashboard(tornado, default)).Value!;

        var inventory = (await Reports(db).Get(tornado, "inventory", default)).Value!;
        Assert.Equal(inventory.Rows.Count, dashboard.ByStatus.Sum(s => s.Count));
        Assert.DoesNotContain(dashboard.ByStatus, s => s.Name == nameof(ItemStatus.Missing));
        Assert.DoesNotContain(inventory.Rows, r => r[0] == SeedScenarios.SentOutsideItem);
        Assert.True(dashboard.StaffOnSite > 0 && dashboard.ItemsOut > 0);
    }

    [Theory]
    [InlineData("inventory")]
    [InlineData("by-type")]
    [InlineData("cases")]
    [InlineData("issued")]
    [InlineData("history")]
    [InlineData("movements")]
    [InlineData("situation")]
    public async Task Scenario_163_each_report_has_rows_that_match_its_columns(string key)
    {
        var (db, tornado) = await SeededAsync();

        var report = (await Reports(db).Get(tornado, key, default)).Value!;

        Assert.NotEmpty(report.Rows);
        Assert.All(report.Rows, r => Assert.Equal(report.Columns.Count, r.Count));
    }

    [Theory]
    [InlineData(AppRole.DrUser)]
    [InlineData(AppRole.Logistics)]
    public async Task Scenario_164_reports_are_closed_to_scoped_roles_and_an_unknown_one_is_not_found(AppRole role)
    {
        var (db, tornado) = await SeededAsync();

        Assert.Equal(403, ((await Reports(db, role).Dashboard(tornado, default)).Result as ObjectResult)!.StatusCode);
        Assert.IsType<NotFoundResult>((await Reports(db).Get(tornado, "nothing", default)).Result);
    }
}
