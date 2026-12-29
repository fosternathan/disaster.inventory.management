using Dims.Api.Controllers;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Tests;

// Scenarios 162 to 164 and 218 in docs/test-scenarios.md.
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

        var inventory = (await Reports(db).Get(tornado, "inventory", null, null, default)).Value!;
        Assert.Equal(inventory.Rows.Count, dashboard.ByStatus.Sum(s => s.Count));
        Assert.DoesNotContain(dashboard.ByStatus, s => s.Name == nameof(ItemStatus.Missing));
        Assert.DoesNotContain(inventory.Rows, r => r[0] == SeedScenarios.SentOutsideItem);
        Assert.True(dashboard.StaffOnSite > 0 && dashboard.ItemsOut > 0);
    }

    [Fact]
    public async Task Scenario_218_equipment_the_warehouse_received_back_is_in_none_of_the_DRs_lists()
    {
        var (db, tornado) = await SeededAsync();
        var radio = await db.InventoryItems.SingleAsync(i => i.ItemNumber == SeedScenarios.ReturnedToWarehouseRadio);
        radio.MaintenanceNote = "Cracked case";
        await db.SaveChangesAsync();
        Assert.Equal(tornado, radio.DisasterResponseId); // the record of the DR it was on is kept

        foreach (var key in new[] { "inventory", "maintenance" })
            Assert.DoesNotContain((await Reports(db).Get(tornado, key, null, null, default)).Value!.Rows, r => r.Contains(radio.ItemNumber));
        Assert.DoesNotContain((await Reports(db).Get(tornado, "by-type", null, null, default)).Value!.Rows, r => r[0] == "RAD-UHH");
        Assert.DoesNotContain((await Reports(db).Summary(tornado, default)).Value!.Equipment.Rows, r => r.Contains(radio.ItemNumber));
        Assert.DoesNotContain((await Reports(db).Dashboard(tornado, default)).Value!.ByLocation, l => l.Name.Contains("Logistics"));
        // What happened on the DR stays in its history.
        Assert.Contains((await Reports(db).Get(tornado, "history", null, null, default)).Value!.Rows, r => r.Contains(radio.ItemNumber));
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

        var report = (await Reports(db).Get(tornado, key, null, null, default)).Value!;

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
        Assert.IsType<NotFoundResult>((await Reports(db).Get(tornado, "nothing", null, null, default)).Result);
    }

    [Theory]
    [InlineData("maintenance")]
    [InlineData("missing")]
    [InlineData("staff")]
    [InlineData("lodging")]
    [InlineData("vehicles")]
    public async Task Scenario_194_the_added_reports_have_the_DRs_own_rows(string key)
    {
        var (db, tornado) = await SeededAsync();
        var item = await db.InventoryItems.Where(i => i.DisasterResponseId == tornado && i.Status == ItemStatus.InStock && i.IsActive).OrderBy(i => i.ItemNumber).FirstAsync();
        item.MaintenanceNote = "Cracked screen";
        var lost = await db.InventoryItems.Where(i => i.DisasterResponseId == tornado && i.Id != item.Id && i.IsActive).OrderBy(i => i.ItemNumber).FirstAsync();
        lost.Status = ItemStatus.Missing;
        await db.SaveChangesAsync();
        var wildfire = await db.DisasterResponses.Where(d => d.DrNumber == SeedScenarios.WildfireDr).Select(d => d.Id).SingleAsync();

        var report = (await Reports(db).Get(tornado, key, null, null, default)).Value!;
        var other = (await Reports(db).Get(wildfire, key, null, null, default)).Value!;

        Assert.NotEmpty(report.Rows);
        Assert.All(report.Rows, r => Assert.Equal(report.Columns.Count, r.Count));
        Assert.NotEmpty(report.Chart!);
        Assert.DoesNotContain(report.Rows, r => other.Rows.Any(o => o.SequenceEqual(r)));
    }

    [Fact]
    public async Task Scenario_195_dates_narrow_the_history_and_the_PDF_carries_the_rows()
    {
        var (db, tornado) = await SeededAsync();

        var later = (await Reports(db).Get(tornado, "history", new DateOnly(2999, 1, 1), null, default)).Value!;
        var file = Assert.IsType<FileContentResult>(await Reports(db).Pdf(tornado, "inventory", null, null, default));
        var summary = Assert.IsType<FileContentResult>(await Reports(db).Pdf(tornado, "summary", null, null, default));

        Assert.Empty(later.Rows);
        Assert.Equal("application/pdf", file.ContentType);
        var text = System.Text.Encoding.Latin1.GetString(file.FileContents);
        Assert.StartsWith("%PDF", text);
        Assert.Contains("/MediaBox [0 0 792 612]", text);
        Assert.Contains((await Reports(db).Get(tornado, "inventory", null, null, default)).Value!.Rows[0][0], text);
        Assert.Contains("Staff", System.Text.Encoding.Latin1.GetString(summary.FileContents));
        Assert.IsType<NotFoundResult>(await Reports(db).Pdf(tornado, "nothing", null, null, default));
    }
}
