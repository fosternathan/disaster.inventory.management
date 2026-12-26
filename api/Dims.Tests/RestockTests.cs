using Dims.Api.Controllers;
using Dims.Application.Dtos;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Tests;

// Scenarios 185 and 186 in docs/test-scenarios.md.
public class RestockTests
{
    private static async Task<ApplicationDbContext> SeededAsync()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        return db;
    }

    private static async Task<List<TypeStockDto>> TypesAsync(ApplicationDbContext db)
    {
        var current = new TestCurrentUser(AppRole.Admin);
        var overview = (await new OverviewController(db, new DrAccessScope(db, current), current).Get(default)).Value!;
        return overview.DisasterResponses.Single(d => d.DrNumber == SeedScenarios.TornadoDr).Types!;
    }

    [Fact]
    public async Task Scenario_185_a_watched_type_shows_its_colour_and_flags_low_stock()
    {
        var db = await SeededAsync();

        var laptop = Assert.Single(await TypesAsync(db), t => t.Color == "#0f6cbd");

        Assert.True(laptop.Restock);
        Assert.Equal(100, laptop.RestockBelow);
        var dr = await db.DisasterResponses.SingleAsync(d => d.DrNumber == SeedScenarios.TornadoDr);
        Assert.Equal(await db.InventoryItems.CountAsync(i => i.DisasterResponseId == dr.Id && i.ItemTypeId == laptop.ItemTypeId
            && i.IsActive && i.Status == ItemStatus.InStock && !i.NationalControl), laptop.InStock);

        var types = new ItemTypesController(db);
        Assert.Equal(400, ((ObjectResult)await types.SetDashboard(laptop.ItemTypeId, new ItemTypeDashboardDto("red"), default)).StatusCode);
        await types.SetDashboard(laptop.ItemTypeId, new ItemTypeDashboardDto(), default);
        Assert.DoesNotContain(await TypesAsync(db), t => t.ItemTypeId == laptop.ItemTypeId);
    }

    [Theory]
    [InlineData(true, null, 0, false)] // not restocking
    [InlineData(false, 5, 7, false)]   // closes in 5 days, warnings stop 7 days before
    [InlineData(false, 30, 7, true)]
    public async Task Scenario_186_warnings_stop_when_not_restocking_or_close_to_closing(bool noRestock, int? closesIn, int stopDays, bool warns)
    {
        var db = await SeededAsync();
        var dr = await db.DisasterResponses.SingleAsync(d => d.DrNumber == SeedScenarios.TornadoDr);
        (dr.NoRestock, dr.RestockStopDays) = (noRestock, stopDays);
        dr.CloseDate = closesIn is { } days ? DateOnly.FromDateTime(DateTime.UtcNow).AddDays(days) : null;
        await db.SaveChangesAsync();

        Assert.Equal(warns, (await TypesAsync(db)).Single(t => t.RestockBelow != null).Restock);
    }
}
