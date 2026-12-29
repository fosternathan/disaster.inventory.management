using Dims.Api.Controllers;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;

namespace Dims.Tests;

// Scenarios 173 to 175 in docs/test-scenarios.md.
public class OverviewTests
{
    private static async Task<ApplicationDbContext> SeededAsync()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        return db;
    }

    private static async Task<OverviewDto> OverviewAsync(ApplicationDbContext db, AppRole role, string? user = null)
    {
        var current = user is null ? new TestCurrentUser(role) : new TestCurrentUser(role, user);
        return (await new OverviewController(db, new DrAccessScope(db, current), current).Get(default)).Value!;
    }

    [Fact]
    public async Task Scenario_173_an_Admin_and_the_center_see_every_DR_and_the_warehouses()
    {
        var db = await SeededAsync();
        var open = await db.DisasterResponses.CountAsync(d => d.Status == DisasterResponseStatus.Open);
        Assert.True(open < await db.DisasterResponses.CountAsync()); // the sample data has a closed one, which is left out

        foreach (var role in new[] { AppRole.Admin, AppRole.Logistics })
        {
            var overview = await OverviewAsync(db, role);
            Assert.Equal(open, overview.DisasterResponses.Count);
            Assert.All(overview.DisasterResponses, d => Assert.Equal(DisasterResponseStatus.Open, d.Status));
            Assert.NotEmpty(overview.Warehouses);
            var tornado = overview.DisasterResponses.Single(d => d.DrNumber == SeedScenarios.TornadoDr);
            Assert.True(tornado.Items > 0 && tornado.StaffOnSite > 0 && tornado.Items >= tornado.InStock + tornado.Issued);
        }
    }

    [Fact]
    public async Task Scenario_174_a_DR_user_sees_only_their_own_DR_and_no_warehouse()
    {
        var db = await SeededAsync();

        var overview = await OverviewAsync(db, AppRole.DrUser, "dr.user@example.org");

        var mine = await db.DisasterResponseUsers.Where(u => u.UserEmail == "dr.user@example.org" && u.DisasterResponse!.Status == DisasterResponseStatus.Open).Select(u => u.DisasterResponse!.DrNumber).ToListAsync();
        Assert.Equal(mine.Order(), overview.DisasterResponses.Select(d => d.DrNumber).Order());
        Assert.Empty(overview.Warehouses);
    }

    [Fact]
    public async Task Scenario_179_the_DR_report_lists_equipment_and_staff_dates_and_keeps_notes()
    {
        var db = await SeededAsync();
        var current = new TestCurrentUser(AppRole.Admin);
        var reports = new ReportsController(db, new DrAccessScope(db, current), current);
        var dr = await db.DisasterResponses.Where(d => d.DrNumber == SeedScenarios.TornadoDr).Select(d => d.Id).SingleAsync();

        Assert.IsType<NoContentResult>(await reports.SaveNotes(dr, new ReportNotesDto(" Generators due back Friday. "), default));
        var report = (await reports.Summary(dr, default)).Value!;

        Assert.Equal("Generators due back Friday.", report.Notes);
        Assert.NotEmpty(report.Equipment.Rows);
        Assert.Contains(report.Staff.Rows, r => r[3].Length > 0 && r[4].Length > 0);
        Assert.Equal(400, ((ObjectResult)await reports.SaveNotes(dr, new ReportNotesDto(new string('x', 4001)), default)).StatusCode);
    }

    [Fact]
    public async Task Scenario_175_an_outside_place_keeps_who_to_reach_there()
    {
        var db = await SeededAsync();
        var places = new OutsidePlacesController(db, new TestCurrentUser(AppRole.Admin), NullLogger<OutsidePlacesController>.Instance);
        async Task<OutsidePlacesController.PlaceDto> VendorAsync() => (await places.GetAll(default)).Value!.Single(p => p.Code == SeedScenarios.OutsideVendorPlace);
        var vendor = await VendorAsync();
        Assert.Equal(("Pat Jordan", "555-0142", "returns@example.org"), (vendor.ContactName, vendor.Phone, vendor.Email));
        var change = new OutsidePlacesController.CreatePlaceDto(null, "Microsoft Returns", ContactName: "Sam Lee", Phone: "555-0199", Email: "nope");

        Assert.Equal(400, ((ObjectResult)await places.Update(vendor.Id, change, default)).StatusCode);
        Assert.IsType<NoContentResult>(await places.Update(vendor.Id, change with { Email = "sam@example.org" }, default));
        vendor = await VendorAsync();
        Assert.Equal((SeedScenarios.OutsideVendorPlace, "Microsoft Returns", "Sam Lee", "sam@example.org"), (vendor.Code, vendor.Name, vendor.ContactName, vendor.Email));
    }
}
